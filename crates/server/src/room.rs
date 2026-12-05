use crate::session::{generate_game_seed, pick_character, sanitize_chat, ALL_CHARACTERS};
use dashmap::DashMap;
use pass_go_bots::{decide_action, BotDifficulty};
use pass_go_engine::{
    apply, create_game, legal_actions, redact_for, Action, GameConfig, GameState, Pending, Phase,
    PlayerId, PlayerInit,
};
use pass_go_protocol::*;
use std::collections::HashMap;
use std::sync::Arc;
use std::time::{Duration, SystemTime, UNIX_EPOCH};
use tokio::sync::mpsc;
use tokio::time::Instant;

pub const MAX_PLAYERS_PER_ROOM: usize = 6;
pub type OutboundTx = mpsc::Sender<String>;

#[derive(Clone)]
pub struct RoomHandle {
    pub code: String,
    pub tx: mpsc::Sender<RoomCmd>,
}

pub enum RoomCmd {
    Join {
        session_token: String,
        name: String,
        character: Option<String>,
        tx: OutboundTx,
        req_id: Option<String>,
    },
    Reconnect {
        session_token: String,
        tx: OutboundTx,
    },
    Disconnect {
        session_token: String,
    },
    Leave {
        session_token: String,
    },
    SetReady {
        session_token: String,
        ready: bool,
        req_id: Option<String>,
    },
    SetCharacter {
        session_token: String,
        character: String,
        req_id: Option<String>,
    },
    AddBot {
        session_token: String,
        difficulty: BotDifficulty,
        req_id: Option<String>,
    },
    RemoveBot {
        session_token: String,
        seat_id: u8,
        req_id: Option<String>,
    },
    UpdateConfig {
        session_token: String,
        config: GameConfig,
        req_id: Option<String>,
    },
    Kick {
        session_token: String,
        player_id: PlayerId,
        req_id: Option<String>,
    },
    Start {
        session_token: String,
        req_id: Option<String>,
    },
    GameAction {
        session_token: String,
        action: Action,
        expected_version: u64,
        req_id: Option<String>,
    },
    Resync {
        session_token: String,
    },
    Chat {
        session_token: String,
        text: String,
    },
    ServerNotice {
        message: String,
    },
}

struct Seat {
    seat_id: u8,
    session_token: Option<String>,
    name: String,
    character: String,
    is_bot: bool,
    bot_difficulty: Option<BotDifficulty>,
    ready: bool,
    connected: bool,
    disconnected_at: Option<Instant>,
    bot_takeover: bool,
}

struct Spectator {
    name: String,
    tx: OutboundTx,
}

pub struct RoomRuntimeConfig {
    pub seat_grace_secs: u64,
    pub bot_delay_ms: u64,
    pub idle_cleanup_secs: u64,
}

impl Default for RoomRuntimeConfig {
    fn default() -> Self {
        Self {
            seat_grace_secs: 60,
            bot_delay_ms: 480,
            idle_cleanup_secs: 600,
        }
    }
}

/// Spawn one tokio actor task per game room. Only this task touches its `GameState`.
pub fn spawn_room(
    code: String,
    config: GameConfig,
    runtime: RoomRuntimeConfig,
    rooms: Arc<DashMap<String, RoomHandle>>,
    session_rooms: Arc<DashMap<String, String>>,
) -> RoomHandle {
    let (tx, rx) = mpsc::channel(256);
    let handle = RoomHandle {
        code: code.clone(),
        tx,
    };
    rooms.insert(code.clone(), handle.clone());

    tokio::spawn(run_room_actor(
        code,
        config,
        runtime,
        rx,
        rooms,
        session_rooms,
    ));

    handle
}

fn encode_msg(msg: &ServerMsg) -> String {
    serde_json::to_string(msg).unwrap_or_else(|_| "{\"type\":\"pong\"}".into())
}

fn send_to(tx: &OutboundTx, msg: &ServerMsg) {
    let _ = tx.try_send(encode_msg(msg));
}

fn unix_ms() -> u64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_millis() as u64)
        .unwrap_or(0)
}

