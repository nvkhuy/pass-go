use crate::data::DeckKind;
use crate::rng::Rng;
use serde::{Deserialize, Serialize};
use thiserror::Error;
#[cfg(feature = "ts")]
use ts_rs::TS;

pub type GameId = String;
pub type PlayerId = u8;
pub type TileIndex = u8;
pub type CardId = u16;
pub type TradeId = u32;

/// House rules & game configuration.
#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "ts", derive(TS))]
#[cfg_attr(feature = "ts", ts(export))]
#[serde(rename_all = "camelCase")]
pub struct GameConfig {
    #[cfg_attr(feature = "ts", ts(type = "number"))]
    pub starting_cash: i64,
    pub free_parking_jackpot: bool,
    pub double_go_on_land: bool,
    pub auctions_enabled: bool,
    pub even_build: bool,
    pub no_rent_in_jail: bool,
    pub turn_timer_secs: u32,
    pub auction_timer_secs: u32,
    pub turn_limit: Option<u32>,
    pub game_limit_mins: Option<u32>,
}

impl Default for GameConfig {
    fn default() -> Self {
        Self {
            starting_cash: 1500,
            free_parking_jackpot: false,
            double_go_on_land: false,
            auctions_enabled: true,
            even_build: true,
            no_rent_in_jail: false,
            turn_timer_secs: 60,
            auction_timer_secs: 10,
            turn_limit: None,
            game_limit_mins: None,
        }
    }
}

#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "ts", derive(TS))]
#[cfg_attr(feature = "ts", ts(export))]
#[serde(rename_all = "camelCase")]
pub struct PlayerInit {
    pub name: String,
    pub character: String,
    pub is_bot: bool,
}

#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "ts", derive(TS))]
#[cfg_attr(feature = "ts", ts(export))]
#[serde(rename_all = "camelCase")]
pub struct JailState {
    pub in_jail: bool,
    pub turns_in_jail: u8,
}

#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "ts", derive(TS))]
#[cfg_attr(feature = "ts", ts(export))]
#[serde(rename_all = "camelCase")]
pub struct Player {
    pub id: PlayerId,
    pub name: String,
    pub character: String,
    pub is_bot: bool,
    #[cfg_attr(feature = "ts", ts(type = "number"))]
    pub cash: i64,
    pub position: TileIndex,
    pub jail: JailState,
    pub jail_cards: Vec<CardId>,
    pub bankrupt: bool,
    pub connected: bool,
}

#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "ts", derive(TS))]
#[cfg_attr(feature = "ts", ts(export))]
#[serde(rename_all = "camelCase")]
pub struct TileState {
    pub owner: Option<PlayerId>,
    /// 0..=4 houses, 5 = hotel
    pub buildings: u8,
    pub mortgaged: bool,
}

#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "ts", derive(TS))]
#[cfg_attr(feature = "ts", ts(export))]
#[serde(rename_all = "camelCase")]
pub struct Bank {
    pub houses: u8,
    pub hotels: u8,
    #[cfg_attr(feature = "ts", ts(type = "number"))]
    pub free_parking_pot: i64,
    /// Net cumulative cash flow into the bank (starts at -total_starting_cash)
    /// so `sum(players.cash) + free_parking_pot + net_flow == 0` always holds.
    #[cfg_attr(feature = "ts", ts(type = "number"))]
    pub net_flow: i64,
}

#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
pub struct Decks {
    pub fortune: Vec<CardId>,
    pub treasury: Vec<CardId>,
    pub held_fortune_jail: Option<PlayerId>,
    pub held_treasury_jail: Option<PlayerId>,
}

#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "ts", derive(TS))]
#[cfg_attr(feature = "ts", ts(export))]
#[serde(rename_all = "camelCase")]
pub struct PublicDecks {
    pub fortune_remaining: u8,
    pub treasury_remaining: u8,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "ts", derive(TS))]
#[cfg_attr(feature = "ts", ts(export))]
#[serde(rename_all = "SCREAMING_SNAKE_CASE")]
pub enum Phase {
    PreRoll,
    InJailPreRoll,
    Rolling,
    ResolvingTile,
    BuyDecision,
    Auction,
    Debt,
    PostRoll,
    GameOver,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "ts", derive(TS))]
