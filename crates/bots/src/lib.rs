#![forbid(unsafe_code)]

use pass_go_engine::{
    board_data, group_has_buildings, mortgage_interest, Action, ActionTemplate, DeckKind, Pending,
    Phase, PlayerId, PublicGameState, Rng, TileIndex, TileKind, TradeOffer, TradeTerms,
};
use serde::{Deserialize, Serialize};
#[cfg(feature = "ts")]
use ts_rs::TS;

#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "ts", derive(TS))]
#[cfg_attr(feature = "ts", ts(export))]
#[serde(rename_all = "SCREAMING_SNAKE_CASE")]
pub enum BotDifficulty {
    Easy,
    Medium,
    Hard,
}

#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "ts", derive(TS))]
#[cfg_attr(feature = "ts", ts(export))]
#[serde(tag = "type", rename_all = "SCREAMING_SNAKE_CASE")]
pub enum TradeReply {
    Accept,
    Reject,
    Counter { terms: TradeTerms },
}

pub trait BotStrategy {
    fn decide(&self, view: &PublicGameState, me: PlayerId, legal: &[ActionTemplate]) -> Action;
    fn respond_to_trade(
        &self,
        view: &PublicGameState,
        me: PlayerId,
        offer: &TradeOffer,
    ) -> TradeReply;
}

pub struct Bot {
    pub difficulty: BotDifficulty,
    pub seed: u64,
}

impl Bot {
    pub fn new(difficulty: BotDifficulty, seed: u64) -> Self {
        Self { difficulty, seed }
    }

    fn rng_for(&self, view: &PublicGameState, me: PlayerId) -> Rng {
        let mix = self.seed.wrapping_mul(0x9E37_79B9_7F4A_7C15)
            ^ (view.version.wrapping_mul(0xBF58_476D_1CE4_E5B9))
            ^ ((me as u64 + 1).wrapping_mul(0x94D0_49BB_1331_11EB));
        Rng::from_seed(mix)
    }
}

/// Approximate relative landing traffic per tile index (scaled 10..30).
/// Tiles 16..29 (after Detention) and stations have highest landing frequency.
fn landing_weight(tile: TileIndex) -> i64 {
    match tile {
        5 | 15 | 25 | 35 => 26,
        16 | 18 | 19 | 21 | 23 | 24 => 28,
        11 | 13 | 14 | 26 | 27 | 29 => 23,
        31 | 32 | 34 | 37 | 39 => 20,
        6 | 8 | 9 => 18,
        1 | 3 => 15,
        12 | 28 => 17,
        _ => 12,
    }
}

/// Estimate highest single rent an opponent could charge `me` right now.
fn max_opponent_rent(view: &PublicGameState, me: PlayerId) -> i64 {
    let board = board_data();
    let mut worst = 0i64;
    for (idx, ts) in view.tiles.iter().enumerate() {
        let Some(owner) = ts.owner else { continue };
        if owner == me || ts.mortgaged {
            continue;
        }
        let rent = match &board.tiles[idx].kind {
            TileKind::Street(s) => {
                if ts.buildings == 0 {
                    let group = &board.groups[s.group as usize];
                    let full = group
                        .tiles
                        .iter()
                        .all(|&t| view.tiles[t as usize].owner == Some(owner));
                    if full {
                        s.rents[0] * 2
                    } else {
                        s.rents[0]
                    }
                } else {
                    s.rents[(ts.buildings as usize).min(5)]
                }
            }
            TileKind::Station { .. } => {
                let count = [5usize, 15, 25, 35]
                    .iter()
                    .filter(|&&t| view.tiles[t].owner == Some(owner))
                    .count();
                board.station_rents[count.saturating_sub(1).min(3)]
            }
            TileKind::Utility { .. } => 70,
            _ => 0,
        };
        if rent > worst {
            worst = rent;
        }
    }
    worst
}

fn owns_group_count(view: &PublicGameState, owner: PlayerId, group_id: u8) -> (usize, usize) {
    let group = &board_data().groups[group_id as usize];
    let owned = group
        .tiles
        .iter()
        .filter(|&&t| view.tiles[t as usize].owner == Some(owner))
        .count();
    (owned, group.tiles.len())
}

