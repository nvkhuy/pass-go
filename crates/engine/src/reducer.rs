use crate::data::{board_data, card_by_id, cards_data, CardEffect, DeckKind, TileKind};
use crate::money::{
    calculate_rent, group_has_buildings, group_has_mortgage, mortgage_interest, net_worth,
    owns_complete_group, transfer, unmortgage_cost, MoneyAccount,
};
use crate::rng::Rng;
use crate::types::*;

/// Create a fresh deterministic game state from config, players, and seed.
pub fn create_game(config: GameConfig, players: Vec<PlayerInit>, seed: u64) -> GameState {
    let board = board_data();
    let cards = cards_data();
    let mut rng = Rng::from_seed(seed);

    let mut fortune: Vec<CardId> = cards.fortune.iter().map(|c| c.id).collect();
    let mut treasury: Vec<CardId> = cards.treasury.iter().map(|c| c.id).collect();
    rng.shuffle(&mut fortune);
    rng.shuffle(&mut treasury);

    let starting_cash = config.starting_cash.max(0);
    let player_models: Vec<Player> = players
        .into_iter()
        .enumerate()
        .map(|(i, p)| Player {
            id: i as PlayerId,
            name: p.name,
            character: p.character,
            is_bot: p.is_bot,
            cash: starting_cash,
            position: 0,
            jail: JailState {
                in_jail: false,
                turns_in_jail: 0,
            },
            jail_cards: Vec::new(),
            bankrupt: false,
            connected: true,
        })
        .collect();

    let total_start = starting_cash * (player_models.len() as i64);

    let tiles = (0..board.tiles.len())
        .map(|_| TileState {
            owner: None,
            buildings: 0,
            mortgaged: false,
        })
        .collect();

    GameState {
        id: format!("game-{seed:016x}"),
        version: 0,
        config,
        players: player_models,
        tiles,
        bank: Bank {
            houses: board.bank_houses,
            hotels: board.bank_hotels,
            free_parking_pot: 0,
            net_flow: -total_start,
        },
        decks: Decks {
            fortune,
            treasury,
            held_fortune_jail: None,
            held_treasury_jail: None,
        },
        turn: Turn {
            current: 0,
            phase: Phase::PreRoll,
            doubles_this_turn: 0,
            last_roll: None,
            number: 1,
            extra_roll: false,
        },
        pending: None,
        trades: Vec::new(),
        next_trade_id: 1,
        rng,
        winner: None,
    }
}

/// Redact RNG state and deck order for clients and bots.
pub fn redact_for(state: &GameState, viewer: Option<PlayerId>) -> PublicGameState {
    PublicGameState {
        id: state.id.clone(),
        version: state.version,
        config: state.config.clone(),
        players: state.players.clone(),
        tiles: state.tiles.clone(),
        bank: state.bank.clone(),
        decks: PublicDecks {
            fortune_remaining: state.decks.fortune.len() as u8,
            treasury_remaining: state.decks.treasury.len() as u8,
        },
        turn: state.turn.clone(),
        pending: state.pending.clone(),
        trades: state.trades.clone(),
        winner: state.winner,
        viewer,
    }
}

/// Deterministic FNV-1a 64-bit hash over canonical JSON of the full state.
pub fn state_hash(state: &GameState) -> u64 {
    let bytes = serde_json::to_vec(state).unwrap_or_default();
    let mut hash: u64 = 0xcbf2_9ce4_8422_2325;
    for b in bytes {
        hash ^= b as u64;
        hash = hash.wrapping_mul(0x0100_0000_01b3);
    }
    hash
}

fn find_player(state: &GameState, id: PlayerId) -> Result<&Player, RuleError> {
    let p = state
        .players
        .iter()
        .find(|p| p.id == id)
        .ok_or(RuleError::UnknownPlayer)?;
    if p.bankrupt {
        return Err(RuleError::PlayerBankrupt);
    }
    Ok(p)
}

fn can_manage_assets(state: &GameState, player: PlayerId) -> Result<(), RuleError> {
    match state.turn.phase {
        Phase::PreRoll | Phase::InJailPreRoll | Phase::PostRoll | Phase::BuyDecision => {
            if state.turn.current != player {
                return Err(RuleError::NotYourTurn);
            }
            Ok(())
        }
        Phase::Debt => match &state.pending {
            Some(Pending::Debt(debt)) if debt.debtor == player => Ok(()),
            _ => Err(RuleError::NotYourTurn),
        },
        _ => Err(RuleError::InvalidPhase),
    }
}

fn can_trade_now(state: &GameState, player: PlayerId) -> Result<(), RuleError> {
    match state.turn.phase {
        Phase::GameOver | Phase::Auction | Phase::Rolling | Phase::ResolvingTile => {
            Err(RuleError::TradeNotAllowed)
        }
        Phase::Debt => match &state.pending {
            Some(Pending::Debt(debt)) if debt.debtor == player => Ok(()),
            _ => Err(RuleError::TradeNotAllowed),
        },
        _ => Ok(()),
    }
}

fn validate_build(state: &GameState, player: PlayerId, tile: TileIndex) -> Result<i64, RuleError> {
    can_manage_assets(state, player)?;
    let board = board_data();
    let tile_def = board
        .tiles
        .get(tile as usize)
        .ok_or(RuleError::InvalidTile)?;
    let street = tile_def.street().ok_or(RuleError::NotStreet)?;
    let ts = &state.tiles[tile as usize];
    if ts.owner != Some(player) {
        return Err(RuleError::NotOwner);
    }
    if !owns_complete_group(state, player, street.group) {
        return Err(RuleError::IncompleteGroup);
    }
    if group_has_mortgage(state, street.group) {
        return Err(RuleError::GroupHasMortgage);
    }
    if ts.buildings >= 5 {
        return Err(RuleError::MaxBuildingsReached);
    }

    let group = &board.groups[street.group as usize];
    if state.config.even_build {
        let min_b = group
            .tiles
            .iter()
            .map(|&idx| state.tiles[idx as usize].buildings)
            .min()
            .unwrap_or(0);
        if ts.buildings > min_b {
            return Err(RuleError::UnevenBuild);
        }
    }

    if ts.buildings == 4 {
        // Hotel requires 4 houses on every street in the group
        let all_four = group
            .tiles
            .iter()
            .all(|&idx| state.tiles[idx as usize].buildings >= 4);
        if !all_four {
            return Err(RuleError::UnevenBuild);
        }
        if state.bank.hotels == 0 {
            return Err(RuleError::BankBuildingShortage);
        }
    } else if state.bank.houses == 0 {
        return Err(RuleError::BankBuildingShortage);
    }

    let p = find_player(state, player)?;
    if p.cash < street.house_cost {
        return Err(RuleError::InsufficientFunds);
    }

    Ok(street.house_cost)
}

fn validate_sell_building(
    state: &GameState,
    player: PlayerId,
    tile: TileIndex,
) -> Result<i64, RuleError> {
    can_manage_assets(state, player)?;
    let board = board_data();
    let tile_def = board
        .tiles
        .get(tile as usize)
        .ok_or(RuleError::InvalidTile)?;
    let street = tile_def.street().ok_or(RuleError::NotStreet)?;
    let ts = &state.tiles[tile as usize];
    if ts.owner != Some(player) {
        return Err(RuleError::NotOwner);
    }
    if ts.buildings == 0 {
        return Err(RuleError::NoBuildingsToSell);
    }

    if state.config.even_build {
        let group = &board.groups[street.group as usize];
        let max_b = group
            .tiles
            .iter()
            .map(|&idx| state.tiles[idx as usize].buildings)
            .max()
            .unwrap_or(0);
        if ts.buildings < max_b {
            return Err(RuleError::UnevenBuild);
        }
    }

    Ok(street.house_cost / 2)
}

fn validate_mortgage(
    state: &GameState,
    player: PlayerId,
    tile: TileIndex,
) -> Result<i64, RuleError> {
    can_manage_assets(state, player)?;
    let board = board_data();
    let tile_def = board
        .tiles
        .get(tile as usize)
        .ok_or(RuleError::InvalidTile)?;
    let mv = tile_def.mortgage_value().ok_or(RuleError::InvalidTile)?;
    let ts = &state.tiles[tile as usize];
    if ts.owner != Some(player) {
        return Err(RuleError::NotOwner);
    }
    if ts.mortgaged {
        return Err(RuleError::AlreadyMortgaged);
    }
    if let Some(street) = tile_def.street() {
        if group_has_buildings(state, street.group) {
            return Err(RuleError::GroupHasBuildings);
        }
    }
    Ok(mv)
}

