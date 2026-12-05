#![forbid(unsafe_code)]

use pass_go_server::build_app;
use pass_go_server::gateway::AppState;
use std::io::{Read, Write};
use std::net::{SocketAddr, TcpStream};
use std::time::Duration;
use tracing_subscriber::{fmt, EnvFilter};

/// Lightweight self-contained HTTP healthcheck for distroless containers (no curl/wget needed).
fn run_healthcheck(port: u16) -> std::process::ExitCode {
    let addr = format!("127.0.0.1:{port}");
    let Ok(mut stream) = TcpStream::connect_timeout(
        &addr.parse().expect("valid loopback addr"),
        Duration::from_secs(2),
    ) else {
        return std::process::ExitCode::FAILURE;
    };
    let _ = stream.set_read_timeout(Some(Duration::from_secs(2)));
    let req =
        format!("GET /healthz HTTP/1.1\r\nHost: localhost:{port}\r\nConnection: close\r\n\r\n");
    if stream.write_all(req.as_bytes()).is_err() {
        return std::process::ExitCode::FAILURE;
    }
    let mut buf = [0u8; 64];
    let n = stream.read(&mut buf).unwrap_or(0);
    let head = std::str::from_utf8(&buf[..n]).unwrap_or("");
    if head.contains("200 OK") {
        std::process::ExitCode::SUCCESS
    } else {
        std::process::ExitCode::FAILURE
    }
}

#[tokio::main]
async fn main() -> std::process::ExitCode {
    let port: u16 = std::env::var("PORT")
        .ok()
        .and_then(|v| v.parse().ok())
        .unwrap_or(8080);

    if std::env::args().any(|a| a == "--healthcheck") {
        return run_healthcheck(port);
    }

    fmt()
        .with_env_filter(EnvFilter::try_from_default_env().unwrap_or_else(|_| "info".into()))
        .json()
        .init();

    let static_dir = std::env::var("STATIC_DIR").unwrap_or_else(|_| "web/dist".into());
    let max_rooms: usize = std::env::var("MAX_ROOMS")
        .ok()
        .and_then(|v| v.parse().ok())
        .unwrap_or(500);
    let seat_grace_secs: u64 = std::env::var("SEAT_GRACE_SECS")
        .ok()
        .and_then(|v| v.parse().ok())
        .unwrap_or(60);
    let bot_delay_ms: u64 = std::env::var("BOT_DELAY_MS")
        .ok()
        .and_then(|v| v.parse().ok())
        .unwrap_or(480);
    let allowed_origins: Vec<String> = std::env::var("ALLOWED_ORIGINS")
        .ok()
        .map(|raw| {
            raw.split(',')
                .map(|s| s.trim().to_string())
                .filter(|s| !s.is_empty())
                .collect()
        })
        .unwrap_or_default();

    let state = AppState::new(allowed_origins, max_rooms, seat_grace_secs, bot_delay_ms);
    let shutdown_state = state.clone();
    let app = build_app(&static_dir, state);
    let addr = SocketAddr::from(([0, 0, 0, 0], port));
    tracing::info!(%addr, %static_dir, max_rooms, seat_grace_secs, "starting pass-go-server");

    let listener = tokio::net::TcpListener::bind(addr)
        .await
        .expect("bind port");

    axum::serve(listener, app)
        .with_graceful_shutdown(async move {
            let ctrl_c = async {
                let _ = tokio::signal::ctrl_c().await;
            };
            #[cfg(unix)]
            let terminate = async {
                if let Ok(mut sig) =
                    tokio::signal::unix::signal(tokio::signal::unix::SignalKind::terminate())
                {
                    sig.recv().await;
                }
            };
            #[cfg(not(unix))]
            let terminate = std::future::pending::<()>();

            tokio::select! {
                _ = ctrl_c => {},
                _ = terminate => {},
            }
            tracing::info!("shutdown signal received, notifying active rooms");
            shutdown_state.notify_shutdown().await;
            tokio::time::sleep(Duration::from_millis(400)).await;
        })
        .await
        .expect("serve");

    std::process::ExitCode::SUCCESS
}
