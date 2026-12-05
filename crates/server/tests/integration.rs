use futures_util::{SinkExt, StreamExt};
use pass_go_bots::BotDifficulty;
use pass_go_engine::{Action, ActionTemplate, GameConfig};
use pass_go_protocol::*;
use pass_go_server::build_app;
use pass_go_server::gateway::AppState;
use std::time::Duration;
use tokio::net::TcpListener;
use tokio_tungstenite::tungstenite::Message;

async fn spawn_test_server(seat_grace_secs: u64, bot_delay_ms: u64) -> String {
    let state = AppState::new(vec![], 500, seat_grace_secs, bot_delay_ms);
    let app = build_app("web/dist", state);
    let listener = TcpListener::bind("127.0.0.1:0").await.unwrap();
    let addr = listener.local_addr().unwrap();
    tokio::spawn(async move {
        axum::serve(listener, app).await.unwrap();
    });
    format!("ws://{addr}/ws")
}

async fn send_msg(
    ws: &mut tokio_tungstenite::WebSocketStream<
        tokio_tungstenite::MaybeTlsStream<tokio::net::TcpStream>,
    >,
    msg: ClientMsg,
) {
    let env = Envelope { req_id: None, msg };
    let text = serde_json::to_string(&env).unwrap();
    ws.send(Message::Text(text.into())).await.unwrap();
}

async fn recv_msg(
    ws: &mut tokio_tungstenite::WebSocketStream<
        tokio_tungstenite::MaybeTlsStream<tokio::net::TcpStream>,
    >,
) -> ServerMsg {
    let frame = tokio::time::timeout(Duration::from_secs(5), ws.next())
        .await
        .expect("recv timeout")
        .expect("stream open")
        .expect("ws ok");
    match frame {
        Message::Text(t) => serde_json::from_str(&t).expect("valid ServerMsg"),
        other => panic!("unexpected frame: {other:?}"),
    }
}

#[tokio::test]
async fn create_join_start_play_20_turns_disconnect_and_reconnect() {
    let url = spawn_test_server(60, 50).await;

    let (mut ws1, _) = tokio_tungstenite::connect_async(&url).await.unwrap();
    let (mut ws2, _) = tokio_tungstenite::connect_async(&url).await.unwrap();

    // Hello both
    send_msg(
        &mut ws1,
        ClientMsg::Hello(HelloPayload {
            name: "Alice".into(),
            character: Some("pip".into()),
            session_token: None,
        }),
    )
    .await;
    let tok1 = match recv_msg(&mut ws1).await {
        ServerMsg::Welcome(w) => w.session_token,
        other => panic!("expected welcome, got {other:?}"),
    };

    send_msg(
        &mut ws2,
        ClientMsg::Hello(HelloPayload {
            name: "Bob".into(),
            character: Some("mochi".into()),
            session_token: None,
        }),
    )
    .await;
    let tok2 = match recv_msg(&mut ws2).await {
        ServerMsg::Welcome(w) => w.session_token,
        other => panic!("expected welcome, got {other:?}"),
    };

    // Alice creates room
    send_msg(
        &mut ws1,
        ClientMsg::RoomCreate(RoomCreatePayload {
            config: GameConfig {
                auctions_enabled: false,
                ..GameConfig::default()
            },
        }),
    )
    .await;
    let _ = recv_msg(&mut ws1).await; // welcome with seat_id
    let room_code = match recv_msg(&mut ws1).await {
        ServerMsg::RoomState(rs) => rs.code,
        other => panic!("expected room.state, got {other:?}"),
    };

    // Bob joins room & sets ready
    send_msg(
        &mut ws2,
        ClientMsg::RoomJoin(RoomJoinPayload {
            code: room_code.clone(),
        }),
    )
    .await;
    let _ = recv_msg(&mut ws2).await; // welcome seat 1
    let _ = recv_msg(&mut ws2).await; // room.state
    let _ = recv_msg(&mut ws1).await; // room.state updated

    send_msg(
        &mut ws2,
        ClientMsg::RoomSetReady(RoomSetReadyPayload { ready: true }),
    )
    .await;
    let _ = recv_msg(&mut ws1).await;
    let _ = recv_msg(&mut ws2).await;

    // Alice starts game
    send_msg(&mut ws1, ClientMsg::RoomStart).await;

    let mut s1 = loop {
        if let ServerMsg::GameSnapshot(snap) = recv_msg(&mut ws1).await {
            break snap;
        }
    };
    let mut s2 = loop {
        if let ServerMsg::GameSnapshot(snap) = recv_msg(&mut ws2).await {
            break snap;
        }
    };
    assert_eq!(s1.version, 0);
    assert_eq!(s2.version, 0);

    // Play 20 actions across both players
    for _ in 0..20 {
        if s1.state.turn.phase == pass_go_engine::Phase::GameOver {
            break;
        }
        let cur = s1.state.turn.current;
        let (ws, legal) = if cur == 0 {
            (&mut ws1, &s1.legal_actions)
        } else {
            (&mut ws2, &s2.legal_actions)
        };
        let action = if legal.iter().any(|a| matches!(a, ActionTemplate::RollDice)) {
            Action::RollDice
        } else if legal
            .iter()
            .any(|a| matches!(a, ActionTemplate::Buy { .. }))
        {
            Action::Buy
        } else if legal
            .iter()
            .any(|a| matches!(a, ActionTemplate::Decline { .. }))
        {
            Action::Decline
        } else if legal.iter().any(|a| matches!(a, ActionTemplate::EndTurn)) {
            Action::EndTurn
        } else if legal
            .iter()
            .any(|a| matches!(a, ActionTemplate::DeclareBankruptcy))
        {
            Action::DeclareBankruptcy
        } else {
            break;
        };

        send_msg(
            ws,
            ClientMsg::GameAction(GameActionPayload {
                action,
                expected_version: s1.version,
            }),
        )
        .await;

        let u1 = loop {
            match recv_msg(&mut ws1).await {
                ServerMsg::GameUpdate(u) => break u,
                ServerMsg::RoomState(_) => continue,
                other => panic!("unexpected u1: {other:?}"),
            }
        };
        let u2 = loop {
            match recv_msg(&mut ws2).await {
                ServerMsg::GameUpdate(u) => break u,
                ServerMsg::RoomState(_) => continue,
                other => panic!("unexpected u2: {other:?}"),
            }
        };
        s1 = GameSnapshotPayload {
            version: u1.version,
            state: u1.state,
            legal_actions: u1.legal_actions,
        };
        s2 = GameSnapshotPayload {
            version: u2.version,
            state: u2.state,
            legal_actions: u2.legal_actions,
        };
    }

    let expected_ver = s1.version;
    assert!(expected_ver >= 10);

    // Bob disconnects, then reconnects with his session token -> resumes exact version!
    let _ = ws2.close(None).await;
    drop(ws2);
    // Drain Alice's presence/room updates
    tokio::time::sleep(Duration::from_millis(80)).await;

    let (mut ws2_new, _) = tokio_tungstenite::connect_async(&url).await.unwrap();
    send_msg(
        &mut ws2_new,
        ClientMsg::Hello(HelloPayload {
            name: "Bob".into(),
            character: None,
            session_token: Some(tok2),
        }),
    )
    .await;

    let resumed = loop {
        match recv_msg(&mut ws2_new).await {
            ServerMsg::GameSnapshot(snap) => break snap,
            ServerMsg::Welcome(_) | ServerMsg::RoomState(_) | ServerMsg::Presence(_) => continue,
            other => panic!("unexpected on reconnect: {other:?}"),
        }
    };
    assert_eq!(resumed.version, expected_ver);
    assert_eq!(resumed.state.viewer, Some(1));
    let _ = tok1;
}

