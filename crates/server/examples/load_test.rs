use futures_util::{SinkExt, StreamExt};
use pass_go_bots::BotDifficulty;
use pass_go_engine::{Action, GameConfig};
use pass_go_protocol::*;
use pass_go_server::build_app;
use pass_go_server::gateway::AppState;
use std::sync::Arc;
use std::time::{Duration, Instant};
use tokio::net::TcpListener;
use tokio::sync::{Barrier, Mutex, Semaphore};
use tokio_tungstenite::tungstenite::Message;

/// Load test matching BUILD_PLAN.md target:
/// 1,000 WebSocket connections across 200 rooms of bots; target p99 action->update < 50 ms.
#[tokio::main]
async fn main() {
    let room_count: usize = std::env::args()
        .nth(1)
        .and_then(|s| s.parse().ok())
        .unwrap_or(200);
    let sockets_per_room: usize = std::env::args()
        .nth(2)
        .and_then(|s| s.parse().ok())
        .unwrap_or(5);

    let state = AppState::new(vec![], room_count + 50, 60, 40);
    let app = build_app("web/dist", state);
    let listener = TcpListener::bind("127.0.0.1:0").await.unwrap();
    let addr = listener.local_addr().unwrap();
    let url = format!("ws://{addr}/ws");

    tokio::spawn(async move {
        axum::serve(listener, app).await.unwrap();
    });

    let latencies_us = Arc::new(Mutex::new(Vec::<u64>::with_capacity(room_count * 4)));
    let connect_sem = Arc::new(Semaphore::new(32));
    let ready_barrier = Arc::new(Barrier::new(room_count));
    let mut handles = Vec::with_capacity(room_count);

    let start = Instant::now();
    for r in 0..room_count {
        let url = url.clone();
        let latencies = Arc::clone(&latencies_us);
        let sem = Arc::clone(&connect_sem);
        let barrier = Arc::clone(&ready_barrier);
        handles.push(tokio::spawn(async move {
            let permit = sem.acquire().await.unwrap();
            let (mut host, _) = tokio_tungstenite::connect_async(&url).await.unwrap();
            drop(permit);
            let send = |msg: ClientMsg| {
                Message::Text(
                    serde_json::to_string(&Envelope { req_id: None, msg })
                        .unwrap()
                        .into(),
                )
            };

            host.send(send(ClientMsg::Hello(HelloPayload {
                name: format!("Host{r}"),
                character: Some("pip".into()),
                session_token: None,
            })))
            .await
            .unwrap();
            let _ = host.next().await;

            host.send(send(ClientMsg::RoomCreate(RoomCreatePayload {
                config: GameConfig::default(),
            })))
            .await
            .unwrap();
            let _ = host.next().await; // welcome
            let code = match host.next().await.unwrap().unwrap() {
                Message::Text(t) => match serde_json::from_str::<ServerMsg>(&t).unwrap() {
                    ServerMsg::RoomState(rs) => rs.code,
                    _ => panic!("expected room.state"),
                },
                _ => panic!("expected text"),
            };

            host.send(send(ClientMsg::RoomAddBot(RoomAddBotPayload {
                difficulty: BotDifficulty::Medium,
            })))
            .await
            .unwrap();
            let _ = host.next().await;

            host.send(send(ClientMsg::RoomStart)).await.unwrap();
            while let Some(Ok(Message::Text(t))) = host.next().await {
                if let Ok(ServerMsg::GameSnapshot(_)) = serde_json::from_str(&t) {
                    break;
                }
            }

            let mut peers = Vec::with_capacity(sockets_per_room.saturating_sub(1));
            for p in 1..sockets_per_room {
                let permit = sem.acquire().await.unwrap();
                let (mut ws, _) = tokio_tungstenite::connect_async(&url).await.unwrap();
                drop(permit);
                ws.send(send(ClientMsg::Hello(HelloPayload {
                    name: format!("Viewer{r}_{p}"),
                    character: None,
                    session_token: None,
                })))
                .await
                .unwrap();
                let _ = ws.next().await;
                ws.send(send(ClientMsg::RoomJoin(RoomJoinPayload {
                    code: code.clone(),
                })))
                .await
                .unwrap();
                peers.push(ws);
            }

            // Hold all 1,000 sockets open concurrently while measuring p99 latency
            barrier.wait().await;

            let t0 = Instant::now();
            host.send(send(ClientMsg::GameAction(GameActionPayload {
                action: Action::RollDice,
                expected_version: 0,
            })))
            .await
            .unwrap();

            while let Some(Ok(Message::Text(t))) =
                tokio::time::timeout(Duration::from_secs(5), host.next())
                    .await
                    .unwrap()
            {
                if let Ok(ServerMsg::GameUpdate(_)) = serde_json::from_str(&t) {
                    let us = t0.elapsed().as_micros() as u64;
                    latencies.lock().await.push(us);
                    break;
                }
            }

            drop(peers);
            let _ = host.close(None).await;
        }));
    }

    for h in handles {
        h.await.unwrap();
    }

    let mut lats = latencies_us.lock().await;
    lats.sort_unstable();
    let total_sockets = room_count * sockets_per_room;
    let p50 = lats[lats.len() / 2] as f64 / 1000.0;
    let p95 = lats[(lats.len() * 95) / 100] as f64 / 1000.0;
    let p99 = lats[((lats.len() * 99) / 100).min(lats.len() - 1)] as f64 / 1000.0;
    println!(
        "Load test ({total_sockets} sockets across {room_count} rooms) completed in {:.2}s | action->update p50={p50:.2}ms p95={p95:.2}ms p99={p99:.2}ms",
        start.elapsed().as_secs_f64()
    );
    assert!(p99 < 50.0, "FAILED: p99 {p99:.2}ms exceeded 50ms budget");
}