#[cfg_attr(feature = "ts", ts(export))]
#[serde(rename_all = "camelCase")]
pub struct DiceRoll {
    pub d1: u8,
    pub d2: u8,
}

impl DiceRoll {
    pub fn total(&self) -> u8 {
        self.d1 + self.d2
    }

    pub fn is_double(&self) -> bool {
        self.d1 == self.d2
    }
}

#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "ts", derive(TS))]
#[cfg_attr(feature = "ts", ts(export))]
#[serde(rename_all = "camelCase")]
pub struct Turn {
    pub current: PlayerId,
    pub phase: Phase,
    pub doubles_this_turn: u8,
    pub last_roll: Option<DiceRoll>,
    pub number: u32,
    pub extra_roll: bool,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "ts", derive(TS))]
#[cfg_attr(feature = "ts", ts(export))]
#[serde(tag = "type", rename_all = "SCREAMING_SNAKE_CASE")]
pub enum Creditor {
    Bank,
    FreeParkingPot,
    Player { player_id: PlayerId },
}

#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "ts", derive(TS))]
#[cfg_attr(feature = "ts", ts(export))]
#[serde(rename_all = "camelCase")]
pub struct AuctionState {
    pub tile: TileIndex,
    #[cfg_attr(feature = "ts", ts(type = "number"))]
    pub highest_bid: i64,
    pub highest_bidder: Option<PlayerId>,
    pub active_bidders: Vec<PlayerId>,
    pub current_bidder_idx: usize,
    /// Remaining properties to auction (e.g., bank bankruptcy liquidation).
    pub remaining_tiles: Vec<TileIndex>,
    pub return_phase: Phase,
}

#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "ts", derive(TS))]
#[cfg_attr(feature = "ts", ts(export))]
#[serde(rename_all = "camelCase")]
pub struct DebtState {
    pub debtor: PlayerId,
    pub creditor: Creditor,
    #[cfg_attr(feature = "ts", ts(type = "number"))]
    pub amount: i64,
    /// Optional additional obligations queued (e.g., PayEachPlayer card).
    pub queued: Vec<(Creditor, i64)>,
    pub return_phase: Phase,
    /// If debt came from 3rd failed jail roll, move player after debt clears.
    pub pending_jail_move: Option<DiceRoll>,
}

#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "ts", derive(TS))]
#[cfg_attr(feature = "ts", ts(export))]
#[serde(rename_all = "camelCase")]
pub struct HouseShortageAuctionState {
    pub is_hotel: bool,
    pub available_count: u8,
    #[cfg_attr(feature = "ts", ts(type = "number"))]
    pub highest_bid: i64,
    pub highest_bidder: Option<PlayerId>,
    pub active_bidders: Vec<PlayerId>,
    pub current_bidder_idx: usize,
    pub return_phase: Phase,
}

#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "ts", derive(TS))]
#[cfg_attr(feature = "ts", ts(export))]
#[serde(tag = "kind", rename_all = "SCREAMING_SNAKE_CASE")]
pub enum Pending {
    BuyOrAuction {
        tile: TileIndex,
        #[cfg_attr(feature = "ts", ts(type = "number"))]
        price: i64,
    },
    Auction(AuctionState),
    Debt(DebtState),
    HouseShortageAuction(HouseShortageAuctionState),
}

#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "ts", derive(TS))]
#[cfg_attr(feature = "ts", ts(export))]
#[serde(rename_all = "camelCase")]
pub struct TradeTerms {
    #[cfg_attr(feature = "ts", ts(type = "number"))]
    pub give_cash: i64,
    pub give_tiles: Vec<TileIndex>,
    pub give_jail_cards: Vec<CardId>,
    #[cfg_attr(feature = "ts", ts(type = "number"))]
    pub receive_cash: i64,
    pub receive_tiles: Vec<TileIndex>,
    pub receive_jail_cards: Vec<CardId>,
}

#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "ts", derive(TS))]
#[cfg_attr(feature = "ts", ts(export))]
#[serde(rename_all = "camelCase")]
pub struct TradeOffer {
    pub id: TradeId,
    pub from: PlayerId,
    pub to: PlayerId,
    pub terms: TradeTerms,
}