fn validate_unmortgage(
    state: &GameState,
    player: PlayerId,
    tile: TileIndex,
) -> Result<i64, RuleError> {
    can_manage_assets(state, player)?;
    let board = board_data();
    if (tile as usize) >= board.tiles.len() {
        return Err(RuleError::InvalidTile);
    }
    let ts = &state.tiles[tile as usize];
    if ts.owner != Some(player) {
        return Err(RuleError::NotOwner);
    }
    if !ts.mortgaged {
        return Err(RuleError::NotMortgaged);
    }
    let cost = unmortgage_cost(tile).ok_or(RuleError::InvalidTile)?;
    let p = find_player(state, player)?;
    if p.cash < cost {
        return Err(RuleError::InsufficientFunds);
    }
    Ok(cost)
}

fn validate_trade_terms(
    state: &GameState,
    from: PlayerId,
    to: PlayerId,
    terms: &TradeTerms,
) -> Result<(), RuleError> {
    if from == to {
        return Err(RuleError::InvalidTrade);
    }
    let p_from = find_player(state, from)?;
    let p_to = find_player(state, to)?;

    if terms.give_cash < 0 || terms.receive_cash < 0 {
        return Err(RuleError::InvalidTrade);
    }
    if terms.give_cash > p_from.cash || terms.receive_cash > p_to.cash {
        return Err(RuleError::InsufficientFunds);
    }

    let is_empty = terms.give_cash == 0
        && terms.receive_cash == 0
        && terms.give_tiles.is_empty()
        && terms.receive_tiles.is_empty()
        && terms.give_jail_cards.is_empty()
        && terms.receive_jail_cards.is_empty();
    if is_empty {
        return Err(RuleError::InvalidTrade);
    }

    let board = board_data();

    let check_tiles = |owner: PlayerId, tiles: &[TileIndex]| -> Result<(), RuleError> {
        let mut seen = Vec::with_capacity(tiles.len());
        for &t in tiles {
            if seen.contains(&t) {
                return Err(RuleError::InvalidTrade);
            }
            seen.push(t);
            let def = board.tiles.get(t as usize).ok_or(RuleError::InvalidTile)?;
            if !def.is_buyable() {
                return Err(RuleError::InvalidTile);
            }
            if state.tiles[t as usize].owner != Some(owner) {
                return Err(RuleError::NotOwner);
            }
            if let Some(street) = def.street() {
                if group_has_buildings(state, street.group) {
                    return Err(RuleError::GroupHasBuildings);
                }
            }
        }
        Ok(())
    };

    check_tiles(from, &terms.give_tiles)?;
    check_tiles(to, &terms.receive_tiles)?;

    for &cid in &terms.give_jail_cards {
        if !p_from.jail_cards.contains(&cid) {
            return Err(RuleError::NoJailCard);
        }
    }
    for &cid in &terms.receive_jail_cards {
        if !p_to.jail_cards.contains(&cid) {
            return Err(RuleError::NoJailCard);
        }
    }

    Ok(())
}

/// Validate whether `player` may execute `action` in `state`.
pub fn validate(state: &GameState, player: PlayerId, action: &Action) -> Result<(), RuleError> {
    if state.turn.phase == Phase::GameOver {
        return Err(RuleError::GameOver);
    }

    // System actions
    match action {
        Action::Timeout | Action::PlayerLeft => {
            find_player(state, player)?;
            return Ok(());
        }
        _ => {}
    }

    let p = find_player(state, player)?;

    match action {
        Action::RollDice => {
            if state.turn.current != player {
                return Err(RuleError::NotYourTurn);
            }
            if !matches!(state.turn.phase, Phase::PreRoll | Phase::InJailPreRoll) {
                return Err(RuleError::InvalidPhase);
            }
            Ok(())
        }
        Action::Buy => {
            if state.turn.current != player {
                return Err(RuleError::NotYourTurn);
            }
            if state.turn.phase != Phase::BuyDecision {
                return Err(RuleError::InvalidPhase);
            }
            match &state.pending {
                Some(Pending::BuyOrAuction { price, .. }) => {
                    if p.cash < *price {
                        return Err(RuleError::InsufficientFunds);
                    }
                    Ok(())
                }
                _ => Err(RuleError::InvalidPhase),
            }
        }
        Action::Decline => {
            if state.turn.current != player {
                return Err(RuleError::NotYourTurn);
            }
            if state.turn.phase != Phase::BuyDecision {
                return Err(RuleError::InvalidPhase);
            }
            match &state.pending {
                Some(Pending::BuyOrAuction { .. }) => Ok(()),
                _ => Err(RuleError::InvalidPhase),
            }
        }
        Action::Bid { amount } => {
            if state.turn.phase != Phase::Auction {
                return Err(RuleError::InvalidPhase);
            }
            match &state.pending {
                Some(Pending::Auction(a)) => {
                    let expected = a
                        .active_bidders
                        .get(a.current_bidder_idx)
                        .copied()
                        .ok_or(RuleError::NotAuctionBidder)?;
                    if expected != player {
                        return Err(RuleError::NotAuctionBidder);
                    }
                    let min_bid = (a.highest_bid + 1).max(1);
                    if *amount < min_bid {
                        return Err(RuleError::BidTooLow);
                    }
                    if p.cash < *amount {
                        return Err(RuleError::InsufficientFunds);
                    }
                    Ok(())
                }
                Some(Pending::HouseShortageAuction(a)) => {
                    let expected = a
                        .active_bidders
                        .get(a.current_bidder_idx)
                        .copied()
                        .ok_or(RuleError::NotAuctionBidder)?;
                    if expected != player {
                        return Err(RuleError::NotAuctionBidder);
                    }
                    let min_bid = (a.highest_bid + 1).max(1);
                    if *amount < min_bid {
                        return Err(RuleError::BidTooLow);
                    }
                    if p.cash < *amount {
                        return Err(RuleError::InsufficientFunds);
                    }
                    Ok(())
                }
                _ => Err(RuleError::InvalidPhase),
            }
        }
        Action::PassAuction => {
            if state.turn.phase != Phase::Auction {
                return Err(RuleError::InvalidPhase);
            }
            match &state.pending {
                Some(Pending::Auction(a)) => {
                    let expected = a
                        .active_bidders
                        .get(a.current_bidder_idx)
                        .copied()
                        .ok_or(RuleError::NotAuctionBidder)?;
                    if expected != player {
                        return Err(RuleError::NotAuctionBidder);
                    }
                    Ok(())
                }
                Some(Pending::HouseShortageAuction(a)) => {
                    let expected = a
                        .active_bidders
                        .get(a.current_bidder_idx)
                        .copied()
                        .ok_or(RuleError::NotAuctionBidder)?;
                    if expected != player {
                        return Err(RuleError::NotAuctionBidder);
                    }
                    Ok(())
                }
                _ => Err(RuleError::InvalidPhase),
            }
        }
        Action::Build { tile } => {
            validate_build(state, player, *tile)?;
            Ok(())
        }
        Action::SellBuilding { tile } => {
            validate_sell_building(state, player, *tile)?;
            Ok(())
        }
        Action::Mortgage { tile } => {
            validate_mortgage(state, player, *tile)?;
            Ok(())
        }
        Action::Unmortgage { tile } => {
            validate_unmortgage(state, player, *tile)?;
            Ok(())
        }
        Action::PayJailFine => {
            if state.turn.current != player {
                return Err(RuleError::NotYourTurn);
            }
            if state.turn.phase != Phase::InJailPreRoll || !p.jail.in_jail {
                return Err(RuleError::InvalidPhase);
            }
            let fine = board_data().jail_fine;
            if p.cash < fine {
                return Err(RuleError::InsufficientFunds);
            }
            Ok(())
        }
        Action::UseJailCard => {
            if state.turn.current != player {
                return Err(RuleError::NotYourTurn);
            }
            if state.turn.phase != Phase::InJailPreRoll || !p.jail.in_jail {
                return Err(RuleError::InvalidPhase);
            }
            if p.jail_cards.is_empty() {
                return Err(RuleError::NoJailCard);
            }
            Ok(())
        }
        Action::ProposeTrade { to, terms } => {
            can_trade_now(state, player)?;
            let duplicate = state
                .trades
                .iter()
                .any(|t| (t.from == player && t.to == *to) || (t.from == *to && t.to == player));
            if duplicate {
                return Err(RuleError::DuplicateTrade);
            }
            validate_trade_terms(state, player, *to, terms)
        }
        Action::AcceptTrade { trade_id } => {
            can_trade_now(state, player)?;
            let offer = state
                .trades
                .iter()
                .find(|t| t.id == *trade_id)
                .ok_or(RuleError::TradeNotFound)?;
            if offer.to != player {
                return Err(RuleError::NotTradeParticipant);
            }
            validate_trade_terms(state, offer.from, offer.to, &offer.terms)
        }
        Action::RejectTrade { trade_id } => {
            can_trade_now(state, player)?;
            let offer = state
                .trades
                .iter()
                .find(|t| t.id == *trade_id)
                .ok_or(RuleError::TradeNotFound)?;
            if offer.to != player {
                return Err(RuleError::NotTradeParticipant);
            }
            Ok(())
        }
        Action::CancelTrade { trade_id } => {
            let offer = state
                .trades
                .iter()
                .find(|t| t.id == *trade_id)
                .ok_or(RuleError::TradeNotFound)?;
            if offer.from != player {
                return Err(RuleError::NotTradeParticipant);
            }
            Ok(())
        }
        Action::CounterTrade { trade_id, terms } => {
            can_trade_now(state, player)?;
            let offer = state
                .trades
                .iter()
                .find(|t| t.id == *trade_id)
                .ok_or(RuleError::TradeNotFound)?;
            if offer.to != player {
                return Err(RuleError::NotTradeParticipant);
            }
            validate_trade_terms(state, player, offer.from, terms)
        }
        Action::EndTurn => {
            if state.turn.current != player {
                return Err(RuleError::NotYourTurn);
            }
            if state.turn.phase == Phase::Debt {
                return Err(RuleError::DebtUnresolved);
            }
            if state.turn.phase != Phase::PostRoll {
                return Err(RuleError::InvalidPhase);
            }
            Ok(())
        }
        Action::DeclareBankruptcy => {
            if state.turn.phase != Phase::Debt {
                return Err(RuleError::NotInDebt);
            }
            match &state.pending {
                Some(Pending::Debt(d)) if d.debtor == player => Ok(()),
                _ => Err(RuleError::NotYourTurn),
            }
        }
        Action::Timeout | Action::PlayerLeft => Ok(()),
    }
}