fn someone_else_owns_almost_all(view: &PublicGameState, me: PlayerId, group_id: u8) -> bool {
    let group = &board_data().groups[group_id as usize];
    let needed = group.tiles.len() - 1;
    view.players
        .iter()
        .filter(|p| !p.bankrupt && p.id != me)
        .any(|opp| {
            let (owned, _) = owns_group_count(view, opp.id, group_id);
            owned >= needed
        })
}

/// Strategic valuation of `tile` for player `me`.
fn property_value(view: &PublicGameState, me: PlayerId, tile: TileIndex, hard: bool) -> i64 {
    let board = board_data();
    let def = &board.tiles[tile as usize];
    let Some(price) = def.price() else { return 0 };
    let mut val = price;

    match &def.kind {
        TileKind::Street(s) => {
            let (my_owned, total) = owns_group_count(view, me, s.group);
            let already_mine = view.tiles[tile as usize].owner == Some(me);
            let effective = if already_mine { my_owned } else { my_owned + 1 };
            if effective >= total {
                // Completing or holding a full colour set is huge
                val = (val * 22) / 10;
            } else if effective + 1 == total {
                val = (val * 13) / 10;
            }
            if !already_mine && someone_else_owns_almost_all(view, me, s.group) {
                val = (val * 15) / 10;
            }
            if hard {
                val = (val * landing_weight(tile)) / 20;
            }
        }
        TileKind::Station { .. } => {
            let owned = [5usize, 15, 25, 35]
                .iter()
                .filter(|&&t| view.tiles[t].owner == Some(me))
                .count();
            val = price + (owned as i64) * 55;
        }
        TileKind::Utility { .. } => {
            let owned = [12usize, 28]
                .iter()
                .filter(|&&t| view.tiles[t].owner == Some(me))
                .count();
            val = if owned >= 1 { price + 60 } else { price };
        }
        _ => {}
    }

    if view.tiles[tile as usize].mortgaged {
        if let Some(mv) = def.mortgage_value() {
            val = (val - mv - mortgage_interest(mv)).max(10);
        }
    }

    val
}

fn evaluate_trade_for(
    view: &PublicGameState,
    me: PlayerId,
    from: PlayerId,
    to: PlayerId,
    terms: &TradeTerms,
    hard: bool,
) -> i64 {
    let (my_give_cash, my_get_cash, my_give_tiles, my_get_tiles, my_give_cards, my_get_cards) =
        if me == to {
            (
                terms.receive_cash,
                terms.give_cash,
                &terms.receive_tiles,
                &terms.give_tiles,
                &terms.receive_jail_cards,
                &terms.give_jail_cards,
            )
        } else {
            let _ = from;
            (
                terms.give_cash,
                terms.receive_cash,
                &terms.give_tiles,
                &terms.receive_tiles,
                &terms.give_jail_cards,
                &terms.receive_jail_cards,
            )
        };

    let opp = if me == to { from } else { to };
    let mut gain = my_get_cash - my_give_cash;
    gain += (my_get_cards.len() as i64 - my_give_cards.len() as i64) * 50;

    let board = board_data();
    for &t in my_get_tiles {
        gain += property_value(view, me, t, hard);
    }
    for &t in my_give_tiles {
        let mut loss = property_value(view, me, t, hard);
        if hard {
            // Penalize handing an opponent a complete set
            if let Some(s) = board.tiles[t as usize].street() {
                let (opp_owned, total) = owns_group_count(view, opp, s.group);
                if opp_owned + 1 >= total {
                    loss += s.price * 2;
                }
            }
        }
        gain -= loss;
    }

    gain
}

fn group_has_buildings_view(view: &PublicGameState, group_id: u8) -> bool {
    let group = &board_data().groups[group_id as usize];
    group
        .tiles
        .iter()
        .any(|&t| view.tiles[t as usize].buildings > 0)
}

fn is_tile_tradable_view(view: &PublicGameState, tile: TileIndex) -> bool {
    let def = &board_data().tiles[tile as usize];
    if let Some(s) = def.street() {
        if group_has_buildings_view(view, s.group) {
            return false;
        }
    }
    true
}

