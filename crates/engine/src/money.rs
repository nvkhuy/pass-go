use crate::data::{board_data, TileKind};
use crate::types::{Creditor, GameState, PlayerId, TileIndex};

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum MoneyAccount {
    Player(PlayerId),
    Bank,
    FreeParkingPot,
}

impl From<Creditor> for MoneyAccount {
    fn from(c: Creditor) -> Self {
        match c {
            Creditor::Bank => MoneyAccount::Bank,
            Creditor::FreeParkingPot => MoneyAccount::FreeParkingPot,
            Creditor::Player { player_id } => MoneyAccount::Player(player_id),
        }
    }
}

/// Single authoritative money transfer function ensuring strict conservation:
/// `sum(players.cash) + bank.free_parking_pot + bank.net_flow == 0`.
pub fn transfer(state: &mut GameState, from: MoneyAccount, to: MoneyAccount, amount: i64) {
    if amount <= 0 || from == to {
        return;
    }
    match from {
        MoneyAccount::Player(id) => {
            if let Some(p) = state.players.iter_mut().find(|p| p.id == id) {
                p.cash -= amount;
            }
        }
        MoneyAccount::Bank => {
            state.bank.net_flow -= amount;
        }
        MoneyAccount::FreeParkingPot => {
            state.bank.free_parking_pot -= amount;
        }
    }
    match to {
        MoneyAccount::Player(id) => {
            if let Some(p) = state.players.iter_mut().find(|p| p.id == id) {
                p.cash += amount;
            }
        }
        MoneyAccount::Bank => {
            state.bank.net_flow += amount;
        }
        MoneyAccount::FreeParkingPot => {
            state.bank.free_parking_pot += amount;
        }
    }
}

/// 10% mortgage interest rounded up to nearest whole dollar.
pub fn mortgage_interest(mortgage_value: i64) -> i64 {
    (mortgage_value + 9) / 10
}

/// Full unmortgage cost (mortgage principal + 10% interest).
pub fn unmortgage_cost(tile: TileIndex) -> Option<i64> {
    let mv = board_data().tiles.get(tile as usize)?.mortgage_value()?;
    Some(mv + mortgage_interest(mv))
}

/// Returns true if `owner` owns every street in `group_id`.
pub fn owns_complete_group(state: &GameState, owner: PlayerId, group_id: u8) -> bool {
    let board = board_data();
    let Some(group) = board.groups.iter().find(|g| g.id == group_id) else {
        return false;
    };
    group
        .tiles
        .iter()
        .all(|&idx| state.tiles[idx as usize].owner == Some(owner))
}

/// Returns true if any street in `group_id` is currently mortgaged.
pub fn group_has_mortgage(state: &GameState, group_id: u8) -> bool {
    let board = board_data();
    let Some(group) = board.groups.iter().find(|g| g.id == group_id) else {
        return false;
    };
    group
        .tiles
        .iter()
        .any(|&idx| state.tiles[idx as usize].mortgaged)
}

/// Returns true if any street in `group_id` currently has buildings.
pub fn group_has_buildings(state: &GameState, group_id: u8) -> bool {
    let board = board_data();
    let Some(group) = board.groups.iter().find(|g| g.id == group_id) else {
        return false;
    };
    group
        .tiles
        .iter()
        .any(|&idx| state.tiles[idx as usize].buildings > 0)
}

/// Calculate rent owed when landing on `tile`, given optional card overrides and the dice total.
pub fn calculate_rent(
    state: &GameState,
    tile: TileIndex,
    dice_total: u8,
    station_multiplier: u8,
    utility_override_multiplier: Option<u8>,
) -> Option<(PlayerId, i64)> {
    let tile_state = state.tiles.get(tile as usize)?;
    let owner = tile_state.owner?;
    if tile_state.mortgaged {
        return None;
    }
    let owner_player = state.players.iter().find(|p| p.id == owner)?;
    if owner_player.bankrupt {
        return None;
    }
    if state.config.no_rent_in_jail && owner_player.jail.in_jail {
        return None;
    }

    let board = board_data();
    let tile_def = board.tiles.get(tile as usize)?;

    let amount = match &tile_def.kind {
        TileKind::Street(street) => {
            if tile_state.buildings == 0 {
                let base = street.rents[0];
                if owns_complete_group(state, owner, street.group)
                    && !group_has_mortgage(state, street.group)
                {
                    base * 2
                } else {
                    base
                }
            } else {
                let level = (tile_state.buildings as usize).min(5);
                street.rents[level]
            }
        }
        TileKind::Station { .. } => {
            let owned_stations = board
                .tiles
                .iter()
                .filter(|t| matches!(t.kind, TileKind::Station { .. }))
                .filter(|t| state.tiles[t.index as usize].owner == Some(owner))
                .count();
            let base = board.station_rents[owned_stations.saturating_sub(1).min(3)];
            base * (station_multiplier.max(1) as i64)
        }
        TileKind::Utility { .. } => {
            let mult = if let Some(override_m) = utility_override_multiplier {
                override_m as i64
            } else {
                let owned_utils = board
                    .tiles
                    .iter()
                    .filter(|t| matches!(t.kind, TileKind::Utility { .. }))
                    .filter(|t| state.tiles[t.index as usize].owner == Some(owner))
                    .count();
                board.utility_multipliers[owned_utils.saturating_sub(1).min(1)]
            };
            (dice_total as i64) * mult
        }
        _ => return None,
    };

    Some((owner, amount))
}

/// Net worth: cash + property prices (mortgaged at half) + building cost.
pub fn net_worth(state: &GameState, player: PlayerId) -> i64 {
    let Some(p) = state.players.iter().find(|p| p.id == player) else {
        return 0;
    };
    if p.bankrupt {
        return 0;
    }
    let board = board_data();
    let mut total = p.cash;
    for (idx, ts) in state.tiles.iter().enumerate() {
        if ts.owner == Some(player) {
            let def = &board.tiles[idx];
            if ts.mortgaged {
                if let Some(mv) = def.mortgage_value() {
                    total += mv;
                }
            } else if let Some(price) = def.price() {
                total += price;
            }
            if ts.buildings > 0 {
                if let Some(street) = def.street() {
                    total += (ts.buildings as i64) * street.house_cost;
                }
            }
        }
    }
    total
}