/// Enumerate all legal action templates for `player` in `state`.
pub fn legal_actions(state: &GameState, player: PlayerId) -> Vec<ActionTemplate> {
    if state.turn.phase == Phase::GameOver || find_player(state, player).is_err() {
        return Vec::new();
    }
    let mut out = Vec::new();
    let p = &state.players[player as usize];

    if validate(state, player, &Action::RollDice).is_ok() {
        out.push(ActionTemplate::RollDice);
    }
    if validate(state, player, &Action::PayJailFine).is_ok() {
        out.push(ActionTemplate::PayJailFine {
            fine: board_data().jail_fine,
        });
    }
    if validate(state, player, &Action::UseJailCard).is_ok() {
        out.push(ActionTemplate::UseJailCard);
    }

    if let Some(Pending::BuyOrAuction { tile, price }) = &state.pending {
        if validate(state, player, &Action::Buy).is_ok() {
            out.push(ActionTemplate::Buy {
                tile: *tile,
                price: *price,
            });
        }
        if validate(state, player, &Action::Decline).is_ok() {
            out.push(ActionTemplate::Decline { tile: *tile });
        }
    }

    if let Some(Pending::Auction(a)) = &state.pending {
        if a.active_bidders.get(a.current_bidder_idx) == Some(&player) {
            let min_amount = (a.highest_bid + 1).max(1);
            if p.cash >= min_amount {
                out.push(ActionTemplate::Bid {
                    min_amount,
                    max_amount: p.cash,
                });
            }
            out.push(ActionTemplate::PassAuction);
        }
    }
    if let Some(Pending::HouseShortageAuction(a)) = &state.pending {
        if a.active_bidders.get(a.current_bidder_idx) == Some(&player) {
            let min_amount = (a.highest_bid + 1).max(1);
            if p.cash >= min_amount {
                out.push(ActionTemplate::Bid {
                    min_amount,
                    max_amount: p.cash,
                });
            }
            out.push(ActionTemplate::PassAuction);
        }
    }

    if can_manage_assets(state, player).is_ok() {
        for idx in 0..state.tiles.len() {
            let tile = idx as TileIndex;
            if let Ok(cost) = validate_build(state, player, tile) {
                out.push(ActionTemplate::Build { tile, cost });
            }
            if let Ok(refund) = validate_sell_building(state, player, tile) {
                out.push(ActionTemplate::SellBuilding { tile, refund });
            }
            if let Ok(value) = validate_mortgage(state, player, tile) {
                out.push(ActionTemplate::Mortgage { tile, value });
            }
            if let Ok(cost) = validate_unmortgage(state, player, tile) {
                out.push(ActionTemplate::Unmortgage { tile, cost });
            }
        }
    }

    if can_trade_now(state, player).is_ok() {
        let other_active = state.players.iter().any(|o| !o.bankrupt && o.id != player);
        if other_active {
            out.push(ActionTemplate::ProposeTrade);
        }
        for offer in &state.trades {
            if offer.to == player {
                if validate_trade_terms(state, offer.from, offer.to, &offer.terms).is_ok() {
                    out.push(ActionTemplate::AcceptTrade { trade_id: offer.id });
                }
                out.push(ActionTemplate::RejectTrade { trade_id: offer.id });
                out.push(ActionTemplate::CounterTrade { trade_id: offer.id });
            } else if offer.from == player {
                out.push(ActionTemplate::CancelTrade { trade_id: offer.id });
            }
        }
    }

    if validate(state, player, &Action::EndTurn).is_ok() {
        out.push(ActionTemplate::EndTurn);
    }
    if validate(state, player, &Action::DeclareBankruptcy).is_ok() {
        out.push(ActionTemplate::DeclareBankruptcy);
    }

    out
}

/// Pure reducer: validates and applies `action` for `player`, returning `(new_state, events)`.
pub fn apply(
    state: &GameState,
    player: PlayerId,
    action: &Action,
) -> Result<(GameState, Vec<GameEvent>), RuleError> {
    validate(state, player, action)?;
    let mut next = state.clone();
    let mut events = Vec::new();

    match action {
        Action::RollDice => handle_roll_dice(&mut next, player, &mut events),
        Action::Buy => handle_buy(&mut next, player, &mut events),
        Action::Decline => handle_decline(&mut next, &mut events),
        Action::Bid { amount } => handle_bid(&mut next, player, *amount, &mut events),
        Action::PassAuction => handle_pass_auction(&mut next, player, &mut events),
        Action::Build { tile } => handle_build(&mut next, player, *tile, &mut events),
        Action::SellBuilding { tile } => {
            handle_sell_building(&mut next, player, *tile, &mut events)
        }
        Action::Mortgage { tile } => handle_mortgage(&mut next, player, *tile, &mut events),
        Action::Unmortgage { tile } => handle_unmortgage(&mut next, player, *tile, &mut events),
        Action::PayJailFine => handle_pay_jail_fine(&mut next, player, &mut events),
        Action::UseJailCard => handle_use_jail_card(&mut next, player, &mut events),
        Action::ProposeTrade { to, terms } => {
            handle_propose_trade(&mut next, player, *to, terms.clone(), &mut events)
        }
        Action::AcceptTrade { trade_id } => handle_accept_trade(&mut next, *trade_id, &mut events),
        Action::RejectTrade { trade_id } => handle_reject_trade(&mut next, *trade_id, &mut events),
        Action::CancelTrade { trade_id } => handle_cancel_trade(&mut next, *trade_id, &mut events),
        Action::CounterTrade { trade_id, terms } => {
            handle_counter_trade(&mut next, player, *trade_id, terms.clone(), &mut events)
        }
        Action::EndTurn => handle_end_turn(&mut next, &mut events),
        Action::DeclareBankruptcy => handle_bankruptcy(&mut next, player, &mut events),
        Action::Timeout => handle_timeout(&mut next, player, &mut events),
        Action::PlayerLeft => handle_player_left(&mut next, player, &mut events),
    }

    next.version += 1;
    Ok((next, events))
}

