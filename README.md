# Pass Go

A 3D browser property-trading game built with a pure Rust rules engine (compiled natively for the authoritative WebSocket server and to WebAssembly for offline single-player) and a Three.js / React Three Fiber client.

## Features

- **2–6 players**, any mix of humans and AI bots (Easy, Medium, Hard).
- **Single-player offline mode** powered by WebAssembly inside a Web Worker with IndexedDB autosave and resume.
- **Authoritative multiplayer** over WebSockets with room codes, share links (`/r/ABCDEF`), spectator support, reconnection, and temporary bot takeover.
- **Full 3D table**: 40-tile Veridian Bay board, 8 animated original characters, rigged physics dice, rising houses and hotels, flipping 3D Fortune & Treasury cards, and responsive mobile landscape support.
- **One-command deployment** via Docker Compose and Caddy automatic HTTPS.

## Prerequisites

- Rust 1.86+ with `wasm32-unknown-unknown` target (`rustup target add wasm32-unknown-unknown`)
- `wasm-pack` and `binaryen` (`wasm-opt`)
- Node.js 22+ and `pnpm`
- Docker (for container builds and deployment)

## Quick Start

```bash
# Install frontend dependencies
cd web && pnpm install && cd ..
cd e2e && pnpm install && cd ..

# Generate TypeScript bindings, build WASM, and generate 3D assets
make types
make wasm
make assets

# Run Rust server + Vite dev server together
make dev
```

Open `http://localhost:5173`.

## Common Commands

| Command | Description |
| --- | --- |
| `make dev` | Start Rust server (`:8080`) and Vite dev server (`:5173`) |
| `make wasm` | Compile `crates/engine-wasm` to WebAssembly and run `wasm-opt -Oz` |
| `make types` | Export Rust types via `ts-rs` to `web/src/generated/` |
| `make assets` | Generate and optimize 3D `.glb` models into `web/public/assets/` |
| `make test` | Run Rust unit/integration/proptest suites and Web Vitest suite |
| `make test-e2e` | Run Playwright end-to-end and mobile emulation tests |
| `make lint` | Run `rustfmt`, `clippy -D warnings`, ESLint, and TypeScript check |
| `make docker` | Build the production multi-stage Docker image |

## Project Layout

- `crates/engine` — Pure deterministic rules engine (no I/O, no threads, no OS randomness)
- `crates/bots` — Seeded Easy / Medium / Hard bot strategies
- `crates/protocol` — WebSocket protocol enums + `ts-rs` exports
- `crates/engine-wasm` — `wasm-bindgen` bridge for the browser Web Worker
- `crates/server` — `axum` + `tokio` authoritative multiplayer server
- `web` — React 19 + Vite + Three.js (`@react-three/fiber`) client
- `assets-src` — Procedural 3D asset generator and credits
- `e2e` — Playwright end-to-end tests
- `deploy` — Multi-stage `Dockerfile`, `docker-compose.yml`, `Caddyfile`
- `docs` — `RULES.md`, `PROTOCOL.md`, `DEPLOY.md`, `DECISIONS.md`
