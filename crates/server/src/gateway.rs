use crate::room::{spawn_room, RoomCmd, RoomHandle, RoomRuntimeConfig};
use crate::session::{generate_room_code, generate_session_token, sanitize_name};
use axum::extract::ws::{Message, WebSocket, WebSocketUpgrade};
use axum::extract::State;
use axum::http::{HeaderMap, StatusCode};
use axum::response::IntoResponse;
use dashmap::DashMap;
use futures_util::{SinkExt, StreamExt};
use pass_go_protocol::{ClientMsg, Envelope, ErrorPayload, ServerMsg, WelcomePayload};
use std::sync::Arc;
use tokio::sync::mpsc;
use tokio::time::Instant;

pub const MAX_FRAME_BYTES: usize = 16 * 1024;
const RATE_LIMIT_CAPACITY: f64 = 20.0;
const RATE_LIMIT_REFILL_PER_SEC: f64 = 20.0;

#[derive(Clone)]
pub struct AppState {
    pub rooms: Arc<DashMap<String, RoomHandle>>,
    pub session_rooms: Arc<DashMap<String, String>>,
    pub allowed_origins: Arc<Vec<String>>,
    pub max_rooms: usize,
    pub seat_grace_secs: u64,
    pub bot_delay_ms: u64,
    pub idle_cleanup_secs: u64,
}

impl AppState {
    pub fn new(
        allowed_origins: Vec<String>,
        max_rooms: usize,
        seat_grace_secs: u64,
        bot_delay_ms: u64,
    ) -> Self {
        Self {
            rooms: Arc::new(DashMap::new()),
            session_rooms: Arc::new(DashMap::new()),
            allowed_origins: Arc::new(allowed_origins),
            max_rooms,
            seat_grace_secs,
            bot_delay_ms,
            idle_cleanup_secs: 600,
        }
    }

    pub async fn notify_shutdown(&self) {
        let handles: Vec<RoomHandle> = self.rooms.iter().map(|r| r.value().clone()).collect();
        for handle in handles {
            let _ = handle
                .tx
                .send(RoomCmd::ServerNotice {
                    message: "Server is restarting — please reconnect shortly.".into(),
                })
                .await;
        }
    }
}

struct TokenBucket {
    tokens: f64,
    last: Instant,
    violations: u32,
}

impl TokenBucket {
    fn new() -> Self {
        Self {
            tokens: RATE_LIMIT_CAPACITY,
            last: Instant::now(),
            violations: 0,
        }
    }

    fn allow(&mut self) -> Result<(), bool> {
        let now = Instant::now();
        let dt = now.duration_since(self.last).as_secs_f64();
        self.last = now;
        self.tokens = (self.tokens + dt * RATE_LIMIT_REFILL_PER_SEC).min(RATE_LIMIT_CAPACITY);
        if self.tokens >= 1.0 {
            self.tokens -= 1.0;
            Ok(())
        } else {
            self.violations += 1;
            Err(self.violations >= 5)
        }
    }
}

pub async fn ws_handler(
    ws: WebSocketUpgrade,
    headers: HeaderMap,
    State(state): State<AppState>,
) -> impl IntoResponse {
    if !state.allowed_origins.is_empty() {
        let origin = headers
            .get("origin")
            .and_then(|v| v.to_str().ok())
            .unwrap_or("");
        if !state.allowed_origins.iter().any(|o| o == origin) {
            return StatusCode::FORBIDDEN.into_response();
        }
    }

    ws.max_frame_size(MAX_FRAME_BYTES)
        .max_message_size(MAX_FRAME_BYTES)
        .on_upgrade(move |socket| handle_socket(socket, state))
        .into_response()
}

fn send_json(tx: &mpsc::Sender<String>, msg: &ServerMsg) {
    if let Ok(text) = serde_json::to_string(msg) {
        let _ = tx.try_send(text);
    }
}