fn send_to_jail(
    state: &mut GameState,
    player: PlayerId,
    reason: &str,
    events: &mut Vec<GameEvent>,
) {
    let jail_tile = board_data().jail_tile;
    let p = &mut state.players[player as usize];
    p.position = jail_tile;
    p.jail.in_jail = true;
    p.jail.turns_in_jail = 0;
    state.turn.extra_roll = false;
    state.turn.doubles_this_turn = 0;
    state.turn.phase = Phase::PostRoll;
    state.pending = None;
    events.push(GameEvent::SentToJail {
        player,
        reason: reason.to_string(),
    });
}

fn handle_pay_jail_fine(state: &mut GameState, player: PlayerId, events: &mut Vec<GameEvent>) {
    let fine = board_data().jail_fine;
    let dest = if state.config.free_parking_jackpot {
        MoneyAccount::FreeParkingPot
    } else {
        MoneyAccount::Bank
    };
    transfer(state, MoneyAccount::Player(player), dest, fine);
    let p = &mut state.players[player as usize];
    p.jail.in_jail = false;
    p.jail.turns_in_jail = 0;
    state.turn.phase = Phase::PreRoll;
    events.push(GameEvent::LeftJail {
        player,
        method: "FINE".into(),
    });
}

fn handle_use_jail_card(state: &mut GameState, player: PlayerId, events: &mut Vec<GameEvent>) {
    let card_id = state.players[player as usize].jail_cards.remove(0);
    if state.decks.held_fortune_jail == Some(player) && card_id < 16 {
        state.decks.held_fortune_jail = None;
        state.decks.fortune.push(card_id);
    } else if state.decks.held_treasury_jail == Some(player) && card_id >= 16 {
        state.decks.held_treasury_jail = None;
        state.decks.treasury.push(card_id);
    } else if card_id < 16 {
        state.decks.held_fortune_jail = None;
        state.decks.fortune.push(card_id);
    } else {
        state.decks.held_treasury_jail = None;
        state.decks.treasury.push(card_id);
    }
    let p = &mut state.players[player as usize];
    p.jail.in_jail = false;
    p.jail.turns_in_jail = 0;
    state.turn.phase = Phase::PreRoll;
    events.push(GameEvent::LeftJail {
        player,
        method: "CARD".into(),
    });
}

fn handle_roll_dice(state: &mut GameState, player: PlayerId, events: &mut Vec<GameEvent>) {
    let d1 = state.rng.roll_d6();
    let d2 = state.rng.roll_d6();
    let roll = DiceRoll { d1, d2 };
    let is_double = roll.is_double();
    state.turn.last_roll = Some(roll);

    events.push(GameEvent::DiceRolled {
        player,
        d1,
        d2,
        is_double,
    });

    let in_jail = state.players[player as usize].jail.in_jail;
    if in_jail {
        if is_double {
            let p = &mut state.players[player as usize];
            p.jail.in_jail = false;
            p.jail.turns_in_jail = 0;
            state.turn.extra_roll = false;
            state.turn.doubles_this_turn = 0;
            events.push(GameEvent::LeftJail {
                player,
                method: "DOUBLES".into(),
            });
            move_forward_and_resolve(state, player, roll.total(), 1, None, events);
        } else {
            let turns = state.players[player as usize].jail.turns_in_jail + 1;
            state.players[player as usize].jail.turns_in_jail = turns;
            if turns >= board_data().max_jail_turns {
                let fine = board_data().jail_fine;
                let creditor = if state.config.free_parking_jackpot {
                    Creditor::FreeParkingPot
                } else {
                    Creditor::Bank
                };
                if state.players[player as usize].cash >= fine {
                    transfer(state, MoneyAccount::Player(player), creditor.into(), fine);
                    let p = &mut state.players[player as usize];
                    p.jail.in_jail = false;
                    p.jail.turns_in_jail = 0;
                    state.turn.extra_roll = false;
                    events.push(GameEvent::LeftJail {
                        player,
                        method: "FORCED_FINE".into(),
                    });
                    move_forward_and_resolve(state, player, roll.total(), 1, None, events);
                } else {
                    enter_debt(
                        state,
                        player,
                        creditor,
                        fine,
                        Vec::new(),
                        Phase::PostRoll,
                        Some(roll),
                        events,
                    );
                }
            } else {
                state.turn.extra_roll = false;
                state.turn.phase = Phase::PostRoll;
            }
        }
        return;
    }

    if is_double {
        state.turn.doubles_this_turn += 1;
        if state.turn.doubles_this_turn >= 3 {
            send_to_jail(state, player, "THREE_DOUBLES", events);
            return;
        }
        state.turn.extra_roll = true;
    } else {
        state.turn.extra_roll = false;
    }

    move_forward_and_resolve(state, player, roll.total(), 1, None, events);
}

fn move_forward_and_resolve(
    state: &mut GameState,
    player: PlayerId,
    steps: u8,
    station_mult: u8,
    utility_override: Option<u8>,
    events: &mut Vec<GameEvent>,
) {
    let from = state.players[player as usize].position;
    let board_len = board_data().tiles.len() as u8;
    let mut path = Vec::with_capacity(steps as usize);
    let mut cur = from;
    let mut passed_go = false;
    for _ in 0..steps {
        cur = (cur + 1) % board_len;
        path.push(cur);
        if cur == 0 {
            passed_go = true;
        }
    }
    state.players[player as usize].position = cur;
    events.push(GameEvent::TokenMoved {
        player,
        from,
        to: cur,
        path,
    });

    if passed_go {
        let base_salary = board_data().go_salary;
        let amount = if cur == 0 && state.config.double_go_on_land {
            base_salary * 2
        } else {
            base_salary
        };
        transfer(
            state,
            MoneyAccount::Bank,
            MoneyAccount::Player(player),
            amount,
        );
        events.push(GameEvent::PassedGo { player, amount });
    }

    resolve_tile(state, player, cur, station_mult, utility_override, events);
}

fn move_to_tile_and_resolve(
    state: &mut GameState,
    player: PlayerId,
    target: TileIndex,
    collect_go: bool,
    station_mult: u8,
    utility_override: Option<u8>,
    events: &mut Vec<GameEvent>,
) {
    let from = state.players[player as usize].position;
    let board_len = board_data().tiles.len() as u8;
    let steps = if target >= from {
        target - from
    } else {
        board_len - from + target
    };
    if steps == 0 {
        resolve_tile(
            state,
            player,
            target,
            station_mult,
            utility_override,
            events,
        );
        return;
    }
    if collect_go {
        move_forward_and_resolve(state, player, steps, station_mult, utility_override, events);
    } else {
        let mut path = Vec::with_capacity(steps as usize);
        let mut cur = from;
        for _ in 0..steps {
            cur = (cur + 1) % board_len;
            path.push(cur);
        }
        state.players[player as usize].position = target;
        events.push(GameEvent::TokenMoved {
            player,
            from,
            to: target,
            path,
        });
        resolve_tile(
            state,
            player,
            target,
            station_mult,
            utility_override,
            events,
        );
    }
}