/// Try to craft a mutually beneficial set-completing trade proposal for Medium/Hard bots.
fn maybe_propose_trade(view: &PublicGameState, me: PlayerId, hard: bool) -> Option<Action> {
    if view.turn.phase != Phase::PostRoll || view.turn.number < 8 {
        return None;
    }
    let my_player = &view.players[me as usize];
    let board = board_data();

    // Find a colour group where `me` is missing exactly 1 street held by a single opponent
    for group in &board.groups {
        let mut my_tiles = Vec::new();
        let mut missing = Vec::new();
        for &t in &group.tiles {
            if view.tiles[t as usize].owner == Some(me) {
                my_tiles.push(t);
            } else {
                missing.push(t);
            }
        }
        if missing.len() != 1 || my_tiles.is_empty() {
            continue;
        }
        let target = missing[0];
        let Some(owner) = view.tiles[target as usize].owner else {
            continue;
        };
        if owner == me || view.players[owner as usize].bankrupt {
            continue;
        }
        if !is_tile_tradable_view(view, target) {
            continue;
        }
        // Skip if an open trade already exists between me and owner
        if view
            .trades
            .iter()
            .any(|t| (t.from == me && t.to == owner) || (t.from == owner && t.to == me))
        {
            continue;
        }

        // First try a 1-for-1 swap if `me` holds a single street in a group where `owner` has all others
        for opp_group in &board.groups {
            if opp_group.id == group.id {
                continue;
            }
            let (opp_owned, total) = owns_group_count(view, owner, opp_group.id);
            if opp_owned + 1 != total {
                continue;
            }
            let my_piece = opp_group.tiles.iter().copied().find(|&t| {
                view.tiles[t as usize].owner == Some(me) && is_tile_tradable_view(view, t)
            });
            if let Some(give_tile) = my_piece {
                let target_price = board.tiles[target as usize].price().unwrap_or(100);
                let give_price = board.tiles[give_tile as usize].price().unwrap_or(100);
                // Hard bots avoid swaps that give a strictly higher-value group to opponent
                if hard && give_price > target_price + 60 {
                    continue;
                }
                let cash_diff = (target_price - give_price).max(0);
                let offer_cash = cash_diff.min((my_player.cash - 150).max(0));
                return Some(Action::ProposeTrade {
                    to: owner,
                    terms: TradeTerms {
                        give_cash: offer_cash,
                        give_tiles: vec![give_tile],
                        give_jail_cards: vec![],
                        receive_cash: 0,
                        receive_tiles: vec![target],
                        receive_jail_cards: vec![],
                    },
                });
            }
        }

        // Otherwise offer a generous cash buyout if we have plenty of cash and owner only owns 1 in this group
        let target_price = board.tiles[target as usize].price().unwrap_or(100);
        let offer_price = (target_price * 16) / 10;
        if my_player.cash >= offer_price + 250 {
            return Some(Action::ProposeTrade {
                to: owner,
                terms: TradeTerms {
                    give_cash: offer_price,
                    give_tiles: vec![],
                    give_jail_cards: vec![],
                    receive_cash: 0,
                    receive_tiles: vec![target],
                    receive_jail_cards: vec![],
                },
            });
        }
    }

    None
}

