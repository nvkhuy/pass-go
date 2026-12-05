#![forbid(unsafe_code)]

use pass_go_bots::BotDifficulty;
use pass_go_engine::{Action, ActionTemplate, GameConfig, GameEvent, PlayerId, PublicGameState};
use serde::{Deserialize, Serialize};
#[cfg(feature = "ts")]
use ts_rs::TS;

/// Envelope wrapping every WebSocket JSON frame with an optional `reqId` for request-response matching.
#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "ts", derive(TS))]
#[cfg_attr(feature = "ts", ts(export))]
pub struct Envelope<M> {
    #[serde(rename = "reqId", default)]
    #[cfg_attr(feature = "ts", ts(optional))]
    pub req_id: Option<String>,
    #[serde(flatten)]
    pub msg: M,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "ts", derive(TS))]
#[cfg_attr(feature = "ts", ts(export))]
#[serde(rename_all = "SCREAMING_SNAKE_CASE")]
pub enum RoomStatus {
    Lobby,
    InGame,
    Finished,
}

#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "ts", derive(TS))]
#[cfg_attr(feature = "ts", ts(export))]
#[serde(rename_all = "camelCase")]
pub struct SeatInfo {
    pub seat_id: u8,
    pub player_id: Option<PlayerId>,
    pub name: String,
    pub character: String,
    pub is_bot: bool,
    pub bot_difficulty: Option<BotDifficulty>,
    pub ready: bool,
    pub connected: bool,
}

#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "ts", derive(TS))]
#[cfg_attr(feature = "ts", ts(export))]
#[serde(rename_all = "camelCase")]
pub struct RoomStatePayload {
    pub code: String,
    pub host_id: PlayerId,
    pub seats: Vec<SeatInfo>,
    pub config: GameConfig,
    pub status: RoomStatus,
}

// --- Client -> Server Payloads ---

#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "ts", derive(TS))]
#[cfg_attr(feature = "ts", ts(export))]
#[serde(rename_all = "camelCase")]
pub struct HelloPayload {
    pub name: String,
    #[serde(default)]
    pub character: Option<String>,
    #[serde(default)]
    pub session_token: Option<String>,
}

#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "ts", derive(TS))]
#[cfg_attr(feature = "ts", ts(export))]
#[serde(rename_all = "camelCase")]
pub struct RoomCreatePayload {
    pub config: GameConfig,
}

#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "ts", derive(TS))]
#[cfg_attr(feature = "ts", ts(export))]
#[serde(rename_all = "camelCase")]
pub struct RoomJoinPayload {
    pub code: String,
}

#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "ts", derive(TS))]
#[cfg_attr(feature = "ts", ts(export))]
#[serde(rename_all = "camelCase")]
pub struct RoomSetReadyPayload {
    pub ready: bool,
}

#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "ts", derive(TS))]
#[cfg_attr(feature = "ts", ts(export))]
#[serde(rename_all = "camelCase")]
pub struct RoomSetCharacterPayload {
    pub character: String,
}

#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "ts", derive(TS))]
#[cfg_attr(feature = "ts", ts(export))]
#[serde(rename_all = "camelCase")]
pub struct RoomAddBotPayload {
    pub difficulty: BotDifficulty,
}

#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "ts", derive(TS))]
#[cfg_attr(feature = "ts", ts(export))]
#[serde(rename_all = "camelCase")]
pub struct RoomRemoveBotPayload {
    pub seat_id: u8,
}

#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "ts", derive(TS))]
#[cfg_attr(feature = "ts", ts(export))]
#[serde(rename_all = "camelCase")]
pub struct RoomUpdateConfigPayload {
    pub config: GameConfig,
}

#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "ts", derive(TS))]
#[cfg_attr(feature = "ts", ts(export))]
#[serde(rename_all = "camelCase")]
pub struct RoomKickPayload {
    pub player_id: PlayerId,
}

#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "ts", derive(TS))]
#[cfg_attr(feature = "ts", ts(export))]
#[serde(rename_all = "camelCase")]
pub struct GameActionPayload {
    pub action: Action,
    #[cfg_attr(feature = "ts", ts(type = "number"))]
    pub expected_version: u64,
}

#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "ts", derive(TS))]
#[cfg_attr(feature = "ts", ts(export))]
#[serde(rename_all = "camelCase")]
pub struct ChatSendPayload {
    pub text: String,
}