#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
pub struct GameState {
    pub id: GameId,
    pub version: u64,
    pub config: GameConfig,
    pub players: Vec<Player>,
    pub tiles: Vec<TileState>,
    pub bank: Bank,
    pub decks: Decks,
    pub turn: Turn,
    pub pending: Option<Pending>,
    pub trades: Vec<TradeOffer>,
    pub next_trade_id: TradeId,
    pub rng: Rng,
    pub winner: Option<PlayerId>,
}

/// Redacted public view sent to clients and bots (never includes deck order or RNG).
#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "ts", derive(TS))]
#[cfg_attr(feature = "ts", ts(export))]
#[serde(rename_all = "camelCase")]
pub struct PublicGameState {
    pub id: GameId,
    #[cfg_attr(feature = "ts", ts(type = "number"))]
    pub version: u64,
    pub config: GameConfig,
    pub players: Vec<Player>,
    pub tiles: Vec<TileState>,
    pub bank: Bank,
    pub decks: PublicDecks,
    pub turn: Turn,
    pub pending: Option<Pending>,
    pub trades: Vec<TradeOffer>,
    pub winner: Option<PlayerId>,
    pub viewer: Option<PlayerId>,
}

/// All actions accepted by `validate` and `apply`.
#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "ts", derive(TS))]
#[cfg_attr(feature = "ts", ts(export))]
#[serde(tag = "type", rename_all = "SCREAMING_SNAKE_CASE")]
pub enum Action {
    RollDice,
    Buy,
    Decline,
    Bid {
        #[cfg_attr(feature = "ts", ts(type = "number"))]
        amount: i64,
    },
    PassAuction,
    Build {
        tile: TileIndex,
    },
    SellBuilding {
        tile: TileIndex,
    },
    Mortgage {
        tile: TileIndex,
    },
    Unmortgage {
        tile: TileIndex,
    },
    PayJailFine,
    UseJailCard,
    ProposeTrade {
        to: PlayerId,
        terms: TradeTerms,
    },
    AcceptTrade {
        trade_id: TradeId,
    },
    RejectTrade {
        trade_id: TradeId,
    },
    CancelTrade {
        trade_id: TradeId,
    },
    CounterTrade {
        trade_id: TradeId,
        terms: TradeTerms,
    },
    EndTurn,
    DeclareBankruptcy,
    Timeout,
    PlayerLeft,
}

/// Legal action templates returned by `legal_actions` to drive UI controls and bots.
#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "ts", derive(TS))]
#[cfg_attr(feature = "ts", ts(export))]
#[serde(tag = "type", rename_all = "SCREAMING_SNAKE_CASE")]
pub enum ActionTemplate {
    RollDice,
    Buy {
        tile: TileIndex,
        #[cfg_attr(feature = "ts", ts(type = "number"))]
        price: i64,
    },
    Decline {
        tile: TileIndex,
    },
    Bid {
        #[cfg_attr(feature = "ts", ts(type = "number"))]
        min_amount: i64,
        #[cfg_attr(feature = "ts", ts(type = "number"))]
        max_amount: i64,
    },
    PassAuction,
    Build {
        tile: TileIndex,
        #[cfg_attr(feature = "ts", ts(type = "number"))]
        cost: i64,
    },
    SellBuilding {
        tile: TileIndex,
        #[cfg_attr(feature = "ts", ts(type = "number"))]
        refund: i64,
    },
    Mortgage {
        tile: TileIndex,
        #[cfg_attr(feature = "ts", ts(type = "number"))]
        value: i64,
    },
    Unmortgage {
        tile: TileIndex,
        #[cfg_attr(feature = "ts", ts(type = "number"))]
        cost: i64,
    },
    PayJailFine {
        #[cfg_attr(feature = "ts", ts(type = "number"))]
        fine: i64,
    },
    UseJailCard,
    ProposeTrade,
    AcceptTrade {
        trade_id: TradeId,
    },
    RejectTrade {
        trade_id: TradeId,
    },
    CancelTrade {
        trade_id: TradeId,
    },
    CounterTrade {
        trade_id: TradeId,
    },
    EndTurn,
    DeclareBankruptcy,
}