async fn run_room_actor(
    code: String,
    mut config: GameConfig,
    runtime: RoomRuntimeConfig,
    mut rx: mpsc::Receiver<RoomCmd>,
    rooms: Arc<DashMap<String, RoomHandle>>,
    session_rooms: Arc<DashMap<String, String>>,
) {
    let mut seats: Vec<Seat> = Vec::new();
    let mut host_token: Option<String> = None;
    let mut status = RoomStatus::Lobby;
    let mut connections: HashMap<String, OutboundTx> = HashMap::new();
    let mut spectators: HashMap<String, Spectator> = HashMap::new();
    let mut game: Option<GameState> = None;
    let mut game_seed: u64 = 1;
    let mut last_human_left_at: Option<Instant> = None;
    let mut phase_deadline: Option<Instant> = None;
    let mut bot_act_at: Option<Instant> = None;

    let mut tick = tokio::time::interval(Duration::from_millis(100));

    loop {
        tokio::select! {
            cmd = rx.recv() => {
                let Some(cmd) = cmd else { break };
                match cmd {
                    RoomCmd::Join { session_token, name, character, tx, req_id } => {
                        last_human_left_at = None;
                        // If already seated, treat as reconnect
                        if let Some(seat) = seats.iter_mut().find(|s| s.session_token.as_deref() == Some(session_token.as_str())) {
                            let sid = seat.seat_id;
                            seat.connected = true;
                            seat.disconnected_at = None;
                            seat.bot_takeover = false;
                            connections.insert(session_token.clone(), tx.clone());
                            session_rooms.insert(session_token.clone(), code.clone());
                            send_to(&tx, &ServerMsg::Welcome(WelcomePayload {
                                session_token: session_token.clone(),
                                player_id: sid,
                            }));
                            broadcast_room_state(&code, host_seat_id(&seats, &host_token), &seats, &config, status, &connections, &spectators);
                            if let Some(st) = &mut game {
                                if let Some(p) = st.players.iter_mut().find(|p| p.id == sid) {
                                    p.connected = true;
                                }
                                send_snapshot_to(&tx, st, Some(sid));
                                broadcast_all(&connections, &spectators, &ServerMsg::Presence(PresencePayload {
                                    player_id: sid,
                                    connected: true,
                                }));
                            }
                            continue;
                        }

                        if status == RoomStatus::Lobby && seats.len() < MAX_PLAYERS_PER_ROOM {
                            let seat_id = seats.len() as u8;
                            let used: Vec<String> = seats.iter().map(|s| s.character.clone()).collect();
                            let chosen = pick_character(character.as_deref(), &used);
                            let is_first = host_token.is_none();
                            if is_first {
                                host_token = Some(session_token.clone());
                            }
                            seats.push(Seat {
                                seat_id,
                                session_token: Some(session_token.clone()),
                                name,
                                character: chosen,
                                is_bot: false,
                                bot_difficulty: None,
                                ready: is_first, // host is ready by default
                                connected: true,
                                disconnected_at: None,
                                bot_takeover: false,
                            });
                            connections.insert(session_token.clone(), tx.clone());
                            session_rooms.insert(session_token.clone(), code.clone());
                            send_to(&tx, &ServerMsg::Welcome(WelcomePayload {
                                session_token,
                                player_id: seat_id,
                            }));
                            broadcast_room_state(&code, host_seat_id(&seats, &host_token), &seats, &config, status, &connections, &spectators);
                        } else {
                            // Join as read-only spectator
                            spectators.insert(session_token.clone(), Spectator { name, tx: tx.clone() });
                            session_rooms.insert(session_token.clone(), code.clone());
                            send_to(&tx, &ServerMsg::Welcome(WelcomePayload {
                                session_token,
                                player_id: 255,
                            }));
                            let _ = req_id;
                            send_to(&tx, &ServerMsg::RoomState(build_room_state(&code, host_seat_id(&seats, &host_token), &seats, &config, status)));
                            if let Some(st) = &game {
                                send_snapshot_to(&tx, st, None);
                            }
                        }
                    }

                    RoomCmd::Reconnect { session_token, tx } => {
                        last_human_left_at = None;
                        if let Some(seat) = seats.iter_mut().find(|s| s.session_token.as_deref() == Some(session_token.as_str())) {
                            let sid = seat.seat_id;
                            seat.connected = true;
                            seat.disconnected_at = None;
                            seat.bot_takeover = false;
                            connections.insert(session_token.clone(), tx.clone());
                            send_to(&tx, &ServerMsg::Welcome(WelcomePayload {
                                session_token: session_token.clone(),
                                player_id: sid,
                            }));
                            send_to(&tx, &ServerMsg::RoomState(build_room_state(&code, host_seat_id(&seats, &host_token), &seats, &config, status)));
                            if let Some(st) = &mut game {
                                if let Some(p) = st.players.iter_mut().find(|p| p.id == sid) {
                                    p.connected = true;
                                }
                                send_snapshot_to(&tx, st, Some(sid));
                            }
                            broadcast_all(&connections, &spectators, &ServerMsg::Presence(PresencePayload {
                                player_id: sid,
                                connected: true,
                            }));
                        } else if let Some(spec) = spectators.get_mut(&session_token) {
                            spec.tx = tx.clone();
                            send_to(&tx, &ServerMsg::Welcome(WelcomePayload {
                                session_token,
                                player_id: 255,
                            }));
                            send_to(&tx, &ServerMsg::RoomState(build_room_state(&code, host_seat_id(&seats, &host_token), &seats, &config, status)));
                            if let Some(st) = &game {
                                send_snapshot_to(&tx, st, None);
                            }
                        }
                    }

                    RoomCmd::Disconnect { session_token } => {
                        connections.remove(&session_token);
                        spectators.remove(&session_token);
                        if let Some(seat) = seats.iter_mut().find(|s| s.session_token.as_deref() == Some(session_token.as_str())) {
                            seat.connected = false;
                            seat.disconnected_at = Some(Instant::now());
                            if let Some(st) = &mut game {
                                if let Some(p) = st.players.iter_mut().find(|p| p.id == seat.seat_id) {
                                    p.connected = false;
                                }
                            }
                            broadcast_all(&connections, &spectators, &ServerMsg::Presence(PresencePayload {
                                player_id: seat.seat_id,
                                connected: false,
                            }));
                            broadcast_room_state(&code, host_seat_id(&seats, &host_token), &seats, &config, status, &connections, &spectators);
                        }
                        if connections.is_empty() && spectators.is_empty() {
                            last_human_left_at = Some(Instant::now());
                        }
                    }

                    RoomCmd::Leave { session_token } => {
                        connections.remove(&session_token);
                        spectators.remove(&session_token);
                        session_rooms.remove(&session_token);
                        if status == RoomStatus::Lobby {
                            seats.retain(|s| s.session_token.as_deref() != Some(session_token.as_str()));
                            reindex_seats(&mut seats);
                            if host_token.as_deref() == Some(session_token.as_str()) {
                                host_token = seats.iter().find(|s| !s.is_bot).and_then(|s| s.session_token.clone());
                                if let Some(h) = &host_token {
                                    if let Some(s) = seats.iter_mut().find(|s| s.session_token.as_deref() == Some(h.as_str())) {
                                        s.ready = true;
                                    }
                                }
                            }
                            broadcast_room_state(&code, host_seat_id(&seats, &host_token), &seats, &config, status, &connections, &spectators);
                        } else if let Some(seat) = seats.iter_mut().find(|s| s.session_token.as_deref() == Some(session_token.as_str())) {
                            seat.connected = false;
                            seat.bot_takeover = true;
                            broadcast_all(&connections, &spectators, &ServerMsg::Presence(PresencePayload {
                                player_id: seat.seat_id,
                                connected: false,
                            }));
                        }
                        if connections.is_empty() && spectators.is_empty() {
                            last_human_left_at = Some(Instant::now());
                        }
                    }

                    RoomCmd::SetReady { session_token, ready, req_id } => {
                        if status != RoomStatus::Lobby {
                            send_err(&connections, &session_token, req_id, "INVALID_PHASE", "Game already started");
                            continue;
                        }
                        if let Some(seat) = seats.iter_mut().find(|s| s.session_token.as_deref() == Some(session_token.as_str())) {
                            seat.ready = ready;
                            broadcast_room_state(&code, host_seat_id(&seats, &host_token), &seats, &config, status, &connections, &spectators);
                        }
                    }

                    RoomCmd::SetCharacter { session_token, character, req_id } => {
                        if status != RoomStatus::Lobby {
                            send_err(&connections, &session_token, req_id, "INVALID_PHASE", "Game already started");
                            continue;
                        }
                        if !ALL_CHARACTERS.contains(&character.as_str()) {
                            send_err(&connections, &session_token, req_id, "BAD_MESSAGE", "Unknown character");
                            continue;
                        }
                        let taken = seats.iter().any(|s| {
                            s.character == character && s.session_token.as_deref() != Some(session_token.as_str())
                        });
                        if taken {
                            send_err(&connections, &session_token, req_id, "CHARACTER_TAKEN", "Character already chosen");
                            continue;
                        }
                        if let Some(seat) = seats.iter_mut().find(|s| s.session_token.as_deref() == Some(session_token.as_str())) {
                            seat.character = character;
                            broadcast_room_state(&code, host_seat_id(&seats, &host_token), &seats, &config, status, &connections, &spectators);
                        }
                    }

                    RoomCmd::AddBot { session_token, difficulty, req_id } => {
                        if host_token.as_deref() != Some(session_token.as_str()) || status != RoomStatus::Lobby {
                            send_err(&connections, &session_token, req_id, "NOT_HOST", "Only host can add bots in lobby");
                            continue;
                        }
                        if seats.len() >= MAX_PLAYERS_PER_ROOM {
                            send_err(&connections, &session_token, req_id, "ROOM_FULL", "Room is full");
                            continue;
                        }
                        let used: Vec<String> = seats.iter().map(|s| s.character.clone()).collect();
                        let ch = pick_character(None, &used);
                        let seat_id = seats.len() as u8;
                        let bot_name = format!("Bot {} ({:?})", seat_id + 1, difficulty);
                        seats.push(Seat {
                            seat_id,
                            session_token: None,
                            name: bot_name,
                            character: ch,
                            is_bot: true,
                            bot_difficulty: Some(difficulty),
                            ready: true,
                            connected: true,
                            disconnected_at: None,
                            bot_takeover: false,
                        });
                        broadcast_room_state(&code, host_seat_id(&seats, &host_token), &seats, &config, status, &connections, &spectators);
                    }

                    RoomCmd::RemoveBot { session_token, seat_id, req_id } => {
                        if host_token.as_deref() != Some(session_token.as_str()) || status != RoomStatus::Lobby {
                            send_err(&connections, &session_token, req_id, "NOT_HOST", "Only host can remove bots in lobby");
                            continue;
                        }
                        if let Some(pos) = seats.iter().position(|s| s.seat_id == seat_id && s.is_bot) {
                            seats.remove(pos);
                            reindex_seats(&mut seats);
                            broadcast_room_state(&code, host_seat_id(&seats, &host_token), &seats, &config, status, &connections, &spectators);
                        }
                    }

                    RoomCmd::UpdateConfig { session_token, config: new_cfg, req_id } => {
                        if host_token.as_deref() != Some(session_token.as_str()) || status != RoomStatus::Lobby {
                            send_err(&connections, &session_token, req_id, "NOT_HOST", "Only host can update rules in lobby");
                            continue;
                        }
                        config = new_cfg;
                        broadcast_room_state(&code, host_seat_id(&seats, &host_token), &seats, &config, status, &connections, &spectators);
                    }

                    RoomCmd::Kick { session_token, player_id, req_id } => {
                        if host_token.as_deref() != Some(session_token.as_str()) || status != RoomStatus::Lobby {
                            send_err(&connections, &session_token, req_id, "NOT_HOST", "Only host can kick in lobby");
                            continue;
                        }
                        if let Some(pos) = seats.iter().position(|s| s.seat_id == player_id && s.session_token.as_deref() != Some(session_token.as_str())) {
                            let removed = seats.remove(pos);
                            if let Some(tok) = removed.session_token {
                                send_err(&connections, &tok, None, "KICKED", "You were removed by the host");
                                connections.remove(&tok);
                                session_rooms.remove(&tok);
                            }
                            reindex_seats(&mut seats);
                            broadcast_room_state(&code, host_seat_id(&seats, &host_token), &seats, &config, status, &connections, &spectators);
                        }
                    }

                    RoomCmd::Start { session_token, req_id } => {
                        if host_token.as_deref() != Some(session_token.as_str()) || status != RoomStatus::Lobby {
                            send_err(&connections, &session_token, req_id, "NOT_HOST", "Only host can start the game");
                            continue;
                        }
                        if seats.len() < 2 {
                            send_err(&connections, &session_token, req_id, "NEED_PLAYERS", "Need at least 2 players to start");
                            continue;
                        }
                        let all_ready = seats.iter().all(|s| s.is_bot || s.ready);
                        if !all_ready {
                            send_err(&connections, &session_token, req_id, "NOT_READY", "All human players must be ready");
                            continue;
                        }
                        let inits: Vec<PlayerInit> = seats
                            .iter()
                            .map(|s| PlayerInit {
                                name: s.name.clone(),
                                character: s.character.clone(),
                                is_bot: s.is_bot,
                            })
                            .collect();
                        game_seed = generate_game_seed();
                        let st = create_game(config.clone(), inits, game_seed);
                        status = RoomStatus::InGame;
                        tracing::info!(room = %code, players = seats.len(), "game started");
                        broadcast_room_state(&code, host_seat_id(&seats, &host_token), &seats, &config, status, &connections, &spectators);
                        broadcast_snapshots(&seats, &st, &connections, &spectators);
                        schedule_timers(&st, &seats, &runtime, &mut phase_deadline, &mut bot_act_at);
                        game = Some(st);
                    }

                    RoomCmd::GameAction { session_token, action, expected_version, req_id } => {
                        let Some(st) = &game else {
                            send_err(&connections, &session_token, req_id, "INVALID_PHASE", "Game has not started");
                            continue;
                        };
                        let Some(seat) = seats.iter().find(|s| s.session_token.as_deref() == Some(session_token.as_str())) else {
                            send_err(&connections, &session_token, req_id, "SPECTATOR", "Spectators cannot send actions");
                            continue;
                        };
                        if st.version != expected_version {
                            send_err(&connections, &session_token, req_id, "STALE_VERSION", "Version mismatch");
                            continue;
                        }
                        let pid = seat.seat_id;
                        match apply(st, pid, &action) {
                            Ok((next, events)) => {
                                if next.turn.phase == Phase::GameOver {
                                    status = RoomStatus::Finished;
                                }
                                broadcast_updates(&seats, &next, &events, &connections, &spectators);
                                if status == RoomStatus::Finished {
                                    broadcast_room_state(&code, host_seat_id(&seats, &host_token), &seats, &config, status, &connections, &spectators);
                                }
                                schedule_timers(&next, &seats, &runtime, &mut phase_deadline, &mut bot_act_at);
                                game = Some(next);
                            }
                            Err(err) => {
                                tracing::warn!(room = %code, player = pid, code = err.code(), "rule error");
                                send_err(&connections, &session_token, req_id, err.code(), &err.to_string());
                            }
                        }
                    }

                    RoomCmd::Resync { session_token } => {
                        if let Some(st) = &game {
                            if let Some(tx) = connections.get(&session_token) {
                                let pid = seats
                                    .iter()
                                    .find(|s| s.session_token.as_deref() == Some(session_token.as_str()))
                                    .map(|s| s.seat_id);
                                send_snapshot_to(tx, st, pid);
                            } else if let Some(spec) = spectators.get(&session_token) {
                                send_snapshot_to(&spec.tx, st, None);
                            }
                        }
                    }

                    RoomCmd::Chat { session_token, text } => {
                        let clean = sanitize_chat(&text);
                        if clean.is_empty() {
                            continue;
                        }
                        let sender_name = seats
                            .iter()
                            .find(|s| s.session_token.as_deref() == Some(session_token.as_str()))
                            .map(|s| s.name.clone())
                            .or_else(|| spectators.get(&session_token).map(|s| s.name.clone()))
                            .unwrap_or_else(|| "Guest".into());
                        // Never log chat text per security guideline
                        broadcast_all(
                            &connections,
                            &spectators,
                            &ServerMsg::ChatMsg(ChatMsgPayload {
                                from: sender_name,
                                text: clean,
                                at: unix_ms(),
                            }),
                        );
                    }

                    RoomCmd::ServerNotice { message } => {
                        broadcast_all(
                            &connections,
                            &spectators,
                            &ServerMsg::Notice(NoticePayload { message }),
                        );
                    }
                }
            }

            _ = tick.tick() => {
                let now = Instant::now();

                // 1. Clean up idle room 10 min after last human leaves
                if let Some(left_at) = last_human_left_at {
                    if now.duration_since(left_at).as_secs() >= runtime.idle_cleanup_secs {
                        tracing::info!(room = %code, "cleaning up idle room");
                        break;
                    }
                }

                // 2. Check disconnected humans past seat grace period -> enable temporary bot takeover
                for seat in &mut seats {
                    if !seat.is_bot && !seat.connected && !seat.bot_takeover {
                        if let Some(dc) = seat.disconnected_at {
                            if now.duration_since(dc).as_secs() >= runtime.seat_grace_secs {
                                seat.bot_takeover = true;
                                tracing::info!(room = %code, player = seat.seat_id, "bot takeover activated");
                            }
                        }
                    }
                }

                // 3. Bot runner step
                if let Some(st) = &game {
                    if st.turn.phase != Phase::GameOver {
                        let actor = active_actor(st, &seats);
                        let seat_is_automated = seats
                            .get(actor as usize)
                            .map(|s| s.is_bot || s.bot_takeover)
                            .unwrap_or(false);

                        if seat_is_automated {
                            if bot_act_at.is_none() {
                                bot_act_at = Some(now + Duration::from_millis(runtime.bot_delay_ms));
                            }
                            if let Some(due) = bot_act_at {
                                if now >= due {
                                    bot_act_at = None;
                                    let diff = seats[actor as usize]
                                        .bot_difficulty
                                        .unwrap_or(BotDifficulty::Medium);
                                    let view = redact_for(st, Some(actor));
                                    let legal = legal_actions(st, actor);
                                    let act = decide_action(
                                        &view,
                                        actor,
                                        &legal,
                                        diff,
                                        game_seed.wrapping_add(st.version * 31 + actor as u64),
                                    );
                                    let res = apply(st, actor, &act)
                                        .or_else(|_| apply(st, actor, &Action::Timeout));
                                    if let Ok((next, events)) = res {
                                        if next.turn.phase == Phase::GameOver {
                                            status = RoomStatus::Finished;
                                        }
                                        broadcast_updates(&seats, &next, &events, &connections, &spectators);
                                        if status == RoomStatus::Finished {
                                            broadcast_room_state(&code, host_seat_id(&seats, &host_token), &seats, &config, status, &connections, &spectators);
                                        }
                                        schedule_timers(&next, &seats, &runtime, &mut phase_deadline, &mut bot_act_at);
                                        game = Some(next);
                                    }
                                    continue;
                                }
                            }
                        } else if let Some(deadline) = phase_deadline {
                            // 4. Human turn / auction timeout
                            if now >= deadline {
                                if let Ok((next, events)) = apply(st, actor, &Action::Timeout) {
                                    if next.turn.phase == Phase::GameOver {
                                        status = RoomStatus::Finished;
                                    }
                                    broadcast_updates(&seats, &next, &events, &connections, &spectators);
                                    schedule_timers(&next, &seats, &runtime, &mut phase_deadline, &mut bot_act_at);
                                    game = Some(next);
                                }
                            }
                        }
                    }
                }
            }
        }
    }

    // Cleanup global maps on actor exit
    for seat in &seats {
        if let Some(tok) = &seat.session_token {
            session_rooms.remove(tok);
        }
    }
    for tok in spectators.keys() {
        session_rooms.remove(tok);
    }
    rooms.remove(&code);
}