fn resolve_tile(
    state: &mut GameState,
    player: PlayerId,
    tile: TileIndex,
    station_mult: u8,
    utility_override: Option<u8>,
    events: &mut Vec<GameEvent>,
) {
    let board = board_data();
    let tile_def = &board.tiles[tile as usize];

    match &tile_def.kind {
        TileKind::Go | TileKind::Jail => {
            state.turn.phase = Phase::PostRoll;
        }
        TileKind::FreeParking => {
            if state.config.free_parking_jackpot && state.bank.free_parking_pot > 0 {
                let pot = state.bank.free_parking_pot;
                transfer(
                    state,
                    MoneyAccount::FreeParkingPot,
                    MoneyAccount::Player(player),
                    pot,
                );
                events.push(GameEvent::PotCollected {
                    player,
                    amount: pot,
                });
            }
            state.turn.phase = Phase::PostRoll;
        }
        TileKind::GoToJail => {
            send_to_jail(state, player, "TILE", events);
        }
        TileKind::Tax { amount } => {
            let amount = *amount;
            let to_pot = state.config.free_parking_jackpot;
            let creditor = if to_pot {
                Creditor::FreeParkingPot
            } else {
                Creditor::Bank
            };
            if state.players[player as usize].cash >= amount {
                transfer(state, MoneyAccount::Player(player), creditor.into(), amount);
                events.push(GameEvent::TaxPaid {
                    player,
                    tile,
                    amount,
                    to_pot,
                });
                state.turn.phase = Phase::PostRoll;
            } else {
                enter_debt(
                    state,
                    player,
                    creditor,
                    amount,
                    Vec::new(),
                    Phase::PostRoll,
                    None,
                    events,
                );
            }
        }
        TileKind::Card { deck } => {
            draw_and_resolve_card(state, player, *deck, events);
        }
        TileKind::Street(_) | TileKind::Station { .. } | TileKind::Utility { .. } => {
            let owner = state.tiles[tile as usize].owner;
            match owner {
                None => {
                    let price = tile_def.price().unwrap_or(0);
                    state.pending = Some(Pending::BuyOrAuction { tile, price });
                    state.turn.phase = Phase::BuyDecision;
                }
                Some(owner_id) if owner_id == player => {
                    state.turn.phase = Phase::PostRoll;
                }
                Some(_) => {
                    let dice_total = if utility_override.is_some() {
                        let d1 = state.rng.roll_d6();
                        let d2 = state.rng.roll_d6();
                        events.push(GameEvent::DiceRolled {
                            player,
                            d1,
                            d2,
                            is_double: d1 == d2,
                        });
                        d1 + d2
                    } else {
                        state.turn.last_roll.map(|r| r.total()).unwrap_or(7)
                    };
                    if let Some((owner_id, rent)) =
                        calculate_rent(state, tile, dice_total, station_mult, utility_override)
                    {
                        if state.players[player as usize].cash >= rent {
                            transfer(
                                state,
                                MoneyAccount::Player(player),
                                MoneyAccount::Player(owner_id),
                                rent,
                            );
                            events.push(GameEvent::RentPaid {
                                from: player,
                                to: owner_id,
                                tile,
                                amount: rent,
                            });
                            state.turn.phase = Phase::PostRoll;
                        } else {
                            enter_debt(
                                state,
                                player,
                                Creditor::Player {
                                    player_id: owner_id,
                                },
                                rent,
                                Vec::new(),
                                Phase::PostRoll,
                                None,
                                events,
                            );
                        }
                    } else {
                        state.turn.phase = Phase::PostRoll;
                    }
                }
            }
        }
    }
}

fn draw_and_resolve_card(
    state: &mut GameState,
    player: PlayerId,
    deck: DeckKind,
    events: &mut Vec<GameEvent>,
) {
    let card_id = match deck {
        DeckKind::Fortune => {
            if state.decks.fortune.is_empty() {
                state.turn.phase = Phase::PostRoll;
                return;
            }
            state.decks.fortune.remove(0)
        }
        DeckKind::Treasury => {
            if state.decks.treasury.is_empty() {
                state.turn.phase = Phase::PostRoll;
                return;
            }
            state.decks.treasury.remove(0)
        }
    };

    let Some(card) = card_by_id(card_id) else {
        state.turn.phase = Phase::PostRoll;
        return;
    };

    events.push(GameEvent::CardDrawn {
        player,
        deck,
        card_id,
        title: card.title.clone(),
        text: card.text.clone(),
    });

    if matches!(card.effect, CardEffect::GetOutOfJailFree) {
        state.players[player as usize].jail_cards.push(card_id);
        match deck {
            DeckKind::Fortune => state.decks.held_fortune_jail = Some(player),
            DeckKind::Treasury => state.decks.held_treasury_jail = Some(player),
        }
        state.turn.phase = Phase::PostRoll;
        return;
    }

    // Return drawn card to bottom of deck
    match deck {
        DeckKind::Fortune => state.decks.fortune.push(card_id),
        DeckKind::Treasury => state.decks.treasury.push(card_id),
    }

    match card.effect {
        CardEffect::MoveTo { tile, collect_go } => {
            move_to_tile_and_resolve(state, player, tile, collect_go, 1, None, events);
        }
        CardEffect::MoveRelative { delta } => {
            let board_len = board_data().tiles.len() as i16;
            let from = state.players[player as usize].position;
            let mut cur = from as i16;
            let step: i16 = if delta >= 0 { 1 } else { -1 };
            let mut path = Vec::with_capacity(delta.unsigned_abs() as usize);
            for _ in 0..delta.unsigned_abs() {
                cur = (cur + step).rem_euclid(board_len);
                path.push(cur as u8);
            }
            let to = cur as u8;
            state.players[player as usize].position = to;
            events.push(GameEvent::TokenMoved {
                player,
                from,
                to,
                path,
            });
            resolve_tile(state, player, to, 1, None, events);
        }
        CardEffect::Collect { amount } => {
            transfer(
                state,
                MoneyAccount::Bank,
                MoneyAccount::Player(player),
                amount,
            );
            state.turn.phase = Phase::PostRoll;
        }
        CardEffect::Pay { amount } => {
            let creditor = if state.config.free_parking_jackpot {
                Creditor::FreeParkingPot
            } else {
                Creditor::Bank
            };
            charge_player(
                state,
                player,
                creditor,
                amount,
                Vec::new(),
                Phase::PostRoll,
                events,
            );
        }
        CardEffect::PayEachPlayer { amount } => {
            let recipients: Vec<PlayerId> = state
                .players
                .iter()
                .filter(|p| !p.bankrupt && p.id != player)
                .map(|p| p.id)
                .collect();
            let mut remaining: Vec<(Creditor, i64)> = recipients
                .into_iter()
                .map(|id| (Creditor::Player { player_id: id }, amount))
                .collect();
            pay_obligations_queue(state, player, &mut remaining, Phase::PostRoll, events);
        }
        CardEffect::CollectFromEachPlayer { amount } => {
            let payers: Vec<PlayerId> = state
                .players
                .iter()
                .filter(|p| !p.bankrupt && p.id != player)
                .map(|p| p.id)
                .collect();
            // Collect immediately from everyone who can pay; if any player cannot pay, put them in debt
            for pid in payers {
                if state.players[pid as usize].cash >= amount {
                    transfer(
                        state,
                        MoneyAccount::Player(pid),
                        MoneyAccount::Player(player),
                        amount,
                    );
                } else {
                    // Transfer remaining cash if they have any? No, enter debt for full amount so rules are strict
                    enter_debt(
                        state,
                        pid,
                        Creditor::Player { player_id: player },
                        amount,
                        Vec::new(),
                        Phase::PostRoll,
                        None,
                        events,
                    );
                    return;
                }
            }
            state.turn.phase = Phase::PostRoll;
        }
        CardEffect::Repairs {
            per_house,
            per_hotel,
        } => {
            let mut houses = 0i64;
            let mut hotels = 0i64;
            for ts in &state.tiles {
                if ts.owner == Some(player) {
                    if ts.buildings == 5 {
                        hotels += 1;
                    } else {
                        houses += ts.buildings as i64;
                    }
                }
            }
            let total = houses * per_house + hotels * per_hotel;
            if total > 0 {
                let creditor = if state.config.free_parking_jackpot {
                    Creditor::FreeParkingPot
                } else {
                    Creditor::Bank
                };
                charge_player(
                    state,
                    player,
                    creditor,
                    total,
                    Vec::new(),
                    Phase::PostRoll,
                    events,
                );
            } else {
                state.turn.phase = Phase::PostRoll;
            }
        }
        CardEffect::GoToJail => {
            send_to_jail(state, player, "CARD", events);
        }
        CardEffect::GetOutOfJailFree => unreachable!(),
        CardEffect::NearestStation { rent_multiplier } => {
            let pos = state.players[player as usize].position;
            let board = board_data();
            let stations: Vec<u8> = board
                .tiles
                .iter()
                .filter(|t| matches!(t.kind, TileKind::Station { .. }))
                .map(|t| t.index)
                .collect();
            let target = stations
                .iter()
                .copied()
                .find(|&s| s > pos)
                .unwrap_or(stations[0]);
            move_to_tile_and_resolve(state, player, target, true, rent_multiplier, None, events);
        }
        CardEffect::NearestUtility { dice_multiplier } => {
            let pos = state.players[player as usize].position;
            let board = board_data();
            let utils: Vec<u8> = board
                .tiles
                .iter()
                .filter(|t| matches!(t.kind, TileKind::Utility { .. }))
                .map(|t| t.index)
                .collect();
            let target = utils.iter().copied().find(|&u| u > pos).unwrap_or(utils[0]);
            move_to_tile_and_resolve(
                state,
                player,
                target,
                true,
                1,
                Some(dice_multiplier),
                events,
            );
        }
    }
}

