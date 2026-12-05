#![forbid(unsafe_code)]

use pass_go_bots::{decide_action, decide_trade_reply, BotDifficulty};
use pass_go_engine::{
    apply, board_data, cards_data, create_game, legal_actions, net_worth, redact_for, state_hash,
    validate, Action, ActionTemplate, GameConfig, GameEvent, GameState, PlayerId, PlayerInit,
    PublicGameState, TradeOffer,
};
use serde::Serialize;
use wasm_bindgen::prelude::*;

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct StepOutput {
    state: PublicGameState,
    events: Vec<GameEvent>,
}

fn to_js<T: Serialize>(value: &T) -> Result<JsValue, JsValue> {
    let serializer = serde_wasm_bindgen::Serializer::json_compatible();
    value
        .serialize(&serializer)
        .map_err(|e| JsValue::from_str(&e.to_string()))
}

fn from_js<T: serde::de::DeserializeOwned>(val: JsValue) -> Result<T, JsValue> {
    serde_wasm_bindgen::from_value(val).map_err(|e| JsValue::from_str(&e.to_string()))
}

#[wasm_bindgen]
pub fn wasm_board_data() -> Result<JsValue, JsValue> {
    to_js(board_data())
}

#[wasm_bindgen]
pub fn wasm_cards_data() -> Result<JsValue, JsValue> {
    to_js(cards_data())
}

/// Stateful WASM wrapper that keeps the authoritative `GameState` (including 64-bit RNG
/// and hidden deck order) inside WASM memory and exposes redacted views + events to JS.
#[wasm_bindgen]
pub struct WasmGame {
    state: GameState,
}

#[wasm_bindgen]
impl WasmGame {
    #[wasm_bindgen(constructor)]
    pub fn new(config: JsValue, players: JsValue, seed: f64) -> Result<WasmGame, JsValue> {
        let config: GameConfig = from_js(config)?;
        let players: Vec<PlayerInit> = from_js(players)?;
        Ok(WasmGame {
            state: create_game(config, players, seed as u64),
        })
    }

    pub fn validate(&self, player: PlayerId, action: JsValue) -> Result<(), JsValue> {
        let action: Action = from_js(action)?;
        validate(&self.state, player, &action).map_err(|e| JsValue::from_str(e.code()))
    }

    pub fn apply(
        &mut self,
        player: PlayerId,
        action: JsValue,
        viewer: Option<PlayerId>,
    ) -> Result<JsValue, JsValue> {
        let action: Action = from_js(action)?;
        let (next, events) =
            apply(&self.state, player, &action).map_err(|e| JsValue::from_str(e.code()))?;
        self.state = next;
        let pub_state = redact_for(&self.state, viewer);
        to_js(&StepOutput {
            state: pub_state,
            events,
        })
    }

    pub fn legal_actions(&self, player: PlayerId) -> Result<JsValue, JsValue> {
        let legal = legal_actions(&self.state, player);
        to_js(&legal)
    }

    pub fn public_state(&self, viewer: Option<PlayerId>) -> Result<JsValue, JsValue> {
        let pub_state = redact_for(&self.state, viewer);
        to_js(&pub_state)
    }

    pub fn net_worth(&self, player: PlayerId) -> f64 {
        net_worth(&self.state, player) as f64
    }

    pub fn state_hash(&self) -> String {
        format!("{:016x}", state_hash(&self.state))
    }

    pub fn version(&self) -> f64 {
        self.state.version as f64
    }

    pub fn bot_decide(
        &self,
        me: PlayerId,
        difficulty: JsValue,
        seed: f64,
    ) -> Result<JsValue, JsValue> {
        let difficulty: BotDifficulty = from_js(difficulty)?;
        let view = redact_for(&self.state, Some(me));
        let legal = legal_actions(&self.state, me);
        let action = decide_action(&view, me, &legal, difficulty, seed as u64);
        to_js(&action)
    }

    pub fn bot_respond_to_trade(
        &self,
        me: PlayerId,
        offer: JsValue,
        difficulty: JsValue,
        seed: f64,
    ) -> Result<JsValue, JsValue> {
        let offer: TradeOffer = from_js(offer)?;
        let difficulty: BotDifficulty = from_js(difficulty)?;
        let view = redact_for(&self.state, Some(me));
        let reply = decide_trade_reply(&view, me, &offer, difficulty, seed as u64);
        to_js(&reply)
    }
}

#[wasm_bindgen]
pub fn wasm_bot_decide(
    public_state: JsValue,
    me: PlayerId,
    legal: JsValue,
    difficulty: JsValue,
    seed: f64,
) -> Result<JsValue, JsValue> {
    let view: PublicGameState = from_js(public_state)?;
    let legal: Vec<ActionTemplate> = from_js(legal)?;
    let difficulty: BotDifficulty = from_js(difficulty)?;
    let action = decide_action(&view, me, &legal, difficulty, seed as u64);
    to_js(&action)
}
