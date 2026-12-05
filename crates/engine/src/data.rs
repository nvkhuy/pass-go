use serde::{Deserialize, Serialize};
use std::sync::OnceLock;
#[cfg(feature = "ts")]
use ts_rs::TS;

const BOARD_RON: &str = include_str!("../data/board.ron");
const CARDS_RON: &str = include_str!("../data/cards.ron");

static BOARD_CACHE: OnceLock<BoardData> = OnceLock::new();
static CARDS_CACHE: OnceLock<CardsData> = OnceLock::new();

#[derive(Clone, Copy, Debug, PartialEq, Eq, Hash, Serialize, Deserialize)]
#[cfg_attr(feature = "ts", derive(TS))]
#[cfg_attr(feature = "ts", ts(export))]
#[serde(rename_all = "SCREAMING_SNAKE_CASE")]
pub enum DeckKind {
    Fortune,
    Treasury,
}

#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "ts", derive(TS))]
#[cfg_attr(feature = "ts", ts(export))]
#[serde(rename_all = "camelCase")]
pub struct ColorGroupData {
    pub id: u8,
    pub name: String,
    pub hex: String,
    pub badge: String,
    pub tiles: Vec<u8>,
}

#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "ts", derive(TS))]
#[cfg_attr(feature = "ts", ts(export))]
#[serde(rename_all = "camelCase")]
pub struct StreetDef {
    pub group: u8,
    #[cfg_attr(feature = "ts", ts(type = "number"))]
    pub price: i64,
    #[cfg_attr(feature = "ts", ts(type = "number"))]
    pub mortgage: i64,
    #[cfg_attr(feature = "ts", ts(type = "number"))]
    pub house_cost: i64,
    #[cfg_attr(feature = "ts", ts(type = "number[]"))]
    pub rents: [i64; 6],
}

#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "ts", derive(TS))]
#[cfg_attr(feature = "ts", ts(export))]
#[serde(tag = "kind", rename_all = "SCREAMING_SNAKE_CASE")]
pub enum TileKind {
    Go,
    Street(StreetDef),
    Station {
        #[cfg_attr(feature = "ts", ts(type = "number"))]
        price: i64,
        #[cfg_attr(feature = "ts", ts(type = "number"))]
        mortgage: i64,
    },
    Utility {
        #[cfg_attr(feature = "ts", ts(type = "number"))]
        price: i64,
        #[cfg_attr(feature = "ts", ts(type = "number"))]
        mortgage: i64,
    },
    Tax {
        #[cfg_attr(feature = "ts", ts(type = "number"))]
        amount: i64,
    },
    Card {
        deck: DeckKind,
    },
    Jail,
    FreeParking,
    GoToJail,
}

#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "ts", derive(TS))]
#[cfg_attr(feature = "ts", ts(export))]
#[serde(rename_all = "camelCase")]
pub struct TileDef {
    pub index: u8,
    pub name: String,
    pub kind: TileKind,
}

impl TileDef {
    pub fn price(&self) -> Option<i64> {
        match &self.kind {
            TileKind::Street(s) => Some(s.price),
            TileKind::Station { price, .. } => Some(*price),
            TileKind::Utility { price, .. } => Some(*price),
            _ => None,
        }
    }

    pub fn mortgage_value(&self) -> Option<i64> {
        match &self.kind {
            TileKind::Street(s) => Some(s.mortgage),
            TileKind::Station { mortgage, .. } => Some(*mortgage),
            TileKind::Utility { mortgage, .. } => Some(*mortgage),
            _ => None,
        }
    }

    pub fn is_buyable(&self) -> bool {
        self.price().is_some()
    }

    pub fn street(&self) -> Option<&StreetDef> {
        match &self.kind {
            TileKind::Street(s) => Some(s),
            _ => None,
        }
    }
}

#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "ts", derive(TS))]
#[cfg_attr(feature = "ts", ts(export))]
#[serde(rename_all = "camelCase")]
pub struct BoardData {
    #[cfg_attr(feature = "ts", ts(type = "number"))]
    pub go_salary: i64,
    pub jail_tile: u8,
    #[cfg_attr(feature = "ts", ts(type = "number"))]
    pub jail_fine: i64,
    pub max_jail_turns: u8,
    pub bank_houses: u8,
    pub bank_hotels: u8,
    #[cfg_attr(feature = "ts", ts(type = "number[]"))]
    pub station_rents: [i64; 4],
    #[cfg_attr(feature = "ts", ts(type = "number[]"))]
    pub utility_multipliers: [i64; 2],
    pub groups: Vec<ColorGroupData>,
    pub tiles: Vec<TileDef>,
}