fn pay_obligations_queue(
    state: &mut GameState,
    debtor: PlayerId,
    queue: &mut Vec<(Creditor, i64)>,
    return_phase: Phase,
    events: &mut Vec<GameEvent>,
) {
    while !queue.is_empty() {
        let (creditor, amount) = queue[0];
        if state.players[debtor as usize].cash >= amount {
            transfer(state, MoneyAccount::Player(debtor), creditor.into(), amount);
            queue.remove(0);
        } else {
            let (cred, amt) = queue.remove(0);
            let remaining = std::mem::take(queue);
            enter_debt(
                state,
                debtor,
                cred,
                amt,
                remaining,
                return_phase,
                None,
                events,
            );
            return;
        }
    }
    state.turn.phase = return_phase;
}

fn charge_player(
    state: &mut GameState,
    debtor: PlayerId,
    creditor: Creditor,
    amount: i64,
    queued: Vec<(Creditor, i64)>,
    return_phase: Phase,
    events: &mut Vec<GameEvent>,
) {
    if amount <= 0 {
        state.turn.phase = return_phase;
        return;
    }
    if state.players[debtor as usize].cash >= amount {
        transfer(state, MoneyAccount::Player(debtor), creditor.into(), amount);
        if queued.is_empty() {
            state.turn.phase = return_phase;
        } else {
            let mut q = queued;
            pay_obligations_queue(state, debtor, &mut q, return_phase, events);
        }
    } else {
        enter_debt(
            state,
            debtor,
            creditor,
            amount,
            queued,
            return_phase,
            None,
            events,
        );
    }
}

#[allow(clippy::too_many_arguments)]
fn enter_debt(
    state: &mut GameState,
    debtor: PlayerId,
    creditor: Creditor,
    amount: i64,
    queued: Vec<(Creditor, i64)>,
    return_phase: Phase,
    pending_jail_move: Option<DiceRoll>,
    events: &mut Vec<GameEvent>,
) {
    state.turn.phase = Phase::Debt;
    state.pending = Some(Pending::Debt(DebtState {
        debtor,
        creditor,
        amount,
        queued,
        return_phase,
        pending_jail_move,
    }));
    events.push(GameEvent::DebtStarted {
        debtor,
        creditor,
        amount,
    });
}

fn try_settle_debt(state: &mut GameState, events: &mut Vec<GameEvent>) {
    let Some(Pending::Debt(debt)) = state.pending.clone() else {
        return;
    };
    if state.players[debt.debtor as usize].cash < debt.amount {
        return;
    }
    transfer(
        state,
        MoneyAccount::Player(debt.debtor),
        debt.creditor.into(),
        debt.amount,
    );
    events.push(GameEvent::DebtCleared {
        debtor: debt.debtor,
    });

    let mut queued = debt.queued;
    if !queued.is_empty() {
        state.pending = None;
        pay_obligations_queue(state, debt.debtor, &mut queued, debt.return_phase, events);
        return;
    }

    state.pending = None;
    if let Some(roll) = debt.pending_jail_move {
        let p = &mut state.players[debt.debtor as usize];
        p.jail.in_jail = false;
        p.jail.turns_in_jail = 0;
        state.turn.extra_roll = false;
        events.push(GameEvent::LeftJail {
            player: debt.debtor,
            method: "FORCED_FINE".into(),
        });
        move_forward_and_resolve(state, debt.debtor, roll.total(), 1, None, events);
    } else {
        state.turn.phase = debt.return_phase;
    }
}

fn handle_buy(state: &mut GameState, player: PlayerId, events: &mut Vec<GameEvent>) {
    let Some(Pending::BuyOrAuction { tile, price }) = state.pending.take() else {
        return;
    };
    transfer(
        state,
        MoneyAccount::Player(player),
        MoneyAccount::Bank,
        price,
    );
    state.tiles[tile as usize].owner = Some(player);
    state.turn.phase = Phase::PostRoll;
    events.push(GameEvent::PropertyBought {
        player,
        tile,
        price,
    });
}

fn start_auction(
    state: &mut GameState,
    tile: TileIndex,
    remaining_tiles: Vec<TileIndex>,
    return_phase: Phase,
    events: &mut Vec<GameEvent>,
) {
    let n = state.players.len();
    let start = state.turn.current as usize;
    let mut active_bidders = Vec::new();
    for offset in 0..n {
        let idx = (start + offset) % n;
        if !state.players[idx].bankrupt {
            active_bidders.push(state.players[idx].id);
        }
    }
    if active_bidders.is_empty() {
        state.pending = None;
        state.turn.phase = return_phase;
        return;
    }

    state.turn.phase = Phase::Auction;
    state.pending = Some(Pending::Auction(AuctionState {
        tile,
        highest_bid: 0,
        highest_bidder: None,
        active_bidders,
        current_bidder_idx: 0,
        remaining_tiles,
        return_phase,
    }));
    events.push(GameEvent::AuctionStarted { tile });
}

fn handle_decline(state: &mut GameState, events: &mut Vec<GameEvent>) {
    let Some(Pending::BuyOrAuction { tile, .. }) = state.pending.take() else {
        return;
    };
    if state.config.auctions_enabled {
        start_auction(state, tile, Vec::new(), Phase::PostRoll, events);
    } else {
        state.turn.phase = Phase::PostRoll;
    }
}

fn handle_bid(state: &mut GameState, player: PlayerId, amount: i64, events: &mut Vec<GameEvent>) {
    match state.pending.take() {
        Some(Pending::Auction(mut a)) => {
            a.highest_bid = amount;
            a.highest_bidder = Some(player);
            events.push(GameEvent::BidPlaced { player, amount });

            if a.active_bidders.len() == 1 {
                finish_auction(state, a, events);
            } else {
                a.current_bidder_idx = (a.current_bidder_idx + 1) % a.active_bidders.len();
                state.pending = Some(Pending::Auction(a));
            }
        }
        Some(Pending::HouseShortageAuction(mut a)) => {
            a.highest_bid = amount;
            a.highest_bidder = Some(player);
            events.push(GameEvent::BidPlaced { player, amount });
            if a.active_bidders.len() == 1 {
                transfer(
                    state,
                    MoneyAccount::Player(player),
                    MoneyAccount::Bank,
                    a.highest_bid,
                );
                state.turn.phase = a.return_phase;
            } else {
                a.current_bidder_idx = (a.current_bidder_idx + 1) % a.active_bidders.len();
                state.pending = Some(Pending::HouseShortageAuction(a));
            }
        }
        other => {
            state.pending = other;
        }
    }
}

fn handle_pass_auction(state: &mut GameState, player: PlayerId, events: &mut Vec<GameEvent>) {
    match state.pending.take() {
        Some(Pending::Auction(mut a)) => {
            a.active_bidders.remove(a.current_bidder_idx);
            if a.active_bidders.is_empty() {
                finish_auction(state, a, events);
                return;
            }
            if a.current_bidder_idx >= a.active_bidders.len() {
                a.current_bidder_idx = 0;
            }
            if a.active_bidders.len() == 1 && a.highest_bidder == Some(a.active_bidders[0]) {
                finish_auction(state, a, events);
            } else {
                let _ = player;
                state.pending = Some(Pending::Auction(a));
            }
        }
        Some(Pending::HouseShortageAuction(mut a)) => {
            a.active_bidders.remove(a.current_bidder_idx);
            if a.active_bidders.is_empty()
                || (a.active_bidders.len() == 1 && a.highest_bidder == Some(a.active_bidders[0]))
            {
                if let Some(winner) = a.highest_bidder {
                    transfer(
                        state,
                        MoneyAccount::Player(winner),
                        MoneyAccount::Bank,
                        a.highest_bid,
                    );
                }
                state.turn.phase = a.return_phase;
            } else {
                if a.current_bidder_idx >= a.active_bidders.len() {
                    a.current_bidder_idx = 0;
                }
                state.pending = Some(Pending::HouseShortageAuction(a));
            }
        }
        other => {
            state.pending = other;
        }
    }
}