impl BotStrategy for Bot {
    fn decide(&self, view: &PublicGameState, me: PlayerId, legal: &[ActionTemplate]) -> Action {
        let mut rng = self.rng_for(view, me);
        let my_player = &view.players[me as usize];
        let hard = self.difficulty == BotDifficulty::Hard;

        // 0. Respond to incoming trade offers first
        for offer in &view.trades {
            if offer.to == me {
                match self.respond_to_trade(view, me, offer) {
                    TradeReply::Accept => {
                        if legal
                            .iter()
                            .any(|a| matches!(a, ActionTemplate::AcceptTrade { trade_id } if *trade_id == offer.id))
                        {
                            return Action::AcceptTrade { trade_id: offer.id };
                        }
                    }
                    TradeReply::Counter { terms } => {
                        if legal
                            .iter()
                            .any(|a| matches!(a, ActionTemplate::CounterTrade { trade_id } if *trade_id == offer.id))
                        {
                            return Action::CounterTrade {
                                trade_id: offer.id,
                                terms,
                            };
                        }
                    }
                    TradeReply::Reject => {
                        return Action::RejectTrade { trade_id: offer.id };
                    }
                }
            }
        }

        // 1. Debt resolution: mortgage least valuable first, then sell buildings, else bankruptcy
        if view.turn.phase == Phase::Debt {
            let mut mortgages: Vec<TileIndex> = legal
                .iter()
                .filter_map(|a| match a {
                    ActionTemplate::Mortgage { tile, .. } => Some(*tile),
                    _ => None,
                })
                .collect();
            if !mortgages.is_empty() {
                mortgages.sort_by_key(|&t| property_value(view, me, t, hard));
                return Action::Mortgage { tile: mortgages[0] };
            }

            let mut sells: Vec<TileIndex> = legal
                .iter()
                .filter_map(|a| match a {
                    ActionTemplate::SellBuilding { tile, .. } => Some(*tile),
                    _ => None,
                })
                .collect();
            if !sells.is_empty() {
                sells.sort_by_key(|&t| property_value(view, me, t, hard));
                return Action::SellBuilding { tile: sells[0] };
            }

            return Action::DeclareBankruptcy;
        }

        // 2. Auction bidding
        if view.turn.phase == Phase::Auction {
            if let Some(ActionTemplate::Bid {
                min_amount,
                max_amount,
            }) = legal
                .iter()
                .find(|a| matches!(a, ActionTemplate::Bid { .. }))
            {
                let max_willing = match &view.pending {
                    Some(Pending::Auction(a)) => {
                        let base_price = board_data().tiles[a.tile as usize].price().unwrap_or(100);
                        match self.difficulty {
                            BotDifficulty::Easy => (base_price * 8) / 10,
                            BotDifficulty::Medium => {
                                let v = property_value(view, me, a.tile, false);
                                v.min((my_player.cash - 100).max(0))
                            }
                            BotDifficulty::Hard => {
                                let v = property_value(view, me, a.tile, true);
                                let opp_max_cash = view
                                    .players
                                    .iter()
                                    .filter(|p| !p.bankrupt && p.id != me)
                                    .map(|p| p.cash)
                                    .max()
                                    .unwrap_or(0);
                                let cap = v.min(opp_max_cash + 10);
                                cap.min((my_player.cash - 80).max(0))
                            }
                        }
                    }
                    Some(Pending::HouseShortageAuction(_)) => (my_player.cash / 3).min(250),
                    _ => 0,
                };

                if *min_amount <= max_willing && *min_amount <= *max_amount {
                    let bump = match self.difficulty {
                        BotDifficulty::Easy => 1,
                        BotDifficulty::Medium => (max_willing - *min_amount).clamp(1, 15) / 3,
                        BotDifficulty::Hard => (max_willing - *min_amount).clamp(1, 25) / 4,
                    };
                    let bid = (*min_amount + bump).min(max_willing).min(*max_amount);
                    return Action::Bid { amount: bid };
                }
            }
            return Action::PassAuction;
        }

        // 3. Buy decision
        if let Some(ActionTemplate::Buy { tile, price }) = legal
            .iter()
            .find(|a| matches!(a, ActionTemplate::Buy { .. }))
        {
            let should_buy = match self.difficulty {
                BotDifficulty::Easy => my_player.cash - *price >= 200,
                BotDifficulty::Medium | BotDifficulty::Hard => {
                    let reserve = (150 + max_opponent_rent(view, me).min(300)).min(400);
                    let val = property_value(view, me, *tile, hard);
                    // Always buy if it completes or blocks a set and leaves >= $50
                    if val >= (*price * 15) / 10 {
                        my_player.cash - *price >= 50
                    } else {
                        my_player.cash - *price >= reserve || view.turn.number <= 12
                    }
                }
            };
            if should_buy {
                return Action::Buy;
            }
            return Action::Decline;
        }
        if legal
            .iter()
            .any(|a| matches!(a, ActionTemplate::Decline { .. }))
        {
            return Action::Decline;
        }

        // 4. Jail decision
        if view.turn.phase == Phase::InJailPreRoll {
            let high_danger = max_opponent_rent(view, me) >= 250 && view.turn.number > 30;
            if !high_danger {
                if legal
                    .iter()
                    .any(|a| matches!(a, ActionTemplate::UseJailCard))
                {
                    return Action::UseJailCard;
                }
                if self.difficulty != BotDifficulty::Easy
                    && my_player.cash >= 300
                    && legal
                        .iter()
                        .any(|a| matches!(a, ActionTemplate::PayJailFine { .. }))
                {
                    return Action::PayJailFine;
                }
            }
            return Action::RollDice;
        }

        // 5. Roll dice in PreRoll
        if legal.iter().any(|a| matches!(a, ActionTemplate::RollDice)) {
            return Action::RollDice;
        }

        // 6. PostRoll asset management: unmortgage, build, propose trade
        let reserve = match self.difficulty {
            BotDifficulty::Easy => 300,
            BotDifficulty::Medium => 150 + max_opponent_rent(view, me).min(300),
            BotDifficulty::Hard => {
                // Hard bots aggressively rush to 3 houses even with tighter reserve
                if view.bank.houses <= 10 {
                    120
                } else {
                    150 + max_opponent_rent(view, me).min(250)
                }
            }
        };

        // Unmortgage properties if we have comfortable cash
        let mut unmortgages: Vec<(TileIndex, i64)> = legal
            .iter()
            .filter_map(|a| match a {
                ActionTemplate::Unmortgage { tile, cost } => Some((*tile, *cost)),
                _ => None,
            })
            .filter(|(_, cost)| my_player.cash - *cost >= reserve)
            .collect();
        if !unmortgages.is_empty() {
            unmortgages.sort_by_key(|(t, _)| -property_value(view, me, *t, hard));
            return Action::Unmortgage {
                tile: unmortgages[0].0,
            };
        }

        // Build houses/hotels
        let builds: Vec<(TileIndex, i64)> = legal
            .iter()
            .filter_map(|a| match a {
                ActionTemplate::Build { tile, cost } => Some((*tile, *cost)),
                _ => None,
            })
            .filter(|(_, cost)| my_player.cash - *cost >= reserve)
            .collect();
        if !builds.is_empty() {
            match self.difficulty {
                BotDifficulty::Easy => {
                    if rng.next_bounded(2) == 0 {
                        let idx = rng.next_bounded(builds.len() as u64) as usize;
                        return Action::Build {
                            tile: builds[idx].0,
                        };
                    }
                }
                BotDifficulty::Medium | BotDifficulty::Hard => {
                    let best = builds
                        .iter()
                        .max_by_key(|(tile, cost)| {
                            let cur_b = view.tiles[*tile as usize].buildings;
                            // 3-house spike has highest ROI per dollar
                            let target_bonus = if cur_b < 3 { 500 } else { 100 };
                            let w = if hard { landing_weight(*tile) * 15 } else { 0 };
                            target_bonus + w + (*cost)
                        })
                        .unwrap();
                    return Action::Build { tile: best.0 };
                }
            }
        }

        // Propose strategic trade (Medium & Hard)
        if self.difficulty != BotDifficulty::Easy
            && legal
                .iter()
                .any(|a| matches!(a, ActionTemplate::ProposeTrade))
        {
            if let Some(trade_action) = maybe_propose_trade(view, me, hard) {
                return trade_action;
            }
        }

        // Cancel stale outgoing trades after a turn
        if let Some(ActionTemplate::CancelTrade { trade_id }) = legal
            .iter()
            .find(|a| matches!(a, ActionTemplate::CancelTrade { .. }))
        {
            if rng.next_bounded(4) == 0 {
                return Action::CancelTrade {
                    trade_id: *trade_id,
                };
            }
        }

        // Default: end turn
        if legal.iter().any(|a| matches!(a, ActionTemplate::EndTurn)) {
            return Action::EndTurn;
        }

        // Fallback to any safe legal action
        for tmpl in legal {
            match tmpl {
                ActionTemplate::RollDice => return Action::RollDice,
                ActionTemplate::PassAuction => return Action::PassAuction,
                ActionTemplate::Decline { .. } => return Action::Decline,
                ActionTemplate::EndTurn => return Action::EndTurn,
                ActionTemplate::DeclareBankruptcy => return Action::DeclareBankruptcy,
                _ => {}
            }
        }

        Action::EndTurn
    }