fn active_actor(state: &GameState, seats: &[Seat]) -> PlayerId {
    if let Some(offer) = state.trades.iter().find(|t| {
        seats
            .get(t.to as usize)
            .map(|s| s.is_bot || s.bot_takeover)
            .unwrap_or(false)
    }) {
        return offer.to;
    }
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
}

fn schedule_timers(
    state: &GameState,
    seats: &[Seat],
    runtime: &RoomRuntimeConfig,
    phase_deadline: &mut Option<Instant>,
    bot_act_at: &mut Option<Instant>,
) {
    if state.turn.phase == Phase::GameOver {
        *phase_deadline = None;
        *bot_act_at = None;
        return;
    }
    let actor = active_actor(state, seats);
    let is_auto = seats
        .get(actor as usize)
        .map(|s| s.is_bot || s.bot_takeover)
        .unwrap_or(false);
    if is_auto {
        *bot_act_at = Some(Instant::now() + Duration::from_millis(runtime.bot_delay_ms));
        *phase_deadline = None;
    } else {
        *bot_act_at = None;
        let secs = if state.turn.phase == Phase::Auction {
            state.config.auction_timer_secs.max(5)
        } else {
            state.config.turn_timer_secs.max(10)
        };
        *phase_deadline = Some(Instant::now() + Duration::from_secs(secs as u64));
    }
}