fn finish_auction(state: &mut GameState, mut a: AuctionState, events: &mut Vec<GameEvent>) {
    if let Some(winner) = a.highest_bidder {
        transfer(
            state,
            MoneyAccount::Player(winner),
            MoneyAccount::Bank,
            a.highest_bid,
        );
        state.tiles[a.tile as usize].owner = Some(winner);
        events.push(GameEvent::AuctionWon {
            winner: Some(winner),
            tile: a.tile,
            amount: a.highest_bid,
        });
    } else {
        events.push(GameEvent::AuctionWon {
            winner: None,
            tile: a.tile,
            amount: 0,
        });
    }

    if !a.remaining_tiles.is_empty() {
        let next_tile = a.remaining_tiles.remove(0);
        start_auction(state, next_tile, a.remaining_tiles, a.return_phase, events);
    } else {
        state.pending = None;
        state.turn.phase = a.return_phase;
    }
}

fn handle_build(
    state: &mut GameState,
    player: PlayerId,
    tile: TileIndex,
    events: &mut Vec<GameEvent>,
) {
    let street = board_data().tiles[tile as usize].street().unwrap();
    let cost = street.house_cost;
    transfer(
        state,
        MoneyAccount::Player(player),
        MoneyAccount::Bank,
        cost,
    );

    let ts = &mut state.tiles[tile as usize];
    if ts.buildings == 4 {
        state.bank.hotels -= 1;
        state.bank.houses += 4;
        ts.buildings = 5;
    } else {
        state.bank.houses -= 1;
        ts.buildings += 1;
    }
    let level = ts.buildings;
    events.push(GameEvent::BuildingBuilt {
        player,
        tile,
        level,
        cost,
    });
}

fn handle_sell_building(
    state: &mut GameState,
    player: PlayerId,
    tile: TileIndex,
    events: &mut Vec<GameEvent>,
) {
    let street = board_data().tiles[tile as usize].street().unwrap();
    let half_cost = street.house_cost / 2;
    let current = state.tiles[tile as usize].buildings;

    let (new_level, refund) = if current == 5 {
        state.bank.hotels += 1;
        if state.bank.houses >= 4 {
            state.bank.houses -= 4;
            (4, half_cost)
        } else {
            // Bank house shortage: downgrade to whatever houses bank has
            let avail = state.bank.houses;
            state.bank.houses = 0;
            let levels_sold = (5 - avail) as i64;
            (avail, levels_sold * half_cost)
        }
    } else {
        state.bank.houses += 1;
        (current - 1, half_cost)
    };

    state.tiles[tile as usize].buildings = new_level;
    transfer(
        state,
        MoneyAccount::Bank,
        MoneyAccount::Player(player),
        refund,
    );
    events.push(GameEvent::BuildingSold {
        player,
        tile,
        level: new_level,
        refund,
    });

    try_settle_debt(state, events);
}

fn handle_mortgage(
    state: &mut GameState,
    player: PlayerId,
    tile: TileIndex,
    events: &mut Vec<GameEvent>,
) {
    let mv = board_data().tiles[tile as usize].mortgage_value().unwrap();
    state.tiles[tile as usize].mortgaged = true;
    transfer(state, MoneyAccount::Bank, MoneyAccount::Player(player), mv);
    events.push(GameEvent::Mortgaged {
        player,
        tile,
        value: mv,
    });

    try_settle_debt(state, events);
}

fn handle_unmortgage(
    state: &mut GameState,
    player: PlayerId,
    tile: TileIndex,
    events: &mut Vec<GameEvent>,
) {
    let cost = unmortgage_cost(tile).unwrap();
    transfer(
        state,
        MoneyAccount::Player(player),
        MoneyAccount::Bank,
        cost,
    );
    state.tiles[tile as usize].mortgaged = false;
    events.push(GameEvent::Unmortgaged { player, tile, cost });
}

fn handle_propose_trade(
    state: &mut GameState,
    from: PlayerId,
    to: PlayerId,
    terms: TradeTerms,
    events: &mut Vec<GameEvent>,
) {
    let trade_id = state.next_trade_id;
    state.next_trade_id += 1;
    state.trades.push(TradeOffer {
        id: trade_id,
        from,
        to,
        terms,
    });
    events.push(GameEvent::TradeProposed { trade_id, from, to });
}

fn handle_accept_trade(state: &mut GameState, trade_id: TradeId, events: &mut Vec<GameEvent>) {
    let Some(pos) = state.trades.iter().position(|t| t.id == trade_id) else {
        return;
    };
    let offer = state.trades.remove(pos);
    let from = offer.from;
    let to = offer.to;

    if offer.terms.give_cash > 0 {
        transfer(
            state,
            MoneyAccount::Player(from),
            MoneyAccount::Player(to),
            offer.terms.give_cash,
        );
    }
    if offer.terms.receive_cash > 0 {
        transfer(
            state,
            MoneyAccount::Player(to),
            MoneyAccount::Player(from),
            offer.terms.receive_cash,
        );
    }

    let board = board_data();
    let mut from_interest = 0i64;
    let mut to_interest = 0i64;

    for &tile in &offer.terms.give_tiles {
        state.tiles[tile as usize].owner = Some(to);
        if state.tiles[tile as usize].mortgaged {
            if let Some(mv) = board.tiles[tile as usize].mortgage_value() {
                to_interest += mortgage_interest(mv);
            }
        }
    }
    for &tile in &offer.terms.receive_tiles {
        state.tiles[tile as usize].owner = Some(from);
        if state.tiles[tile as usize].mortgaged {
            if let Some(mv) = board.tiles[tile as usize].mortgage_value() {
                from_interest += mortgage_interest(mv);
            }
        }
    }

    for &cid in &offer.terms.give_jail_cards {
        state.players[from as usize]
            .jail_cards
            .retain(|&c| c != cid);
        state.players[to as usize].jail_cards.push(cid);
        if state.decks.held_fortune_jail == Some(from) && cid < 16 {
            state.decks.held_fortune_jail = Some(to);
        }
        if state.decks.held_treasury_jail == Some(from) && cid >= 16 {
            state.decks.held_treasury_jail = Some(to);
        }
    }
    for &cid in &offer.terms.receive_jail_cards {
        state.players[to as usize].jail_cards.retain(|&c| c != cid);
        state.players[from as usize].jail_cards.push(cid);
        if state.decks.held_fortune_jail == Some(to) && cid < 16 {
            state.decks.held_fortune_jail = Some(from);
        }
        if state.decks.held_treasury_jail == Some(to) && cid >= 16 {
            state.decks.held_treasury_jail = Some(from);
        }
    }

    events.push(GameEvent::TradeCompleted { trade_id, from, to });

    // Remove any other stale trades involving traded tiles/cards
    let remaining_trades: Vec<TradeOffer> = std::mem::take(&mut state.trades)
        .into_iter()
        .filter(|other| validate_trade_terms(state, other.from, other.to, &other.terms).is_ok())
        .collect();
    state.trades = remaining_trades;

    // Charge 10% mortgage transfer fee to recipients of mortgaged properties
    let current_phase = state.turn.phase;
    if to_interest > 0 {
        if state.players[to as usize].cash >= to_interest {
            transfer(
                state,
                MoneyAccount::Player(to),
                MoneyAccount::Bank,
                to_interest,
            );
        } else if state.turn.phase != Phase::Debt {
            enter_debt(
                state,
                to,
                Creditor::Bank,
                to_interest,
                Vec::new(),
                current_phase,
                None,
                events,
            );
            return;
        }
    }
    if from_interest > 0 {
        if state.players[from as usize].cash >= from_interest {
            transfer(
                state,
                MoneyAccount::Player(from),
                MoneyAccount::Bank,
                from_interest,
            );
        } else if state.turn.phase != Phase::Debt {
            enter_debt(
                state,
                from,
                Creditor::Bank,
                from_interest,
                Vec::new(),
                current_phase,
                None,
                events,
            );
            return;
        }
    }

    try_settle_debt(state, events);
}

fn handle_reject_trade(state: &mut GameState, trade_id: TradeId, events: &mut Vec<GameEvent>) {
    state.trades.retain(|t| t.id != trade_id);
    events.push(GameEvent::TradeRejected { trade_id });
}

fn handle_cancel_trade(state: &mut GameState, trade_id: TradeId, events: &mut Vec<GameEvent>) {
    state.trades.retain(|t| t.id != trade_id);
    events.push(GameEvent::TradeCancelled { trade_id });
}