    fn respond_to_trade(
        &self,
        view: &PublicGameState,
        me: PlayerId,
        offer: &TradeOffer,
    ) -> TradeReply {
        let hard = self.difficulty == BotDifficulty::Hard;
        let gain = evaluate_trade_for(view, me, offer.from, offer.to, &offer.terms, hard);
        match self.difficulty {
            BotDifficulty::Easy => {
                if gain >= 100 {
                    TradeReply::Accept
                } else {
                    TradeReply::Reject
                }
            }
            BotDifficulty::Medium => {
                if gain > 0 {
                    TradeReply::Accept
                } else {
                    TradeReply::Reject
                }
            }
            BotDifficulty::Hard => {
                if gain >= 30 {
                    TradeReply::Accept
                } else {
                    TradeReply::Reject
                }
            }
        }
    }
}

/// Convenience helper for deciding a bot action with given difficulty and seed.
pub fn decide_action(
    view: &PublicGameState,
    me: PlayerId,
    legal: &[ActionTemplate],
    difficulty: BotDifficulty,
    seed: u64,
) -> Action {
    Bot::new(difficulty, seed).decide(view, me, legal)
}

/// Convenience helper for responding to a trade offer.
pub fn decide_trade_reply(
    view: &PublicGameState,
    me: PlayerId,
    offer: &TradeOffer,
    difficulty: BotDifficulty,
    seed: u64,
) -> TradeReply {
    Bot::new(difficulty, seed).respond_to_trade(view, me, offer)
}