#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "ts", derive(TS))]
#[cfg_attr(feature = "ts", ts(export))]
#[serde(tag = "type", rename_all = "SCREAMING_SNAKE_CASE")]
pub enum CardEffect {
    MoveTo {
        tile: u8,
        collect_go: bool,
    },
    MoveRelative {
        delta: i8,
    },
    Collect {
        #[cfg_attr(feature = "ts", ts(type = "number"))]
        amount: i64,
    },
    Pay {
        #[cfg_attr(feature = "ts", ts(type = "number"))]
        amount: i64,
    },
    PayEachPlayer {
        #[cfg_attr(feature = "ts", ts(type = "number"))]
        amount: i64,
    },
    CollectFromEachPlayer {
        #[cfg_attr(feature = "ts", ts(type = "number"))]
        amount: i64,
    },
    Repairs {
        #[cfg_attr(feature = "ts", ts(type = "number"))]
        per_house: i64,
        #[cfg_attr(feature = "ts", ts(type = "number"))]
        per_hotel: i64,
    },
    GoToJail,
    GetOutOfJailFree,
    NearestStation {
        rent_multiplier: u8,
    },
    NearestUtility {
        dice_multiplier: u8,
    },
}

#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "ts", derive(TS))]
#[cfg_attr(feature = "ts", ts(export))]
#[serde(rename_all = "camelCase")]
pub struct CardDef {
    pub id: u16,
    pub deck: DeckKind,
    pub title: String,
    pub text: String,
    pub effect: CardEffect,
}

#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "ts", derive(TS))]
#[cfg_attr(feature = "ts", ts(export))]
#[serde(rename_all = "camelCase")]
pub struct CardsData {
    pub fortune: Vec<CardDef>,
    pub treasury: Vec<CardDef>,
}

// --- Private RON loader structs (externally tagged, snake_case) ---

mod raw {
    use serde::Deserialize;

    #[derive(Deserialize)]
    pub enum DeckKind {
        Fortune,
        Treasury,
    }

    impl From<DeckKind> for super::DeckKind {
        fn from(d: DeckKind) -> Self {
            match d {
                DeckKind::Fortune => super::DeckKind::Fortune,
                DeckKind::Treasury => super::DeckKind::Treasury,
            }
        }
    }

    #[derive(Deserialize)]
    pub struct ColorGroupData {
        pub id: u8,
        pub name: String,
        pub hex: String,
        pub badge: String,
        pub tiles: Vec<u8>,
    }

    #[derive(Deserialize)]
    pub struct StreetDef {
        pub group: u8,
        pub price: i64,
        pub mortgage: i64,
        pub house_cost: i64,
        pub rents: Vec<i64>,
    }

    #[derive(Deserialize)]
    pub enum TileKind {
        Go,
        Street(StreetDef),
        Station { price: i64, mortgage: i64 },
        Utility { price: i64, mortgage: i64 },
        Tax { amount: i64 },
        Card(DeckKind),
        Jail,
        FreeParking,
        GoToJail,
    }

    #[derive(Deserialize)]
    pub struct TileDef {
        pub index: u8,
        pub name: String,
        pub kind: TileKind,
    }

    #[derive(Deserialize)]
    pub struct BoardData {
        pub go_salary: i64,
        pub jail_tile: u8,
        pub jail_fine: i64,
        pub max_jail_turns: u8,
        pub bank_houses: u8,
        pub bank_hotels: u8,
        pub station_rents: Vec<i64>,
        pub utility_multipliers: Vec<i64>,
        pub groups: Vec<ColorGroupData>,
        pub tiles: Vec<TileDef>,
    }

    #[derive(Deserialize)]
    pub enum CardEffect {
        MoveTo { tile: u8, collect_go: bool },
        MoveRelative { delta: i8 },
        Collect { amount: i64 },
        Pay { amount: i64 },
        PayEachPlayer { amount: i64 },
        CollectFromEachPlayer { amount: i64 },
        Repairs { per_house: i64, per_hotel: i64 },
        GoToJail,
        GetOutOfJailFree,
        NearestStation { rent_multiplier: u8 },
        NearestUtility { dice_multiplier: u8 },
    }

    #[derive(Deserialize)]
    pub struct CardDef {
        pub id: u16,
        pub deck: DeckKind,
        pub title: String,
        pub text: String,
        pub effect: CardEffect,
    }

    #[derive(Deserialize)]
    pub struct CardsData {
        pub fortune: Vec<CardDef>,
        pub treasury: Vec<CardDef>,
    }