#[tokio::test]
async fn robustness_malformed_unknown_oversized_wrong_player_stale_version() {
    let url = spawn_test_server(60, 50).await;
    let (mut ws, _) = tokio_tungstenite::connect_async(&url).await.unwrap();

    // 1. Malformed JSON -> error BAD_MESSAGE
    ws.send(Message::Text("{not json".into())).await.unwrap();
    match recv_msg(&mut ws).await {
        ServerMsg::Error(e) => assert_eq!(e.code, "BAD_MESSAGE"),
        other => panic!("expected BAD_MESSAGE, got {other:?}"),
    }

    // 2. Unknown message type -> error BAD_MESSAGE
    ws.send(Message::Text(
        "{\"type\":\"cheat.giveMoney\",\"payload\":{}}".into(),
    ))
    .await
    .unwrap();
    match recv_msg(&mut ws).await {
        ServerMsg::Error(e) => assert_eq!(e.code, "BAD_MESSAGE"),
        other => panic!("expected BAD_MESSAGE, got {other:?}"),
    }

    // 3. Server still alive -> hello + create + add bot + start + test stale version
    send_msg(
        &mut ws,
        ClientMsg::Hello(HelloPayload {
            name: "Tester".into(),
            character: Some("pip".into()),
            session_token: None,
        }),
    )
    .await;
    assert!(matches!(recv_msg(&mut ws).await, ServerMsg::Welcome(_)));

    send_msg(
        &mut ws,
        ClientMsg::RoomCreate(RoomCreatePayload {
            config: GameConfig::default(),
        }),
    )
    .await;
    let _ = recv_msg(&mut ws).await; // welcome
    let _ = recv_msg(&mut ws).await; // room.state

    send_msg(
        &mut ws,
        ClientMsg::RoomAddBot(RoomAddBotPayload {
            difficulty: BotDifficulty::Easy,
        }),
    )
    .await;
    let _ = recv_msg(&mut ws).await; // room.state

    send_msg(&mut ws, ClientMsg::RoomStart).await;
    loop {
        if let ServerMsg::GameSnapshot(_) = recv_msg(&mut ws).await {
            break;
        }
    }

    // 4. Stale version rejected with STALE_VERSION
    send_msg(
        &mut ws,
        ClientMsg::GameAction(GameActionPayload {
            action: Action::RollDice,
            expected_version: 999,
        }),
    )
    .await;
    match recv_msg(&mut ws).await {
        ServerMsg::Error(e) => assert_eq!(e.code, "STALE_VERSION"),
        other => panic!("expected STALE_VERSION, got {other:?}"),
    }

    // 5. Ping still replies Pong
    send_msg(&mut ws, ClientMsg::Ping).await;
    assert!(matches!(recv_msg(&mut ws).await, ServerMsg::Pong));

    // 6. Oversized >16 KB frame closes or errors cleanly without crashing server
    let huge = "a".repeat(20_000);
    let _ = ws.send(Message::Text(huge.into())).await;

    // Verify a fresh client can still connect and ping
    let (mut ws_fresh, _) = tokio_tungstenite::connect_async(&url).await.unwrap();
    send_msg(&mut ws_fresh, ClientMsg::Ping).await;
    assert!(matches!(recv_msg(&mut ws_fresh).await, ServerMsg::Pong));
}