fn host_seat_id(seats: &[Seat], host_token: &Option<String>) -> PlayerId {
    host_token
        .as_deref()
        .and_then(|ht| {
            seats
                .iter()
                .find(|s| s.session_token.as_deref() == Some(ht))
        })
        .map(|s| s.seat_id)
        .unwrap_or(0)
}

fn reindex_seats(seats: &mut [Seat]) {
    for (idx, s) in seats.iter_mut().enumerate() {
        s.seat_id = idx as u8;
    }
}

fn build_room_state(
    code: &str,
    host_id: PlayerId,
    seats: &[Seat],
    config: &GameConfig,
    status: RoomStatus,
) -> RoomStatePayload {
    RoomStatePayload {
        code: code.to_string(),
        host_id,
        seats: seats
            .iter()
            .map(|s| SeatInfo {
                seat_id: s.seat_id,
                player_id: Some(s.seat_id),
                name: s.name.clone(),
                character: s.character.clone(),
                is_bot: s.is_bot,
                bot_difficulty: s.bot_difficulty,
                ready: s.ready,
                connected: s.connected,
            })
            .collect(),
        config: config.clone(),
        status,
    }
}

fn broadcast_all(
    connections: &HashMap<String, OutboundTx>,
    spectators: &HashMap<String, Spectator>,
    msg: &ServerMsg,
) {
    let encoded = encode_msg(msg);
    for tx in connections.values() {
        let _ = tx.try_send(encoded.clone());
    }
    for spec in spectators.values() {
        let _ = spec.tx.try_send(encoded.clone());
    }
}

