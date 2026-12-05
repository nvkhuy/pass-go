#![forbid(unsafe_code)]

pub mod data;
pub mod money;
pub mod reducer;
pub mod rng;
pub mod types;

pub use data::{
    board_data, card_by_id, cards_data, BoardData, CardDef, CardEffect, CardsData, ColorGroupData,
    DeckKind, StreetDef, TileDef, TileKind,
};
pub use money::{
    calculate_rent, group_has_buildings, group_has_mortgage, mortgage_interest, net_worth,
    owns_complete_group, unmortgage_cost,
};
pub use reducer::{
    apply, create_game, finish_by_net_worth, legal_actions, redact_for, state_hash, validate,
};
pub use rng::Rng;
pub use types::*;