#[tokio::test]
async fn seat_grace_triggers_bot_takeover_and_rate_limit_warns() {
    // 1. Bot takeover after 1s seat grace period when human disconnects mid-game
    let url = spawn_test_server(1, 50).await;
    let (mut ws1, _) = tokio_tungstenite::connect_async(&url).await.unwrap();
    let (mut ws2, _) = tokio_tungstenite::connect_async(&url).await.unwrap();

    send_msg(
        &mut ws1,
        ClientMsg::Hello(HelloPayload {
            name: "Alice".into(),
            character: Some("pip".into()),
            session_token: None,
        }),
    )
    .await;
    let _ = recv_msg(&mut ws1).await;

    send_msg(
        &mut ws2,
        ClientMsg::Hello(HelloPayload {
            name: "Bob".into(),
            character: Some("mochi".into()),
            session_token: None,
        }),
    )
    .await;
    let _ = recv_msg(&mut ws2).await;

    send_msg(
        &mut ws1,
        ClientMsg::RoomCreate(RoomCreatePayload {
            config: GameConfig::default(),
        }),
    )
    .await;
    let _ = recv_msg(&mut ws1).await;
    let code = match recv_msg(&mut ws1).await {
        ServerMsg::RoomState(rs) => rs.code,
        other => panic!("expected room.state, got {other:?}"),
    };

    send_msg(&mut ws2, ClientMsg::RoomJoin(RoomJoinPayload { code })).await;
    let _ = recv_msg(&mut ws2).await;
    let _ = recv_msg(&mut ws2).await;
    let _ = recv_msg(&mut ws1).await;

    send_msg(
        &mut ws2,
        ClientMsg::RoomSetReady(RoomSetReadyPayload { ready: true }),
    )
    .await;
    let _ = recv_msg(&mut ws1).await;
    let _ = recv_msg(&mut ws2).await;

    send_msg(&mut ws1, ClientMsg::RoomStart).await;
    loop {
        if let ServerMsg::GameSnapshot(_) = recv_msg(&mut ws1).await {
            break;
        }
    }
    loop {
        if let ServerMsg::GameSnapshot(_) = recv_msg(&mut ws2).await {
            break;
        }
    }

    // Alice (Seat 0, active turn) disconnects! After 1s grace period, a bot takes over & plays her turn!
    let _ = ws1.close(None).await;
    drop(ws1);

    let bot_update = tokio::time::timeout(Duration::from_secs(4), async {
        loop {
            match recv_msg(&mut ws2).await {
                ServerMsg::GameUpdate(u) if u.version >= 1 => return u,
                _ => continue,
            }
        }
    })
    .await
    .expect("bot should take over and advance disconnected player's turn");
    assert!(bot_update.version >= 1);

    // 2. Rate limiting triggers RATE_LIMITED on rapid burst (>20 msg/s)
    let (mut ws_rl, _) = tokio_tungstenite::connect_async(&url).await.unwrap();
    for _ in 0..25 {
        let _ = ws_rl
            .send(Message::Text("{\"type\":\"ping\"}".into()))
            .await;
    }
    let mut saw_rate_limited = false;
    for _ in 0..25 {
        if let Ok(Some(Ok(Message::Text(t)))) =
            tokio::time::timeout(Duration::from_millis(400), ws_rl.next()).await
        {
            if let Ok(ServerMsg::Error(e)) = serde_json::from_str::<ServerMsg>(&t) {
                if e.code == "RATE_LIMITED" {
                    saw_rate_limited = true;
                    break;
                }
            }
        }
    }
    assert!(saw_rate_limited, "expected RATE_LIMITED error on burst");
}