fn broadcast_room_state(
    code: &str,
    host_id: PlayerId,
    seats: &[Seat],
    config: &GameConfig,
    status: RoomStatus,
    connections: &HashMap<String, OutboundTx>,
    spectators: &HashMap<String, Spectator>,
) {
    let msg = ServerMsg::RoomState(build_room_state(code, host_id, seats, config, status));
    broadcast_all(connections, spectators, &msg);
}

fn send_snapshot_to(tx: &OutboundTx, state: &GameState, viewer: Option<PlayerId>) {
    let legal = viewer.map(|p| legal_actions(state, p)).unwrap_or_default();
    let msg = ServerMsg::GameSnapshot(GameSnapshotPayload {
        version: state.version,
        state: redact_for(state, viewer),
        legal_actions: legal,
    });
    send_to(tx, &msg);
}

fn broadcast_snapshots(
    seats: &[Seat],
    state: &GameState,
    connections: &HashMap<String, OutboundTx>,
    spectators: &HashMap<String, Spectator>,
) {
    for seat in seats {
        if let Some(tok) = &seat.session_token {
            if let Some(tx) = connections.get(tok) {
                send_snapshot_to(tx, state, Some(seat.seat_id));
            }
        }
    }
    for spec in spectators.values() {
        send_snapshot_to(&spec.tx, state, None);
    }
}