/// Ordered animation & log events emitted by `apply`.
#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "ts", derive(TS))]
#[cfg_attr(feature = "ts", ts(export))]
#[serde(tag = "type", rename_all = "SCREAMING_SNAKE_CASE")]
pub enum GameEvent {
    DiceRolled {
        player: PlayerId,
        d1: u8,
        d2: u8,
        is_double: bool,
    },
    TokenMoved {
        player: PlayerId,
        from: TileIndex,
        to: TileIndex,
        path: Vec<TileIndex>,
    },
    PassedGo {
        player: PlayerId,
        #[cfg_attr(feature = "ts", ts(type = "number"))]
        amount: i64,
    },
    RentPaid {
        from: PlayerId,
        to: PlayerId,
        tile: TileIndex,
        #[cfg_attr(feature = "ts", ts(type = "number"))]
        amount: i64,
    },
    TaxPaid {
        player: PlayerId,
        tile: TileIndex,
        #[cfg_attr(feature = "ts", ts(type = "number"))]
        amount: i64,
        to_pot: bool,
    },
    PotCollected {
        player: PlayerId,
        #[cfg_attr(feature = "ts", ts(type = "number"))]
        amount: i64,
    },
    CardDrawn {
        player: PlayerId,
        deck: DeckKind,
        card_id: CardId,
        title: String,
        text: String,
    },
    SentToJail {
        player: PlayerId,
        reason: String,
    },
    LeftJail {
        player: PlayerId,
        method: String,
    },
    PropertyBought {
        player: PlayerId,
        tile: TileIndex,
        #[cfg_attr(feature = "ts", ts(type = "number"))]
        price: i64,
    },
    AuctionStarted {
        tile: TileIndex,
    },
    BidPlaced {
        player: PlayerId,
        #[cfg_attr(feature = "ts", ts(type = "number"))]
        amount: i64,
    },
    AuctionWon {
        winner: Option<PlayerId>,
        tile: TileIndex,
        #[cfg_attr(feature = "ts", ts(type = "number"))]
        amount: i64,
    },
    BuildingBuilt {
        player: PlayerId,
        tile: TileIndex,
        level: u8,
        #[cfg_attr(feature = "ts", ts(type = "number"))]
        cost: i64,
    },
    BuildingSold {
        player: PlayerId,
        tile: TileIndex,
        level: u8,
        #[cfg_attr(feature = "ts", ts(type = "number"))]
        refund: i64,
    },
    Mortgaged {
        player: PlayerId,
        tile: TileIndex,
        #[cfg_attr(feature = "ts", ts(type = "number"))]
        value: i64,
    },
    Unmortgaged {
        player: PlayerId,
        tile: TileIndex,
        #[cfg_attr(feature = "ts", ts(type = "number"))]
        cost: i64,
    },
    TradeProposed {
        trade_id: TradeId,
        from: PlayerId,
        to: PlayerId,
    },
    TradeCompleted {
        trade_id: TradeId,
        from: PlayerId,
        to: PlayerId,
    },
    TradeRejected {
        trade_id: TradeId,
    },
    TradeCancelled {
        trade_id: TradeId,
    },
    DebtStarted {
        debtor: PlayerId,
        creditor: Creditor,
        #[cfg_attr(feature = "ts", ts(type = "number"))]
        amount: i64,
    },
    DebtCleared {
        debtor: PlayerId,
    },
    PlayerBankrupt {
        player: PlayerId,
        creditor: Creditor,
    },
    GameOver {
        winner: PlayerId,
        reason: String,
    },
}