fn handle_counter_trade(
    state: &mut GameState,
    player: PlayerId,
    trade_id: TradeId,
    terms: TradeTerms,
    events: &mut Vec<GameEvent>,
) {
    let Some(pos) = state.trades.iter().position(|t| t.id == trade_id) else {
        return;
    };
    let orig = state.trades.remove(pos);
    events.push(GameEvent::TradeRejected { trade_id });

    let new_id = state.next_trade_id;
    state.next_trade_id += 1;
    state.trades.push(TradeOffer {
        id: new_id,
        from: player,
        to: orig.from,
        terms,
    });
    events.push(GameEvent::TradeProposed {
        trade_id: new_id,
        from: player,
        to: orig.from,
    });
}

fn handle_bankruptcy(state: &mut GameState, player: PlayerId, events: &mut Vec<GameEvent>) {
    let Some(Pending::Debt(debt)) = state.pending.take() else {
        return;
    };
    let board = board_data();

    // Liquidate all buildings on the bankrupt player's tiles back to the bank
    let mut building_liquidation = 0i64;
    for (idx, ts) in state.tiles.iter_mut().enumerate() {
        if ts.owner == Some(player) && ts.buildings > 0 {
            let street = board.tiles[idx].street().unwrap();
            let half = street.house_cost / 2;
            if ts.buildings == 5 {
                state.bank.hotels += 1;
                building_liquidation += 5 * half;
            } else {
                state.bank.houses += ts.buildings;
                building_liquidation += (ts.buildings as i64) * half;
            }
            ts.buildings = 0;
        }
    }

    if building_liquidation > 0 {
        transfer(
            state,
            MoneyAccount::Bank,
            MoneyAccount::Player(player),
            building_liquidation,
        );
    }

    let remaining_cash = state.players[player as usize].cash;
    let jail_cards = std::mem::take(&mut state.players[player as usize].jail_cards);

    state.players[player as usize].bankrupt = true;
    state.trades.retain(|t| t.from != player && t.to != player);

    events.push(GameEvent::PlayerBankrupt {
        player,
        creditor: debt.creditor,
    });

    match debt.creditor {
        Creditor::Player { player_id: cred } => {
            if remaining_cash > 0 {
                transfer(
                    state,
                    MoneyAccount::Player(player),
                    MoneyAccount::Player(cred),
                    remaining_cash,
                );
            }
            let mut transfer_interest = 0i64;
            for (idx, ts) in state.tiles.iter_mut().enumerate() {
                if ts.owner == Some(player) {
                    ts.owner = Some(cred);
                    if ts.mortgaged {
                        if let Some(mv) = board.tiles[idx].mortgage_value() {
                            transfer_interest += mortgage_interest(mv);
                        }
                    }
                }
            }
            for cid in jail_cards {
                state.players[cred as usize].jail_cards.push(cid);
                if state.decks.held_fortune_jail == Some(player) && cid < 16 {
                    state.decks.held_fortune_jail = Some(cred);
                }
                if state.decks.held_treasury_jail == Some(player) && cid >= 16 {
                    state.decks.held_treasury_jail = Some(cred);
                }
            }

            if check_last_player_standing(state, events) {
                return;
            }

            // Advance turn if the bankrupt player was the current player
            if state.turn.current == player {
                advance_to_next_player(state, events);
            } else {
                state.turn.phase = debt.return_phase;
            }

            // Charge creditor the 10% mortgaged-property transfer fee
            if transfer_interest > 0 {
                let next_phase = state.turn.phase;
                charge_player(
                    state,
                    cred,
                    Creditor::Bank,
                    transfer_interest,
                    Vec::new(),
                    next_phase,
                    events,
                );
            }
        }
        Creditor::Bank | Creditor::FreeParkingPot => {
            if remaining_cash > 0 {
                transfer(
                    state,
                    MoneyAccount::Player(player),
                    debt.creditor.into(),
                    remaining_cash,
                );
            }
            let mut auction_tiles = Vec::new();
            for (idx, ts) in state.tiles.iter_mut().enumerate() {
                if ts.owner == Some(player) {
                    ts.owner = None;
                    ts.mortgaged = false;
                    auction_tiles.push(idx as TileIndex);
                }
            }
            for cid in jail_cards {
                if cid < 16 {
                    state.decks.held_fortune_jail = None;
                    state.decks.fortune.push(cid);
                } else {
                    state.decks.held_treasury_jail = None;
                    state.decks.treasury.push(cid);
                }
            }

            if check_last_player_standing(state, events) {
                return;
            }

            if state.turn.current == player {
                advance_to_next_player(state, events);
            } else {
                state.turn.phase = debt.return_phase;
            }

            if state.config.auctions_enabled && !auction_tiles.is_empty() {
                let first = auction_tiles.remove(0);
                let ret_phase = state.turn.phase;
                start_auction(state, first, auction_tiles, ret_phase, events);
            }
        }
    }
}

fn check_last_player_standing(state: &mut GameState, events: &mut Vec<GameEvent>) -> bool {
    let alive: Vec<PlayerId> = state
        .players
        .iter()
        .filter(|p| !p.bankrupt)
        .map(|p| p.id)
        .collect();
    if alive.len() <= 1 {
        let winner = alive.first().copied().unwrap_or(0);
        state.winner = Some(winner);
        state.turn.phase = Phase::GameOver;
        state.pending = None;
        events.push(GameEvent::GameOver {
            winner,
            reason: "LAST_STANDING".into(),
        });
        return true;
    }
    false
}

fn advance_to_next_player(state: &mut GameState, events: &mut Vec<GameEvent>) {
    if check_last_player_standing(state, events) {
        return;
    }
    let n = state.players.len();
    let cur = state.turn.current as usize;
    for offset in 1..=n {
        let idx = (cur + offset) % n;
        if !state.players[idx].bankrupt {
            state.turn.current = state.players[idx].id;
            state.turn.doubles_this_turn = 0;
            state.turn.extra_roll = false;
            state.turn.number += 1;

            if let Some(limit) = state.config.turn_limit {
                if state.turn.number > limit {
                    finish_by_net_worth(state, "TURN_LIMIT", events);
                    return;
                }
            }

            state.turn.phase = if state.players[idx].jail.in_jail {
                Phase::InJailPreRoll
            } else {
                Phase::PreRoll
            };
            return;
        }
    }
}

pub fn finish_by_net_worth(state: &mut GameState, reason: &str, events: &mut Vec<GameEvent>) {
    let winner = state
        .players
        .iter()
        .filter(|p| !p.bankrupt)
        .max_by(|a, b| {
            net_worth(state, a.id)
                .cmp(&net_worth(state, b.id))
                .then_with(|| a.cash.cmp(&b.cash))
                .then_with(|| b.id.cmp(&a.id))
        })
        .map(|p| p.id)
        .unwrap_or(0);

    state.winner = Some(winner);
    state.turn.phase = Phase::GameOver;
    state.pending = None;
    events.push(GameEvent::GameOver {
        winner,
        reason: reason.to_string(),
    });
}

fn handle_end_turn(state: &mut GameState, events: &mut Vec<GameEvent>) {
    if state.turn.extra_roll && !state.players[state.turn.current as usize].jail.in_jail {
        state.turn.extra_roll = false;
        state.turn.phase = Phase::PreRoll;
        return;
    }
    advance_to_next_player(state, events);
}

fn handle_timeout(state: &mut GameState, player: PlayerId, events: &mut Vec<GameEvent>) {
    match state.turn.phase {
        Phase::PreRoll | Phase::InJailPreRoll if state.turn.current == player => {
            handle_roll_dice(state, player, events);
        }
        Phase::BuyDecision if state.turn.current == player => {
            handle_decline(state, events);
        }
        Phase::Auction => {
            if let Some(Pending::Auction(a)) = &state.pending {
                if a.active_bidders.get(a.current_bidder_idx) == Some(&player) {
                    handle_pass_auction(state, player, events);
                }
            }
        }
        Phase::PostRoll if state.turn.current == player => {
            handle_end_turn(state, events);
        }
        Phase::Debt => {
            if let Some(Pending::Debt(d)) = &state.pending {
                if d.debtor == player {
                    handle_bankruptcy(state, player, events);
                }
            }
        }
        _ => {}
    }
}

fn handle_player_left(state: &mut GameState, player: PlayerId, _events: &mut Vec<GameEvent>) {
    if let Some(p) = state.players.iter_mut().find(|p| p.id == player) {
        p.connected = false;
    }
}