async fn handle_socket(socket: WebSocket, state: AppState) {
    let (mut ws_sink, mut ws_stream) = socket.split();
    let (out_tx, mut out_rx) = mpsc::channel::<String>(128);

    // Writer task
    let write_task = tokio::spawn(async move {
        while let Some(text) = out_rx.recv().await {
            if ws_sink.send(Message::Text(text.into())).await.is_err() {
                break;
            }
        }
    });

    let mut session_token: Option<String> = None;
    let mut player_name = String::from("Player");
    let mut player_char: Option<String> = None;
    let mut current_room: Option<RoomHandle> = None;
    let mut bucket = TokenBucket::new();

    while let Some(Ok(frame)) = ws_stream.next().await {
        match frame {
            Message::Text(text) => {
                if text.len() > MAX_FRAME_BYTES {
                    send_json(
                        &out_tx,
                        &ServerMsg::Error(ErrorPayload {
                            req_id: None,
                            code: "BAD_MESSAGE".into(),
                            message: "Frame exceeds 16 KB limit".into(),
                        }),
                    );
                    continue;
                }

                if let Err(should_disconnect) = bucket.allow() {
                    send_json(
                        &out_tx,
                        &ServerMsg::Error(ErrorPayload {
                            req_id: None,
                            code: "RATE_LIMITED".into(),
                            message: "Too many messages per second".into(),
                        }),
                    );
                    if should_disconnect {
                        break;
                    }
                    continue;
                }

                let env: Envelope<ClientMsg> = match serde_json::from_str(&text) {
                    Ok(v) => v,
                    Err(_) => {
                        send_json(
                            &out_tx,
                            &ServerMsg::Error(ErrorPayload {
                                req_id: None,
                                code: "BAD_MESSAGE".into(),
                                message: "Malformed client message".into(),
                            }),
                        );
                        continue;
                    }
                };

                let req_id = env.req_id;
                match env.msg {
                    ClientMsg::Ping => {
                        send_json(&out_tx, &ServerMsg::Pong);
                    }
                    ClientMsg::Hello(p) => {
                        player_name = sanitize_name(&p.name);
                        player_char = p.character;
                        let tok = p
                            .session_token
                            .filter(|t| t.len() == 32 && t.chars().all(|c| c.is_ascii_hexdigit()))
                            .unwrap_or_else(generate_session_token);
                        session_token = Some(tok.clone());

                        // Resume existing room if token is known
                        if let Some(code_ref) = state.session_rooms.get(&tok) {
                            let code = code_ref.value().clone();
                            drop(code_ref);
                            if let Some(room_ref) = state.rooms.get(&code) {
                                let handle = room_ref.value().clone();
                                current_room = Some(handle.clone());
                                let _ = handle
                                    .tx
                                    .send(RoomCmd::Reconnect {
                                        session_token: tok,
                                        tx: out_tx.clone(),
                                    })
                                    .await;
                                continue;
                            }
                        }

                        send_json(
                            &out_tx,
                            &ServerMsg::Welcome(WelcomePayload {
                                session_token: tok,
                                player_id: 0,
                            }),
                        );
                    }
                    ClientMsg::RoomCreate(p) => {
                        let Some(tok) = session_token.clone() else {
                            send_json(
                                &out_tx,
                                &ServerMsg::Error(ErrorPayload {
                                    req_id,
                                    code: "NO_SESSION".into(),
                                    message: "Send hello first".into(),
                                }),
                            );
                            continue;
                        };
                        if state.rooms.len() >= state.max_rooms {
                            send_json(
                                &out_tx,
                                &ServerMsg::Error(ErrorPayload {
                                    req_id,
                                    code: "SERVER_FULL".into(),
                                    message: "Max room capacity reached".into(),
                                }),
                            );
                            continue;
                        }
                        if let Some(old) = current_room.take() {
                            let _ = old
                                .tx
                                .send(RoomCmd::Leave {
                                    session_token: tok.clone(),
                                })
                                .await;
                        }

                        let mut code = generate_room_code();
                        while state.rooms.contains_key(&code) {
                            code = generate_room_code();
                        }

                        let handle = spawn_room(
                            code,
                            p.config,
                            RoomRuntimeConfig {
                                seat_grace_secs: state.seat_grace_secs,
                                bot_delay_ms: state.bot_delay_ms,
                                idle_cleanup_secs: state.idle_cleanup_secs,
                            },
                            Arc::clone(&state.rooms),
                            Arc::clone(&state.session_rooms),
                        );
                        current_room = Some(handle.clone());
                        let _ = handle
                            .tx
                            .send(RoomCmd::Join {
                                session_token: tok,
                                name: player_name.clone(),
                                character: player_char.clone(),
                                tx: out_tx.clone(),
                                req_id,
                            })
                            .await;
                    }
                    ClientMsg::RoomJoin(p) => {
                        let Some(tok) = session_token.clone() else {
                            send_json(
                                &out_tx,
                                &ServerMsg::Error(ErrorPayload {
                                    req_id,
                                    code: "NO_SESSION".into(),
                                    message: "Send hello first".into(),
                                }),
                            );
                            continue;
                        };
                        let code = p.code.trim().to_uppercase();
                        let Some(room_ref) = state.rooms.get(&code) else {
                            send_json(
                                &out_tx,
                                &ServerMsg::Error(ErrorPayload {
                                    req_id,
                                    code: "ROOM_NOT_FOUND".into(),
                                    message: "Room code not found".into(),
                                }),
                            );
                            continue;
                        };
                        let handle = room_ref.value().clone();
                        drop(room_ref);

                        if let Some(old) = current_room.take() {
                            if old.code != handle.code {
                                let _ = old
                                    .tx
                                    .send(RoomCmd::Leave {
                                        session_token: tok.clone(),
                                    })
                                    .await;
                            }
                        }

                        current_room = Some(handle.clone());
                        let _ = handle
                            .tx
                            .send(RoomCmd::Join {
                                session_token: tok,
                                name: player_name.clone(),
                                character: player_char.clone(),
                                tx: out_tx.clone(),
                                req_id,
                            })
                            .await;
                    }
                    ClientMsg::RoomLeave => {
                        if let (Some(tok), Some(room)) =
                            (session_token.clone(), current_room.take())
                        {
                            let _ = room.tx.send(RoomCmd::Leave { session_token: tok }).await;
                        }
                    }
                    other => {
                        let (Some(tok), Some(room)) = (session_token.clone(), current_room.clone())
                        else {
                            send_json(
                                &out_tx,
                                &ServerMsg::Error(ErrorPayload {
                                    req_id,
                                    code: "NOT_IN_ROOM".into(),
                                    message: "Join or create a room first".into(),
                                }),
                            );
                            continue;
                        };
                        let cmd = match other {
                            ClientMsg::RoomSetReady(p) => RoomCmd::SetReady {
                                session_token: tok,
                                ready: p.ready,
                                req_id,
                            },
                            ClientMsg::RoomSetCharacter(p) => RoomCmd::SetCharacter {
                                session_token: tok,
                                character: p.character,
                                req_id,
                            },
                            ClientMsg::RoomAddBot(p) => RoomCmd::AddBot {
                                session_token: tok,
                                difficulty: p.difficulty,
                                req_id,
                            },
                            ClientMsg::RoomRemoveBot(p) => RoomCmd::RemoveBot {
                                session_token: tok,
                                seat_id: p.seat_id,
                                req_id,
                            },
                            ClientMsg::RoomUpdateConfig(p) => RoomCmd::UpdateConfig {
                                session_token: tok,
                                config: p.config,
                                req_id,
                            },
                            ClientMsg::RoomKick(p) => RoomCmd::Kick {
                                session_token: tok,
                                player_id: p.player_id,
                                req_id,
                            },
                            ClientMsg::RoomStart => RoomCmd::Start {
                                session_token: tok,
                                req_id,
                            },
                            ClientMsg::GameAction(p) => RoomCmd::GameAction {
                                session_token: tok,
                                action: p.action,
                                expected_version: p.expected_version,
                                req_id,
                            },
                            ClientMsg::GameResync => RoomCmd::Resync { session_token: tok },
                            ClientMsg::ChatSend(p) => RoomCmd::Chat {
                                session_token: tok,
                                text: p.text,
                            },
                            ClientMsg::Ping
                            | ClientMsg::Hello(_)
                            | ClientMsg::RoomCreate(_)
                            | ClientMsg::RoomJoin(_)
                            | ClientMsg::RoomLeave => unreachable!(),
                        };
                        let _ = room.tx.send(cmd).await;
                    }
                }
            }
            Message::Binary(_) => {
                send_json(
                    &out_tx,
                    &ServerMsg::Error(ErrorPayload {
                        req_id: None,
                        code: "BAD_MESSAGE".into(),
                        message: "Binary frames not supported".into(),
                    }),
                );
            }
            Message::Close(_) => break,
            _ => {}
        }
    }

    if let (Some(tok), Some(room)) = (session_token, current_room) {
        let _ = room
            .tx
            .send(RoomCmd::Disconnect { session_token: tok })
            .await;
    }

    drop(out_tx);
    let _ = write_task.await;
}