/// Helper used by simulations and benchmarks: run a full bot-vs-bot game up to `max_turns`.
/// Returns `(finished_before_cap, turns_played, final_state)`.
pub fn simulate_bot_game(
    player_count: usize,
    difficulty: BotDifficulty,
    seed: u64,
    max_turns: u32,
) -> (bool, u32, pass_go_engine::GameState) {
    let players: Vec<pass_go_engine::PlayerInit> = (0..player_count)
        .map(|i| pass_go_engine::PlayerInit {
            name: format!("Bot-{i}"),
            character: format!("char-{i}"),
            is_bot: true,
        })
        .collect();

    let mut state =
        pass_go_engine::create_game(pass_go_engine::GameConfig::default(), players, seed);
    let bots: Vec<Bot> = (0..player_count)
        .map(|i| Bot::new(difficulty, seed.wrapping_add((i as u64 + 1) * 7919)))
        .collect();

    let mut steps = 0u32;
    let max_steps = max_turns * 30;
    while state.turn.phase != Phase::GameOver && state.turn.number <= max_turns && steps < max_steps
    {
        steps += 1;
        // If there is an open trade offer, let the recipient respond immediately
        let actor = if let Some(offer) = state.trades.first() {
            offer.to
        } else {
            match &state.pending {
                Some(Pending::Auction(a)) => a
                    .active_bidders
                    .get(a.current_bidder_idx)
                    .copied()
                    .unwrap_or(state.turn.current),
                Some(Pending::HouseShortageAuction(a)) => a
                    .active_bidders
                    .get(a.current_bidder_idx)
                    .copied()
                    .unwrap_or(state.turn.current),
                Some(Pending::Debt(d)) => d.debtor,
                _ => state.turn.current,
            }
        };

        let view = pass_go_engine::redact_for(&state, Some(actor));
        let legal = pass_go_engine::legal_actions(&state, actor);
        let action = bots[actor as usize].decide(&view, actor, &legal);

        match pass_go_engine::apply(&state, actor, &action) {
            Ok((next, _)) => state = next,
            Err(_) => {
                // Safe fallback via Timeout so simulation never deadlocks
                let (next, _) = pass_go_engine::apply(&state, actor, &Action::Timeout)
                    .expect("timeout fallback");
                state = next;
            }
        }
    }

    let finished = state.turn.phase == Phase::GameOver;
    let turns = state.turn.number;
    let _ = group_has_buildings;
    let _ = DeckKind::Fortune;
    (finished, turns, state)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn easy_medium_hard_bots_complete_games_without_panics() {
        for difficulty in [
            BotDifficulty::Easy,
            BotDifficulty::Medium,
            BotDifficulty::Hard,
        ] {
            let (finished, turns, state) = simulate_bot_game(4, difficulty, 42, 1000);
            assert!(turns > 0);
            if finished {
                assert!(state.winner.is_some());
            }
        }
    }

    #[test]
    fn bot_decisions_are_deterministic() {
        let (_, _, s1) = simulate_bot_game(4, BotDifficulty::Medium, 1234, 200);
        let (_, _, s2) = simulate_bot_game(4, BotDifficulty::Medium, 1234, 200);
        assert_eq!(s1, s2);
    }

    #[test]
    fn medium_bots_finish_over_95_percent_in_sample() {
        let total = 200;
        let mut finished_count = 0;
        for seed in 0..total {
            let (finished, _, _) = simulate_bot_game(4, BotDifficulty::Medium, seed + 1, 1000);
            if finished {
                finished_count += 1;
            }
        }
        let pct = (finished_count * 100) / total;
        assert!(
            pct >= 95,
            "expected >=95% Medium bot games to finish within 1000 turns, got {pct}% ({finished_count}/{total})"
        );
    }
}