    impl From<BoardData> for super::BoardData {
        fn from(r: BoardData) -> Self {
            super::BoardData {
                go_salary: r.go_salary,
                jail_tile: r.jail_tile,
                jail_fine: r.jail_fine,
                max_jail_turns: r.max_jail_turns,
                bank_houses: r.bank_houses,
                bank_hotels: r.bank_hotels,
                station_rents: r.station_rents.try_into().expect("4 station rents"),
                utility_multipliers: r
                    .utility_multipliers
                    .try_into()
                    .expect("2 utility multipliers"),
                groups: r
                    .groups
                    .into_iter()
                    .map(|g| super::ColorGroupData {
                        id: g.id,
                        name: g.name,
                        hex: g.hex,
                        badge: g.badge,
                        tiles: g.tiles,
                    })
                    .collect(),
                tiles: r
                    .tiles
                    .into_iter()
                    .map(|t| super::TileDef {
                        index: t.index,
                        name: t.name,
                        kind: match t.kind {
                            TileKind::Go => super::TileKind::Go,
                            TileKind::Street(s) => super::TileKind::Street(super::StreetDef {
                                group: s.group,
                                price: s.price,
                                mortgage: s.mortgage,
                                house_cost: s.house_cost,
                                rents: s.rents.try_into().expect("6 street rents"),
                            }),
                            TileKind::Station { price, mortgage } => {
                                super::TileKind::Station { price, mortgage }
                            }
                            TileKind::Utility { price, mortgage } => {
                                super::TileKind::Utility { price, mortgage }
                            }
                            TileKind::Tax { amount } => super::TileKind::Tax { amount },
                            TileKind::Card(d) => super::TileKind::Card { deck: d.into() },
                            TileKind::Jail => super::TileKind::Jail,
                            TileKind::FreeParking => super::TileKind::FreeParking,
                            TileKind::GoToJail => super::TileKind::GoToJail,
                        },
                    })
                    .collect(),
            }
        }
    }

    impl From<CardDef> for super::CardDef {
        fn from(c: CardDef) -> Self {
            super::CardDef {
                id: c.id,
                deck: c.deck.into(),
                title: c.title,
                text: c.text,
                effect: match c.effect {
                    CardEffect::MoveTo { tile, collect_go } => {
                        super::CardEffect::MoveTo { tile, collect_go }
                    }
                    CardEffect::MoveRelative { delta } => super::CardEffect::MoveRelative { delta },
                    CardEffect::Collect { amount } => super::CardEffect::Collect { amount },
                    CardEffect::Pay { amount } => super::CardEffect::Pay { amount },
                    CardEffect::PayEachPlayer { amount } => {
                        super::CardEffect::PayEachPlayer { amount }
                    }
                    CardEffect::CollectFromEachPlayer { amount } => {
                        super::CardEffect::CollectFromEachPlayer { amount }
                    }
                    CardEffect::Repairs {
                        per_house,
                        per_hotel,
                    } => super::CardEffect::Repairs {
                        per_house,
                        per_hotel,
                    },
                    CardEffect::GoToJail => super::CardEffect::GoToJail,
                    CardEffect::GetOutOfJailFree => super::CardEffect::GetOutOfJailFree,
                    CardEffect::NearestStation { rent_multiplier } => {
                        super::CardEffect::NearestStation { rent_multiplier }
                    }
                    CardEffect::NearestUtility { dice_multiplier } => {
                        super::CardEffect::NearestUtility { dice_multiplier }
                    }
                },
            }
        }
    }

    impl From<CardsData> for super::CardsData {
        fn from(r: CardsData) -> Self {
            super::CardsData {
                fortune: r.fortune.into_iter().map(Into::into).collect(),
                treasury: r.treasury.into_iter().map(Into::into).collect(),
            }
        }
    }
}

pub fn board_data() -> &'static BoardData {
    BOARD_CACHE.get_or_init(|| {
        let raw: raw::BoardData = ron::from_str(BOARD_RON).expect("valid embedded board.ron");
        raw.into()
    })
}

pub fn cards_data() -> &'static CardsData {
    CARDS_CACHE.get_or_init(|| {
        let raw: raw::CardsData = ron::from_str(CARDS_RON).expect("valid embedded cards.ron");
        raw.into()
    })
}

pub fn card_by_id(id: u16) -> Option<&'static CardDef> {
    let cards = cards_data();
    cards
        .fortune
        .iter()
        .chain(cards.treasury.iter())
        .find(|c| c.id == id)
}