fn broadcast_updates(
    seats: &[Seat],
    state: &GameState,
    events: &[pass_go_engine::GameEvent],
    connections: &HashMap<String, OutboundTx>,
    spectators: &HashMap<String, Spectator>,
) {
    for seat in seats {
        if let Some(tok) = &seat.session_token {
            if let Some(tx) = connections.get(tok) {
                let msg = ServerMsg::GameUpdate(GameUpdatePayload {
                    version: state.version,
                    events: events.to_vec(),
                    state: redact_for(state, Some(seat.seat_id)),
                    legal_actions: legal_actions(state, seat.seat_id),
                });
                send_to(tx, &msg);
            }
        }
    }
    if !spectators.is_empty() {
        let encoded = encode_msg(&ServerMsg::GameUpdate(GameUpdatePayload {
            version: state.version,
            events: events.to_vec(),
            state: redact_for(state, None),
            legal_actions: Vec::new(),
        }));
        for spec in spectators.values() {
            let _ = spec.tx.try_send(encoded.clone());
        }
    }
}

fn send_err(
    connections: &HashMap<String, OutboundTx>,
    session_token: &str,
    req_id: Option<String>,
    code: &str,
    message: &str,
) {
    if let Some(tx) = connections.get(session_token) {
        send_to(
            tx,
            &ServerMsg::Error(ErrorPayload {
                req_id,
                code: code.to_string(),
                message: message.to_string(),
            }),
        );
    }
}