/// Stable machine-readable rule error codes.
#[derive(Clone, Debug, PartialEq, Eq, Error, Serialize, Deserialize)]
#[cfg_attr(feature = "ts", derive(TS))]
#[cfg_attr(feature = "ts", ts(export))]
#[serde(rename_all = "SCREAMING_SNAKE_CASE")]
pub enum RuleError {
    #[error("Game is already over")]
    GameOver,
    #[error("Player does not exist")]
    UnknownPlayer,
    #[error("Player is bankrupt")]
    PlayerBankrupt,
    #[error("It is not your turn")]
    NotYourTurn,
    #[error("Action is not allowed in the current phase")]
    InvalidPhase,
    #[error("Insufficient funds")]
    InsufficientFunds,
    #[error("Tile index is invalid")]
    InvalidTile,
    #[error("Tile is not owned by you")]
    NotOwner,
    #[error("Tile is not a buildable street")]
    NotStreet,
    #[error("You must own the complete colour group to build")]
    IncompleteGroup,
    #[error("Cannot build while any street in the group is mortgaged")]
    GroupHasMortgage,
    #[error("Buildings must be built or sold evenly across the group")]
    UnevenBuild,
    #[error("Street already has a hotel")]
    MaxBuildingsReached,
    #[error("Street has no buildings to sell")]
    NoBuildingsToSell,
    #[error("Bank has no houses or hotels available")]
    BankBuildingShortage,
    #[error("Property is already mortgaged")]
    AlreadyMortgaged,
    #[error("Property is not mortgaged")]
    NotMortgaged,
    #[error("Sell all buildings in the colour group before mortgaging")]
    GroupHasBuildings,
    #[error("You do not hold a Get Out of Jail Free card")]
    NoJailCard,
    #[error("Not your turn to bid in this auction")]
    NotAuctionBidder,
    #[error("Bid is too low")]
    BidTooLow,
    #[error("Trading is not allowed right now")]
    TradeNotAllowed,
    #[error("Invalid trade offer")]
    InvalidTrade,
    #[error("An open trade already exists between these players")]
    DuplicateTrade,
    #[error("Trade not found")]
    TradeNotFound,
    #[error("You are not authorized for this trade action")]
    NotTradeParticipant,
    #[error("You must clear your debt before ending your turn")]
    DebtUnresolved,
    #[error("Not currently in debt")]
    NotInDebt,
}

impl RuleError {
    pub fn code(&self) -> &'static str {
        match self {
            RuleError::GameOver => "GAME_OVER",
            RuleError::UnknownPlayer => "UNKNOWN_PLAYER",
            RuleError::PlayerBankrupt => "PLAYER_BANKRUPT",
            RuleError::NotYourTurn => "NOT_YOUR_TURN",
            RuleError::InvalidPhase => "INVALID_PHASE",
            RuleError::InsufficientFunds => "INSUFFICIENT_FUNDS",
            RuleError::InvalidTile => "INVALID_TILE",
            RuleError::NotOwner => "NOT_OWNER",
            RuleError::NotStreet => "NOT_STREET",
            RuleError::IncompleteGroup => "INCOMPLETE_GROUP",
            RuleError::GroupHasMortgage => "GROUP_HAS_MORTGAGE",
            RuleError::UnevenBuild => "UNEVEN_BUILD",
            RuleError::MaxBuildingsReached => "MAX_BUILDINGS_REACHED",
            RuleError::NoBuildingsToSell => "NO_BUILDINGS_TO_SELL",
            RuleError::BankBuildingShortage => "BANK_BUILDING_SHORTAGE",
            RuleError::AlreadyMortgaged => "ALREADY_MORTGAGED",
            RuleError::NotMortgaged => "NOT_MORTGAGED",
            RuleError::GroupHasBuildings => "GROUP_HAS_BUILDINGS",
            RuleError::NoJailCard => "NO_JAIL_CARD",
            RuleError::NotAuctionBidder => "NOT_AUCTION_BIDDER",
            RuleError::BidTooLow => "BID_TOO_LOW",
            RuleError::TradeNotAllowed => "TRADE_NOT_ALLOWED",
            RuleError::InvalidTrade => "INVALID_TRADE",
            RuleError::DuplicateTrade => "DUPLICATE_TRADE",
            RuleError::TradeNotFound => "TRADE_NOT_FOUND",
            RuleError::NotTradeParticipant => "NOT_TRADE_PARTICIPANT",
            RuleError::DebtUnresolved => "DEBT_UNRESOLVED",
            RuleError::NotInDebt => "NOT_IN_DEBT",
        }
    }
}