#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "ts", derive(TS))]
#[cfg_attr(feature = "ts", ts(export))]
#[serde(tag = "type", content = "payload")]
pub enum ClientMsg {
    #[serde(rename = "hello")]
    Hello(HelloPayload),
    #[serde(rename = "room.create")]
    RoomCreate(RoomCreatePayload),
    #[serde(rename = "room.join")]
    RoomJoin(RoomJoinPayload),
    #[serde(rename = "room.leave")]
    RoomLeave,
    #[serde(rename = "room.setReady")]
    RoomSetReady(RoomSetReadyPayload),
    #[serde(rename = "room.setCharacter")]
    RoomSetCharacter(RoomSetCharacterPayload),
    #[serde(rename = "room.addBot")]
    RoomAddBot(RoomAddBotPayload),
    #[serde(rename = "room.removeBot")]
    RoomRemoveBot(RoomRemoveBotPayload),
    #[serde(rename = "room.updateConfig")]
    RoomUpdateConfig(RoomUpdateConfigPayload),
    #[serde(rename = "room.kick")]
    RoomKick(RoomKickPayload),
    #[serde(rename = "room.start")]
    RoomStart,
    #[serde(rename = "game.action")]
    GameAction(GameActionPayload),
    #[serde(rename = "game.resync")]
    GameResync,
    #[serde(rename = "chat.send")]
    ChatSend(ChatSendPayload),
    #[serde(rename = "ping")]
    Ping,
}

// --- Server -> Client Payloads ---

#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "ts", derive(TS))]
#[cfg_attr(feature = "ts", ts(export))]
#[serde(rename_all = "camelCase")]
pub struct WelcomePayload {
    pub session_token: String,
    pub player_id: PlayerId,
}

#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "ts", derive(TS))]
#[cfg_attr(feature = "ts", ts(export))]
#[serde(rename_all = "camelCase")]
pub struct GameUpdatePayload {
    #[cfg_attr(feature = "ts", ts(type = "number"))]
    pub version: u64,
    pub events: Vec<GameEvent>,
    pub state: PublicGameState,
    pub legal_actions: Vec<ActionTemplate>,
}

#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "ts", derive(TS))]
#[cfg_attr(feature = "ts", ts(export))]
#[serde(rename_all = "camelCase")]
pub struct GameSnapshotPayload {
    #[cfg_attr(feature = "ts", ts(type = "number"))]
    pub version: u64,
    pub state: PublicGameState,
    pub legal_actions: Vec<ActionTemplate>,
}

#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "ts", derive(TS))]
#[cfg_attr(feature = "ts", ts(export))]
#[serde(rename_all = "camelCase")]
pub struct ErrorPayload {
    #[serde(default)]
    #[cfg_attr(feature = "ts", ts(optional))]
    pub req_id: Option<String>,
    pub code: String,
    pub message: String,
}

#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "ts", derive(TS))]
#[cfg_attr(feature = "ts", ts(export))]
#[serde(rename_all = "camelCase")]
pub struct ChatMsgPayload {
    pub from: String,
    pub text: String,
    #[cfg_attr(feature = "ts", ts(type = "number"))]
    pub at: u64,
}

#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "ts", derive(TS))]
#[cfg_attr(feature = "ts", ts(export))]
#[serde(rename_all = "camelCase")]
pub struct PresencePayload {
    pub player_id: PlayerId,
    pub connected: bool,
}

#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "ts", derive(TS))]
#[cfg_attr(feature = "ts", ts(export))]
#[serde(rename_all = "camelCase")]
pub struct NoticePayload {
    pub message: String,
}

#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "ts", derive(TS))]
#[cfg_attr(feature = "ts", ts(export))]
#[serde(tag = "type", content = "payload")]
pub enum ServerMsg {
    #[serde(rename = "welcome")]
    Welcome(WelcomePayload),
    #[serde(rename = "room.state")]
    RoomState(RoomStatePayload),
    #[serde(rename = "game.update")]
    GameUpdate(GameUpdatePayload),
    #[serde(rename = "game.snapshot")]
    GameSnapshot(GameSnapshotPayload),
    #[serde(rename = "error")]
    Error(ErrorPayload),
    #[serde(rename = "chat.msg")]
    ChatMsg(ChatMsgPayload),
    #[serde(rename = "presence")]
    Presence(PresencePayload),
    #[serde(rename = "notice")]
    Notice(NoticePayload),
    #[serde(rename = "pong")]
    Pong,
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn round_trips_client_and_server_envelopes() {
        let env = Envelope {
            req_id: Some("r1".into()),
            msg: ClientMsg::GameAction(GameActionPayload {
                action: Action::RollDice,
                expected_version: 5,
            }),
        };
        let json = serde_json::to_string(&env).unwrap();
        assert!(json.contains("\"type\":\"game.action\""));
        assert!(json.contains("\"reqId\":\"r1\""));
        let decoded: Envelope<ClientMsg> = serde_json::from_str(&json).unwrap();
        assert_eq!(decoded, env);

        let pong = serde_json::to_string(&ServerMsg::Pong).unwrap();
        assert_eq!(pong, "{\"type\":\"pong\"}");
    }
}
