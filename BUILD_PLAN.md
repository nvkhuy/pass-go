# Pass Go — Browser Property-Trading Game: Build Plan

Last updated: Dec 5, 2026

## Overview

Pass Go is a browser game based on classic property-trading rules. It has a 3D board and 3D characters built with Three.js, real-time multiplayer over WebSockets, and single player against bots. One Rust rules engine drives both modes: it runs natively on the server and as WebAssembly in the browser. Everything ships as Docker images, ready for a VPS.

**Goals**

- 2–6 players per game, any mix of humans and bots.
- A fully 3D table: animated characters as player tokens, physics dice, and buildings that rise on the tiles.
- Multiplayer through a room code or share link. No account needed.
- Single player runs entirely in the browser and works offline after the first load.
- The server is authoritative in multiplayer, so clients cannot cheat on money, dice or moves.
- Players can drop and rejoin a game in progress without losing their seat.
- Full mobile web support, always in landscape on phones. 60 fps on a mid-range laptop, 30 fps or better on a recent mid-range phone.
- One `docker compose up -d` deploys the game to a VPS with HTTPS.

**Non-goals for v1**

- User accounts, friends, leaderboards or ranked play.
- Native mobile apps.
- Voice or video.
- A 2D fallback for browsers without WebGL 2. They get a clear "not supported" screen instead.
- More than one server instance. Horizontal scaling is designed for but not built.

**Trademark rule**

Do not use any of the following in code, UI or assets: the word "Monopoly", Hasbro's property names, card titles, mascot, board art, colour layout, or the classic token shapes (top hat, race car, dog, thimble and so on). Game mechanics and rent numbers are fine. Names, characters, models and art must be original or CC0. Use "Fortune" and "Treasury" for the two card decks.

**Instructions for the implementing agent**

1. Build the milestones in order. Do not start the next one until every acceptance item of the current one passes.
2. Keep the engine pure: no I/O, no clock, no threads, no OS randomness, and no dependency on the server or client. It must compile both natively and to `wasm32-unknown-unknown`.
3. For each rule, write the engine tests first, then the code.
4. Where this plan sets a default, use it. Raise only the items listed under Open questions with the owner.
5. Keep a `docs/DECISIONS.md` log. Record every place you depart from this plan and why.

## Tech stack and repo layout

The backend is Rust. The game engine is a Rust crate that runs natively on the server and as WebAssembly (WASM) in the browser, so the rules exist exactly once. The client is TypeScript, with Three.js through React Three Fiber.

**Why Rust for the backend**

- **One engine for both modes.** Single player needs the rules in the browser. Go or Node would mean either two engines in two languages, or a heavy WASM build. Rust compiles to a small WASM module, with a target of 300 KB gzipped or less.
- **Cheap to run.** No garbage-collector pauses, low memory per room, and one static binary in a tiny container. That suits a small VPS.
- **Many connections on few cores.** tokio handles thousands of mostly idle WebSockets easily.
- **Types end to end.** `ts-rs` generates the client's TypeScript types from the Rust structs, so client and server cannot drift.

A turn-based game puts little CPU load on any stack. The real win is one rules engine and a server that costs little to host.

| Layer | Choice | Why |
| --- | --- | --- |
| Engine and bots | Rust crates, no I/O, `serde` | Compile natively and to WASM unchanged |
| WASM bridge | `wasm-bindgen` + `wasm-pack` | Exposes engine and bots to the browser's Web Worker |
| Server | Rust: `axum` + `tokio` (axum's built-in WebSocket) | Async, fast, one small binary |
| Wire format | JSON via `serde_json`, tagged enums | Easy to debug; MessagePack later if ever needed |
| Shared types | `ts-rs` generates TS from Rust | Client and server types never drift |
| Client app | React 19 + Vite + TypeScript + Zustand | Menus, HUD and state around the 3D canvas |
| 3D rendering | three.js via `@react-three/fiber` + `@react-three/drei` | Declarative scene that shares React state |
| Dice physics | `@react-three/rapier` | Real-feeling throws; results still come from the engine |
| Animation | `@react-spring/three` + glTF clips via `AnimationMixer` | Token hops, camera moves, character actions |
| 3D assets | glTF/GLB, compressed with `gltf-transform` (Meshopt + KTX2) | Small downloads, fast GPU upload |
| HUD styling | Tailwind CSS | 2D overlay panels and modals |
| Rust tests | `cargo test` + `proptest` + `criterion` | Rules, invariants, benchmarks |
| JS tests | Vitest + Playwright | Client logic and end-to-end runs |
| Lint | `rustfmt` + `clippy -D warnings`; ESLint + Prettier | Standard |
| CI | GitHub Actions | Lint, test, build the Docker image, push it to GHCR |
| Runtime | Docker + Docker Compose + Caddy | One command on the VPS, automatic HTTPS |

```
pass-go/
├─ Cargo.toml              # Rust workspace
├─ crates/
│  ├─ engine/              # pure rules: state, actions, reducer, board + card data, RNG
│  ├─ bots/                # bot strategies; depends only on engine
│  ├─ protocol/            # WS message enums (serde) + ts-rs exports
│  ├─ engine-wasm/         # wasm-bindgen wrapper around engine + bots
│  └─ server/              # axum + tokio: gateway, rooms, sessions, timers, static files
├─ web/                    # Vite + React + React Three Fiber client
│  ├─ src/scene/           # 3D: board, tiles, characters, dice, buildings, camera, lights
│  ├─ src/hud/             # 2D overlay: panels, action bar, modals, log, chat
│  ├─ src/net/             # GameTransport, WsTransport, LocalTransport
│  ├─ src/worker/          # Web Worker that loads engine-wasm
│  ├─ src/generated/       # ts-rs output (never edit by hand)
│  └─ public/assets/       # compressed .glb models, KTX2 textures, audio
├─ assets-src/             # source .blend files, CREDITS.md, export script
├─ e2e/                    # Playwright tests
├─ deploy/                 # Dockerfile, docker-compose.yml, Caddyfile, .env.example
├─ docs/                   # DECISIONS.md, RULES.md, PROTOCOL.md, DEPLOY.md
└─ Makefile                # dev, test, wasm, types, assets, docker
```

Dependency direction: `engine` ← `bots` ← `engine-wasm` and `server`; `protocol` ← `server`. The web app uses the `engine-wasm` package and the generated types. The engine depends on no other crate in the repo.

## Architecture

The server holds the only true game state. Clients send intents and draw what the server tells them. Single player plugs the same engine into the browser behind the same interface.

```mermaid
flowchart LR
  subgraph Browser["Browser (client)"]
    direction TB
    UI["<b>React UI + 3D scene (R3F)</b><br/>Animates events in 3D, then shows the state"]
    GT["<b>GameTransport interface</b><br/>send(intent) · onMessage(cb)"]
    LT["<b>LocalTransport</b><br/>Web Worker runs WASM engine + bots<br/>Single player"]
    WT["<b>WsTransport</b><br/>Socket to server<br/>Multiplayer"]
    UI --> GT
    GT --> LT
    GT --> WT
  end
  subgraph Server["Server (Rust, authoritative)"]
    direction TB
    GW["<b>WS gateway (axum)</b><br/>serde parsing · sessions · rate limits"]
    RM["<b>Room manager</b><br/>Room codes · create · cleanup"]
    RT["<b>Room task (one tokio actor per game)</b><br/>Action queue + version check<br/>engine::apply → redacted updates<br/>Turn and auction timers<br/>Bot runner for bot seats"]
    GW --> RM --> RT
  end
  WT <-->|"JSON over /ws"| GW
  SH[["<b>Shared Rust crates</b><br/>engine · bots · protocol<br/>native on the server, WASM in the browser"]]
  LT -.->|uses| SH
  RT -.->|uses| SH
  classDef accent fill:#e7f1fb,stroke:#2f6fdb,stroke-width:2px,color:#111
  classDef shared fill:#f0efec,stroke:#888,color:#111
  class RT accent
  class SH shared
```

In multiplayer, game state changes only in the highlighted Room. Single player swaps WsTransport for LocalTransport, and nothing above the transport changes.

**Core pieces**

- **Engine (Rust crate).** `apply(state, action) → (state, events)` is a pure reducer. It also exposes `validate`, `legal_actions` and `redact_for`. Everything else wraps it.
- **Room (server).** One tokio task per game, run as an actor. It owns the engine state and receives commands on an `mpsc` channel. Only that task touches the state, so there are no locks and no races. It also owns the turn and auction timers and broadcasts updates to its players' sockets.
- **Room manager.** A `DashMap<RoomCode, RoomHandle>`. It creates rooms and drops a room 10 minutes after its last human leaves.
- **WS gateway.** The axum WebSocket handler, with one read task and one write task per socket. It deserialises each frame into the `ClientMsg` enum, applies size and rate limits, and forwards the message to the room's channel.
- **Bot runner.** Lives inside the room task. When a bot seat must act, it calls the bots crate after a short think delay. It also takes over for a human who stays disconnected past the grace period.
- **Client transport.** The UI only knows the `GameTransport` interface: `send(intent)` and `onMessage(cb)`.
  - `WsTransport` talks to the server.
  - `LocalTransport` runs `engine-wasm` and the bots in a Web Worker, so single player needs no server.
- **Client store and 3D scene.** Zustand holds the latest snapshot plus an event queue. The Three.js scene plays the events as animations, then shows the snapshot.

**Request flow in multiplayer**

1. The player clicks "Roll". The client sends `game.action { action: ROLL_DICE, expectedVersion }`.
2. The gateway deserialises the frame and sends it to the room's channel.
3. The room task checks that the version matches, that it is that player's turn and that the action is legal. If not, it replies `error` to that client only.
4. The room task runs `engine::apply`, bumps `version` and keeps the new state.
5. The room broadcasts `game.update { version, events, state }` to each client, redacted for that player.
6. If the next decision belongs to a bot, the room schedules the bot's action after a short think delay.

## Game rules spec

The engine uses the standard rules, with the classic economic values stored in `crates/engine/data/board.ron`. Every number below is a default config value, not hard-coded. Write the full rules in `docs/RULES.md` as you implement them.

**Board**

- 40 tiles: GO, 22 streets in 8 colour groups (2, 3, 3, 3, 3, 3, 3, 2), 4 stations, 2 utilities, 3 Fortune and 3 Treasury card tiles, 2 tax tiles, Jail/Just Visiting, Free Parking and Go To Jail.
- Each street has a price, a mortgage value, a house cost and 6 rent levels (base, 1–4 houses, hotel). Use the classic values. Give each tile an original name, for example the districts of a made-up city.

**Turn flow**

- Each player starts with $1,500. Passing or landing on GO pays $200.
- Roll 2d6 and move. Doubles give another roll. A third double in one turn sends the player to Jail.
- Landing on an unowned buyable tile: buy at list price, or decline. Declining starts an auction open to all players, including the one who declined. Bids start at $1 and the minimum raise is $1. Each player has a 10 s bid timer, and the last bid standing wins.
- Landing on an owned tile: pay rent, unless the tile is mortgaged or owned by the player.
- Before rolling and after moving, the player may build, sell, mortgage, unmortgage and trade. Then they end the turn.

**Rent**

- Streets: base rent, doubled when the owner holds the whole colour group and the street has no houses. With houses, use the house rent level.
- Stations: $25, $50, $100 or $200 for 1–4 owned.
- Utilities: 4× the dice total if one is owned, 10× if both.
- Card-driven moves ("go to the nearest station, pay double") follow the card text.

**Building**

- Only on a full colour group with no mortgaged street in it.
- Even-build rule: houses within a group may differ by at most 1, for both building and selling.
- A hotel needs 4 houses on every street of the group. Building it returns the 4 houses to the bank.
- The bank holds 32 houses and 12 hotels. When houses run short and several players want them, auction them.
- Buildings sell back at half their cost.

**Mortgages**

- Mortgage value is half the price. Unmortgaging costs that value plus 10%.
- A street with buildings in its group cannot be mortgaged until the buildings are sold.
- A mortgaged property received in a trade pays the 10% at once. The new owner may unmortgage it now or later; if later, they pay the 10% again.

**Jail**

- A player is sent to Jail by the Go To Jail tile, a card or three doubles. They do not pass GO.
- To leave, on any of the next 3 turns: pay $50 before rolling, use a Get Out of Jail Free card, or roll doubles. A player who rolls doubles moves by that roll but does not roll again.
- If the third roll in Jail fails, the player pays $50 and moves.
- A player in Jail still collects rent, builds and trades.

**Cards**

- The Fortune and Treasury decks have 16 cards each, defined as data, with original wording.
- Card effects: move to tile, move N back, collect, pay, pay each player, collect from each player, repairs ($ per house and per hotel), go to Jail, Get Out of Jail Free (held until used or traded), nearest station, nearest utility.
- Shuffle each deck at game start with the seeded RNG. A drawn card goes to the bottom of the deck. A held Jail card leaves the deck until used.

**Trades**

- A player can trade with any other player at any time, except during an auction or another player's debt step.
- An offer can include cash, properties without buildings and Jail cards, on either side.
- The receiving player accepts, rejects or makes a counter-offer. The sender can cancel. Only one open offer per pair of players at a time.

**Debt and bankruptcy**

- If a player owes more cash than they have, the game enters a debt step. They must raise cash by selling buildings, mortgaging or trading, or declare bankruptcy.
- A player who goes bankrupt to another player gives all their assets to that player, who pays the 10% on mortgaged properties. A player who goes bankrupt to the bank has their properties auctioned and their buildings returned to the bank.
- The game ends when one player is left. Optionally, it ends at a turn or time limit, and the highest net worth wins: cash + property prices (mortgaged at half) + building cost.

**House rules (lobby toggles)**

| Toggle | Default |
| --- | --- |
| Starting cash | $1,500 |
| Free Parking jackpot (taxes and fees go to the pot) | Off |
| $400 for landing exactly on GO | Off |
| Auctions when a purchase is declined | On |
| Even-build rule | On |
| No rent collected while in Jail | Off |
| Turn timer | 60 s, then auto end turn |
| Game limit | None, or 30/60/90 min |

## Engine design

The engine is a deterministic state machine. Given the same seed and the same list of actions, it always produces the same game. That makes testing, replays and bug reports trivial.

**Public API (`crates/engine`)**

```rust
pub fn create_game(config: GameConfig, players: Vec<PlayerInit>, seed: u64) -> GameState;
pub fn validate(state: &GameState, player: PlayerId, action: &Action) -> Result<(), RuleError>;
pub fn apply(state: &GameState, player: PlayerId, action: &Action)
    -> Result<(GameState, Vec<GameEvent>), RuleError>;
pub fn legal_actions(state: &GameState, player: PlayerId) -> Vec<ActionTemplate>; // drives UI buttons + bots
pub fn redact_for(state: &GameState, viewer: Option<PlayerId>) -> PublicGameState;  // hides deck order + RNG
pub fn net_worth(state: &GameState, player: PlayerId) -> i64;
```

`apply` returns a new state and never mutates its input. The state is a few KB, so cloning is cheap. `engine-wasm` exposes the same functions to JavaScript through `wasm-bindgen` and `serde-wasm-bindgen`.

**State model (shape, not final code)**

```rust
#[derive(Clone, Serialize, Deserialize, TS)]
pub struct GameState {
    pub id: GameId, pub version: u64, pub config: GameConfig,
    pub players: Vec<Player>,     // id, name, character, is_bot, cash, position, jail, jail_cards, bankrupt, connected
    pub tiles: [TileState; 40],   // owner: Option<PlayerId>, buildings: u8 (5 = hotel), mortgaged: bool
    pub bank: Bank,               // houses: u8 (32), hotels: u8 (12), free_parking_pot: i64
    pub decks: Decks,             // fortune / treasury: order Vec<CardId>, held_by
    pub turn: Turn,               // current, phase: Phase, doubles_this_turn, last_roll, number
    pub pending: Option<Pending>, // BuyOrAuction | Auction | Debt | HouseShortageAuction
    pub trades: Vec<TradeOffer>,
    pub rng: Rng,                 // seeded xoshiro256** state, serialisable
    pub winner: Option<PlayerId>,
}
```

Money is `i64` in whole dollars. `Player.character` is the id of the 3D character the player picked.

**Turn phases (`Phase`)**

`PRE_ROLL` → `ROLLING` → `RESOLVING_TILE` → (`BUY_DECISION` | `AUCTION` | `DEBT`) → `POST_ROLL` → the next player's `PRE_ROLL`. On doubles, `POST_ROLL` goes back to `PRE_ROLL` for the same player. `IN_JAIL_PRE_ROLL` replaces `PRE_ROLL` for a jailed player. `GAME_OVER` ends the game. The diagram below shows the full flow.

```mermaid
flowchart TB
  PRE([PRE_ROLL]) --> ROLL([ROLLING])
  JAIL([IN_JAIL_PRE_ROLL]) -->|"fine, card or doubles"| ROLL
  ROLL --> RES([RESOLVING_TILE])
  RES -->|"unowned tile"| BUY([BUY_DECISION])
  RES -->|"can't pay"| DEBT([DEBT])
  BUY -->|decline| AUC([AUCTION])
  RES -->|"nothing to decide"| POST([POST_ROLL])
  BUY -->|buy| POST
  AUC -->|"auction won"| POST
  DEBT -->|"debt cleared"| POST
  DEBT -->|"bankrupt, 1 player left"| OVER([GAME_OVER])
  POST -.->|"END_TURN or doubles"| PRE
  POST -.->|"END_TURN, next player in Jail"| JAIL
  classDef accent fill:#e7f1fb,stroke:#2f6fdb,stroke-width:2px,color:#111
  classDef decision fill:#f9eeda,stroke:#b7791f,color:#111
  class POST accent
  class BUY,AUC,DEBT decision
```

Amber steps are decisions that wait for a player. Dashed arrows start the next turn.

A third double sends the player to Jail and ends the turn at once. Building, mortgaging and trades happen inside PRE\_ROLL and POST\_ROLL without changing the phase.

**Actions**

| Action | Who may send it | When |
| --- | --- | --- |
| `ROLL_DICE` | Current player | `PRE_ROLL` or `IN_JAIL_PRE_ROLL` |
| `BUY` / `DECLINE` | Current player | `BUY_DECISION` |
| `BID { amount }` / `PASS_AUCTION` | Any player in the auction | `AUCTION` |
| `BUILD { tile }` / `SELL_BUILDING { tile }` | Owner | Own turn outside `ROLLING`, or in own `DEBT` |
| `MORTGAGE { tile }` / `UNMORTGAGE { tile }` | Owner | Same as building |
| `PAY_JAIL_FINE` / `USE_JAIL_CARD` | Jailed current player | `IN_JAIL_PRE_ROLL` |
| `PROPOSE_TRADE` / `ACCEPT_TRADE` / `REJECT_TRADE` / `CANCEL_TRADE` / `COUNTER_TRADE` | Players in the trade | Any time except auction and others' debt |
| `END_TURN` | Current player | `POST_ROLL`, with no unresolved debt |
| `DECLARE_BANKRUPTCY` | Player in debt | `DEBT` |
| `TIMEOUT`, `PLAYER_LEFT` | System only (server or worker) | Any |

`Action` is a Rust enum serialised with `#[serde(tag = "type", rename_all = "SCREAMING_SNAKE_CASE")]`, so it appears on the wire exactly as named in the table.

**Events (for animation and the game log)**

`DiceRolled`, `TokenMoved { from, to, path }`, `PassedGo`, `RentPaid`, `TaxPaid`, `CardDrawn { deck, cardId }`, `SentToJail`, `LeftJail`, `PropertyBought`, `AuctionStarted`, `BidPlaced`, `AuctionWon`, `BuildingBuilt`, `BuildingSold`, `Mortgaged`, `Unmortgaged`, `TradeProposed`, `TradeCompleted`, `DebtStarted`, `PlayerBankrupt`, `GameOver`.

**Rules for the engine code**

- All randomness comes from `state.rng`. Clients never see the RNG state or deck order.
- Money moves only through a single `transfer(from, to, amount)` function, where from and to are a player, the bank or the pot. This makes money conservation testable.
- Board, cards and rent tables are data files (`crates/engine/data/*.ron`), embedded with `include_str!`. No tile-specific `if` branches in the logic.
- Every rule failure is a `RuleError` variant with a stable code, e.g. `NOT_YOUR_TURN`, `INSUFFICIENT_FUNDS` or `UNEVEN_BUILD`, which the UI can translate.
- No `unsafe`, and no panics on any input: a bad action returns `Err`.
- Speed targets, checked with `criterion`: `apply` under 10 µs, and a full bot-vs-bot game under 5 ms natively.

## WebSocket protocol

Messages are JSON text frames over one WebSocket at `/ws`. Each is a tagged enum with a `type`, an optional `reqId` for matching replies, and a `payload`. After every change the server sends the full redacted state, never diffs. Game state is a few KB, so diffs can wait.

```rust
#[derive(Serialize, Deserialize, TS)]
pub struct Envelope<M> {
    #[serde(rename = "reqId")] pub req_id: Option<String>,
    #[serde(flatten)] pub msg: M,
}

#[derive(Deserialize, TS)]
#[serde(tag = "type", content = "payload", rename_all_fields = "camelCase")]
pub enum ClientMsg {
    #[serde(rename = "hello")]       Hello { name: String, session_token: Option<String> },
    #[serde(rename = "room.create")] RoomCreate { config: GameConfig },
    #[serde(rename = "game.action")] GameAction { action: Action, expected_version: u64 },
    // ... one variant per row in the table below; ServerMsg mirrors the second table
}
```

All message types live in `crates/protocol`. `ts-rs` exports them to `web/src/generated`, so the client gets exact types. Any frame that fails to deserialise gets `error { code: BAD_MESSAGE }` and is dropped.

**Client → server**

| Type | Payload | Notes |
| --- | --- | --- |
| `hello` | `{ name, sessionToken? }` | First message. A known token resumes the old session and seat. |
| `room.create` | `{ config: GameConfig }` | Sender becomes host. Server returns a 6-letter room code. |
| `room.join` | `{ code }` | Join as a player if there is a free seat, otherwise as a spectator. |
| `room.leave` | `{}` |  |
| `room.setReady` | `{ ready }` |  |
| `room.addBot` / `room.removeBot` | `{ difficulty }` / `{ seatId }` | Host only. |
| `room.updateConfig` | `{ config }` | Host only, lobby only. |
| `room.kick` | `{ playerId }` | Host only, lobby only. |
| `room.start` | `{}` | Host only. Needs ≥2 seats and all humans ready. |
| `game.action` | `{ action, expectedVersion }` | Rejected with `STALE_VERSION` if the version does not match. |
| `chat.send` | `{ text }` | At most 200 characters. |
| `ping` | `{}` | Every 25 s. |

**Server → client**

| Type | Payload | Notes |
| --- | --- | --- |
| `welcome` | `{ sessionToken, playerId }` | The client stores the token in `localStorage`. |
| `room.state` | `{ code, hostId, seats, config, status }` | Sent on every lobby change. |
| `game.update` | `{ version, events, state }` | `state` comes from `redactFor(state, playerId)`. |
| `game.snapshot` | `{ version, state }` | On join, resume or after a version gap. No events. |
| `error` | `{ reqId?, code, message }` | Only to the sender. |
| `chat.msg` | `{ from, text, at }` |  |
| `presence` | `{ playerId, connected }` |  |
| `pong` | `{}` |  |

**Reconnects and sync**

- The client keeps `lastVersion`. On reconnect it sends `hello` with its token. The server answers `welcome`, then `room.state`, then `game.snapshot`.
- If an incoming `game.update.version` is not `lastVersion + 1`, the client drops its event queue and asks for a `game.snapshot`.
- A disconnected human keeps their seat for 60 s. After that, a bot plays the seat until the human returns. Show a "Bot is playing for you" banner.
- The client reconnects with exponential backoff: 0.5 s, 1 s, 2 s, 4 s, then every 8 s, with jitter.
- `docs/PROTOCOL.md` documents every message; keep it in step with the protocol crate.

## Single player and bots

Single player is the same game with a different transport. `LocalTransport` loads `engine-wasm` in a Web Worker, runs the engine and bots there, and sends the same `game.update` messages the server would. The UI cannot tell the two modes apart.

**Local mode**

- The worker holds the state, calls `apply` through WASM, and drives bot turns and timers. The main thread only renders, so bot thinking never drops 3D frames.
- After every action the game autosaves to IndexedDB: seed, config and action log, so it can be replayed. The home screen shows "Resume game".
- Bot think time is 400–900 ms so turns feel natural. A "Fast bots" toggle removes the delay and shortens animations.
- A service worker caches the app, the WASM file and the 3D assets, so single player works offline after the first visit.
- Optional, after M5: hot-seat mode, where several humans share one screen.

**Bot interface (`crates/bots`)**

```rust
pub trait BotStrategy {
    fn decide(&self, view: &PublicGameState, me: PlayerId, legal: &[ActionTemplate]) -> Action;
    fn respond_to_trade(&self, view: &PublicGameState, me: PlayerId, offer: &TradeOffer) -> TradeReply;
}
```

Bots see only the redacted state, so they cannot cheat. The same Rust code runs natively in the server's room task and as WASM in the browser worker. Each bot has its own seeded RNG, so its choices replay exactly.

**Difficulty levels**

| Level | Buying | Building and cash | Auctions | Trades |
| --- | --- | --- | --- | --- |
| Easy | Buys if cash after purchase ≥ $200 | Builds at random when it has spare cash | Bids up to 80% of price | Accepts only clearly lopsided offers in its favour |
| Medium | Weighs set completion, blocking others and a cash reserve of about $150 + max rent it could face | Builds evenly on its best complete group; mortgages the least valuable property first | Bids up to the property's value to it, which is higher when it would complete or block a set | Accepts when its net value gain > 0 |
| Hard | Medium, plus landing-probability rent estimates | Aims for 3 houses quickly; keeps the house shortage in mind | Same as Medium, adjusted for opponents' cash | Proposes trades to complete its own sets; avoids handing opponents a set |

Build Easy and Medium in M2. Hard is a stretch goal in M5. A Monte Carlo search is allowed later, but it must stay under 50 ms per decision in WASM.

## 3D client

The game renders in one full-screen Three.js canvas through React Three Fiber. A 2D HTML overlay, the HUD, sits on top for panels, buttons and modals. The scene shows what happens; the HUD is where players act. Both read `legalActions` and never decide what is legal themselves.

**Screens**

1. **Home.** The 3D board turns slowly behind the menu. It has a name field, a character picker with a turning 3D preview, Play solo (bot count and difficulty), Create room, Join with code and Resume game. Opening a `/r/ABCDEF` link jumps straight to Join.
2. **Lobby.** Each seat shows its chosen character idling. Add bot, house-rule toggles (the host can edit them, others see them read-only), copy link, chat and Start.
3. **Game.** The full 3D scene plus the HUD, described below.
4. **Results.** Characters stand on a podium and play win or lose animations. Shows the net-worth ranking, game length, Play again and Back to home.

**3D scene**

- **Board.** A thick board slab with 40 tiles around the edge, drawn as one `InstancedMesh`. Tile faces come from one texture atlas generated at build time: names, prices, colour bands and icons. The centre holds both card decks, the Free Parking pot and a dice tray.
- **Characters (player tokens).** 8 original low-poly characters. Each is a rigged glTF with animation clips: `idle`, `hop`, `land`, `pay`, `celebrate`, `sad`, `jailed`. Each player picks one, and no two players share one. They are about a third of a tile tall, so up to 6 fit on one tile in a small ring.
- **Buildings.** Low-poly house and hotel models, drawn with `InstancedMesh`. They pop up with a puff when built and sink away when sold. Mortgaged tiles turn grey and show a seal.
- **Dice.** Two dice with Rapier physics. The engine decides the result. The client throws the dice with a random force, and while they tumble it turns each die so the result face lands on top (the "rigged dice" trick). The face shown must always match the server's result.
- **Cards.** A 3D card lifts off its deck, flips to face the camera, shows its text, then slides back under the deck.
- **Camera.** An angled overview by default. It follows the active character during a move, then eases back. Players can orbit and zoom within limits, or switch to top-down. Clicking a tile opens its property card.
- **Lighting.** One directional light with soft shadows, ambient light and a low-resolution HDRI environment. Owned tiles get a flag or rim in the owner's colour.

**HUD overlay (HTML over the canvas)**

- Player panels: character portrait, cash, owned properties by group, Jail and connection status.
- Action bar: Roll, Buy, Auction, Build, Mortgage, Trade, End turn. A disabled button shows the reason in a tooltip, from the error codes.
- Modals: property card, auction (live bids, countdown), trade builder, build and mortgage manager per colour group, debt resolution.
- Game log (with `aria-live`) and chat tabs.
- The HUD is plain DOM, so it stays sharp, accessible and easy to test.

**Animation and state**

- Each `game.update` adds its events to a queue, played in order: dice throw; the character hops tile by tile in an arc, about 180 ms per tile, with the camera following; money floats above panels; cards flip; buildings pop; the character reacts (`pay` on rent, `celebrate` on a purchase, `jailed` on Jail).
- When the queue is empty, the store takes the new `state`. "Skip animations" applies it at once. If the queue holds more than 8 s of animation, it speeds up, so the screen never lags far behind the server.
- Input entered during animations is queued and sent once they finish.

**Performance budget**

| Item | Target |
| --- | --- |
| Frame rate | 60 fps on a mid-range laptop with integrated GPU; at least 30 fps on a recent mid-range phone |
| Draw calls | Under 100 per frame |
| Triangles on screen | Under 200k |
| First load (JS + WASM + core assets) | 5 MB compressed or less; unpicked characters load lazily |
| All 3D assets | 15 MB compressed or less |
| JS bundle | 600 KB gzipped or less, three.js included |
| WASM module | 300 KB gzipped or less |

- Three quality tiers, Low, Medium and High, set shadow map size, the pixel-ratio cap (1, 1.5, 2), the environment map and post-processing (SMAA; bloom on High only). drei's `PerformanceMonitor` picks a tier automatically, and players can override it.
- Stop rendering when the tab is hidden, and render on demand while nothing moves.
- Dispose of geometries and textures on unmount. Memory must not grow across 3 games in a row.
- WebGL 2 is required. Without it, show a clear "your browser isn't supported" screen.

**Assets and style**

- Original art only. Make models in Blender, or start from CC0 packs such as Kenney or Quaternius. List every source and licence in `assets-src/CREDITS.md`.
- Stylised low-poly look with flat colours. Models stay small, and the board reads well at a glance.
- Pipeline: `.blend` → glTF export → `gltf-transform` (Meshopt geometry, KTX2 textures, deduplication) → `web/public/assets`. `make assets` runs it.
- For colour-blind players, each colour group also shows a pattern or letter on its tile band.

**Layout and accessibility**

- Desktop and tablet layout from 1024 px wide. Phones use the compact landscape layout described under Mobile web.
- Keyboard: Space to roll, Enter to confirm, Esc to close, arrow keys to orbit the camera.
- All UI strings sit in `web/src/i18n/en.ts`. Adding a language means adding one file.

## Mobile web

On phones the game is landscape only, and the player always sees a landscape game. Android browsers get a true orientation lock. iPhone Safari has no orientation-lock API and no element fullscreen, so there the game rotates itself to landscape instead. Browser support was checked against [caniuse](https://caniuse.com/mdn-api_screenorientation_lock) and the [WebKit tracker](https://bugs.webkit.org/show_bug.cgi?id=257695) in Dec 2026; re-check before release.

**How landscape is enforced**

| Platform | Method | Result |
| --- | --- | --- |
| Android: Chrome, Samsung Internet, Firefox | On the first tap on Play: `requestFullscreen({ navigationUI: 'hide' })`, then `screen.orientation.lock('landscape')` | True lock; turning the phone does nothing |
| Installed PWA on Android | Web manifest with `"orientation": "landscape"` and `"display": "fullscreen"` | Opens in landscape, locked |
| iPhone Safari, and any browser where the lock call fails | Forced-landscape fallback (below) | The game always draws in landscape; the player turns the phone |

The lock needs fullscreen and a user tap, so request it from the Play button, never on page load. Leaving fullscreen drops the lock. When that happens, show a "Tap to go fullscreen" chip and switch to the fallback until the player taps it.

**Forced-landscape fallback**

- Turn it on when `matchMedia('(orientation: portrait)')` and `matchMedia('(pointer: coarse)')` both match.
- Rotate the app root 90° with CSS: set its width to the viewport height and its height to the viewport width, then rotate and translate it into view. Rotate so the top of the game sits on the phone's left edge, the common way to hold a phone for games.
- When the phone is turned to real landscape, remove the rotation. The game is landscape whichever way the phone is held.
- The HTML HUD needs no changes; browsers hit-test rotated elements correctly.
- The 3D canvas does need changes. Give React Three Fiber a custom `events.compute` that maps touch coordinates into the rotated canvas, and swap the drag axes for camera orbit. Unit-test the mapping for all four corners and the centre.
- One store field, `viewRotated`, holds the state. Every feature that uses screen coordinates reads it.
- The first time the rotated view appears, show a short "Turn your phone" hint.

**Landscape phone layout (about 640–930 × 320–430 CSS px)**

- The board fills the centre, and the camera uses a tighter, more top-down angle.
- Left edge: compact player list (portrait and cash). Tap a player to expand their details.
- Right edge, under the thumb: the action bar as large round buttons, at least 48 px.
- Modals open as side sheets from the right, at most 60% of the width, so the board stays visible.
- Log and chat sit behind one icon button.
- Notches and home bars: `viewport-fit=cover` plus `env(safe-area-inset-*)` padding on every side.
- Size with `dvh` and `dvw` units, so Safari's address bar never covers the HUD.

**Touch controls**

- Tap a tile to open its property card. Tap a character to open that player's panel.
- One-finger drag orbits, pinch zooms, two-finger drag pans, all within limits. Double-tap resets the camera.
- Roll with the Roll button or a swipe up on the dice tray.
- `touch-action: none` on the canvas and `overscroll-behavior: none` on the page. This blocks pull-to-refresh and page zoom during play.
- A short vibration when the dice land and when rent is paid, where `navigator.vibrate` exists (Android only).

**Mobile browser behaviour**

- Unlock audio on the first tap, since browsers block sound before that.
- Keep the screen awake during a game with the Screen Wake Lock API, where available.
- In the background, stop rendering. On return, reconnect if needed and fetch a fresh snapshot. Phones drop sockets in the background, so this must be fast and silent.
- Handle `webglcontextlost` and `webglcontextrestored`: rebuild the scene from the current state without reloading.
- On iPhone, suggest "Add to Home Screen" once, dismissible. It removes Safari's bars and gives more room.

**Mobile performance**

- Phones start at the Low tier: pixel-ratio cap 1, one shadow-casting light with a 1024 px shadow map, no post-processing. `PerformanceMonitor` may raise this to Medium.
- A "Battery saver" option caps the frame rate at 30 fps.
- Test devices: one mid-range Android phone and one iPhone, both from the last 3 years. Target: 30 fps or better on both.

**Tablets**

Tablets use the desktop layout with touch controls. By default they follow the same landscape rule as phones; this is an open question below.

## Testing and quality gates

Most testing effort goes into the engine, because every bug there shows up in both modes. A PR merges only when CI is green.

**Engine and bots (Rust)**

- Unit tests for every rule in the Game rules spec: rent at each level, even-build, house shortage, every Jail exit, every card effect, mortgage interest on traded properties, both kinds of bankruptcy.
- Property-based tests (`proptest`) that run random legal actions and check invariants after every step:
  - Money is conserved: player cash + bank flows + pot add up as expected.
  - Bank buildings + placed buildings always equal 32 houses and 12 hotels.
  - No player has negative cash outside the `DEBT` phase.
  - The current player always exists and is not bankrupt.
  - Each tile has at most one owner, and only buyable tiles have owners.
- Replay test: seed + action log rebuilds the exact final state.
- Native and WASM agree: a recorded game run through both builds ends with the same state hash.
- Simulation: 100,000 games of Medium bots against each other, run natively in CI, with a cap of 1,000 turns per game. No panics allowed. At least 95% of games must end before the cap.
- `criterion` benchmarks for `apply` and a full game. CI fails on a slowdown of more than 20%.

**Server**

- Integration tests with `tokio-tungstenite` clients: create, join, start, play 20 turns, disconnect, reconnect, resume at the right version.
- Robustness tests: malformed JSON, unknown types, frames over 16 KB, actions from the wrong player and a stale `expectedVersion`. All must return `error`, and the server must keep running.
- A `cargo fuzz` target on `ClientMsg` deserialisation.
- Load test against the Docker image: 1,000 sockets across 200 rooms of bots. Target: p99 time from action to update under 50 ms.

**Client**

- Vitest for the event queue, store, transports and the dice maths (every result from 1 to 6 lands face up).
- Playwright end to end: two browser contexts create and join a room, then play through buy, rent and trade. Single player: start a game, reload mid-game and resume.
- Visual check: with a fixed seed and animations off, screenshot the board in set states and compare against stored images (Chromium with software WebGL).
- Mobile emulation in Playwright (Pixel and iPhone profiles, in both portrait and landscape): the game always draws in landscape, a tap on a tile hits that tile, and the HUD stays inside the safe areas.
- Before each release, a manual game on a real Android phone and a real iPhone.

**CI gates**

- `cargo fmt --check`, `cargo clippy -- -D warnings`, `cargo test`, `pnpm lint`, `pnpm typecheck` and `pnpm test` pass.
- Engine line coverage ≥ 90% (`cargo llvm-cov`).
- Bundle and asset sizes within the performance budget.
- The Docker image builds, and a container started from it passes `/healthz`.

## Milestones

There are seven milestones, built in order. The engine is finished and tested by bots before any 3D work starts, and single player (M3) comes before multiplayer (M4). Tick an item only when a test or a manual run confirms it.

**M0 — Scaffold**

- [x] Cargo workspace with `engine`, `bots`, `protocol`, `engine-wasm`, `server`, plus a Vite app in `web/`. `make dev` runs the server (with `cargo watch`) and Vite together.
- [x] `make wasm` builds `engine-wasm` into the web app; `make types` regenerates the TS types.
- [x] rustfmt, clippy, ESLint, Prettier, Vitest and Playwright are set up, and CI runs all of them.
- [x] A first `deploy/Dockerfile` and `docker-compose.yml` that build and serve a placeholder page. README with setup steps.

**M1 — Engine core (Rust)**

- [x] Board and card data files with original names.
- [x] `create_game`, seeded RNG, dice, movement, passing GO, three doubles to Jail.
- [x] Buy, decline (auction stubbed as "bank keeps it"), rent for streets, stations and utilities, taxes.
- [x] Both decks with every card effect; Jail entry and all three exits.
- [x] `validate`, `legal_actions`, `redact_for` and stable error codes.
- [x] Unit tests for all of the above; replay test passes.

**M2 — Engine complete, bots and WASM**

- [x] Auctions, building with even-build and the house shortage, selling, mortgages, trades, debt, both kinds of bankruptcy, game over, game limit and all house rules.
- [x] Property-based invariant tests pass; engine coverage ≥ 90%.
- [x] Easy and Medium bots; the 100,000-game simulation passes.
- [x] `engine-wasm` exposes the full API; the native-vs-WASM check passes; WASM under 300 KB gzipped.

**M3 — 3D single player**

- [x] `LocalTransport` in a Web Worker running `engine-wasm`.
- [x] 3D board with the tile atlas, placeholder characters (simple capsules are fine), rigged physics dice, buildings and camera.
- [x] HUD: panels, action bar, every modal, game log.
- [x] All event animations play in order; the dice always show the engine's result.
- [x] Home and Results screens; autosave and resume after reload.
- [x] Manual check: a full game against 3 bots plays to the end, with no console errors, at 60 fps on a laptop.
- [x] Mobile basics: landscape lock on Android, forced-landscape fallback on iOS, touch controls, compact landscape layout.

**M4 — Multiplayer server**

- [x] axum + tokio server: gateway, room manager, room actor tasks, bot runner, static file serving.
- [x] Every protocol message, with generated TS types used by the client.
- [x] Lobby screen with the character picker.
- [x] `WsTransport`; the client works unchanged on both transports.
- [x] Two-browser Playwright test passes; load test meets its target.

**M5 — Art, polish and resilience**

- [x] 8 final characters with every animation clip; final house, hotel, dice, card and board models; sound effects.
- [x] Quality tiers with `PerformanceMonitor`; performance budget met on a laptop and a phone.
- [x] Reconnect with session token, 60 s seat hold, then bot takeover; version-gap resync.
- [x] Turn and auction timers, rate limits, size limits, room cleanup.
- [ ] Mobile polish tested on a real iPhone and Android phone, keyboard controls, colour-blind patterns, "skip animations", offline cache. *(Playwright iPhone/Pixel emulation, keyboard controls, colour-blind patterns, skip animations, and offline SW cache are complete & verified; physical device playtest awaits owner hardware.)*
- [x] Optional: Hard bot, hot-seat mode.

**M6 — Docker and VPS**

- [x] Final multi-stage Dockerfile and Compose file with Caddy; image under 60 MB including 3D assets.
- [x] CI builds the image on every version tag and pushes it to GHCR.
- [x] `docs/DEPLOY.md` takes a fresh Ubuntu VPS to a live HTTPS site.
- [ ] Deployed to the VPS; a smoke test plays a short game against production. *(Awaits owner domain & VPS credentials; local server `--healthcheck` and full E2E smoke tests pass.)*
- [x] Log rotation and automatic restart are configured.

## Docker, VPS deployment and security

The whole game ships as one Docker image. The Rust server binary serves the built web app, the WASM file and the 3D assets, and handles `/ws`. On the VPS, Docker Compose runs it behind Caddy, which sets up HTTPS automatically.

**Dockerfile (`deploy/Dockerfile`, multi-stage)**

1. `chef`: `rust:1-slim` with `cargo-chef`, which caches Rust dependencies between builds.
2. `server`: builds `crates/server` in release mode for `x86_64-unknown-linux-musl`, giving a static binary, then strips it.
3. `wasm`: `wasm-pack build crates/engine-wasm --release`, then `wasm-opt -Oz`.
4. `web`: `node:22-slim` with pnpm. Copies in the WASM package and generated types, runs `pnpm build`, and writes `.br` and `.gz` copies of every file.
5. `runtime`: `gcr.io/distroless/static`. Copies in the binary and `web/dist`, runs as a non-root user, `EXPOSE 8080`, and a `HEALTHCHECK` on `/healthz`.

Target image size: under 60 MB including the 3D assets.

**Static files from the server**

- `tower-http` `ServeDir` serves the precompressed `.br` and `.gz` files.
- Hashed file names get `Cache-Control: public, max-age=31536000, immutable`; `index.html` gets `no-cache`.
- `.wasm` is served as `application/wasm`, so browsers can compile it while it downloads.

**`deploy/docker-compose.yml`**

```yaml
services:
  app:
    image: ghcr.io/OWNER/pass-go:${TAG:-latest}
    build: { context: .., dockerfile: deploy/Dockerfile }
    restart: unless-stopped
    env_file: .env
    expose: ["8080"]
    read_only: true
    logging: { driver: json-file, options: { max-size: "10m", max-file: "3" } }
  caddy:
    image: caddy:2
    restart: unless-stopped
    ports: ["80:80", "443:443", "443:443/udp"]
    env_file: .env
    volumes:
      - ./Caddyfile:/etc/caddy/Caddyfile:ro
      - caddy_data:/data
      - caddy_config:/config
    depends_on: [app]
volumes:
  caddy_data: {}
  caddy_config: {}
```

**`deploy/Caddyfile`**

```
{$DOMAIN} {
    encode zstd gzip
    reverse_proxy app:8080
}
```

Caddy passes WebSocket upgrades through with no extra settings.

**`.env` settings**

| Variable | Default | Purpose |
| --- | --- | --- |
| `DOMAIN` | none | Public domain; Caddy gets its certificate |
| `TAG` | `latest` | Image version to run |
| `RUST_LOG` | `info` | Log level |
| `ALLOWED_ORIGINS` | `https://$DOMAIN` | WebSocket origin check |
| `MAX_ROOMS` | 500 | Cap on live rooms |
| `SEAT_GRACE_SECS` | 60 | Seat hold before a bot takes over |

**Deploying to a VPS (`docs/DEPLOY.md`)**

1. Get an Ubuntu 24.04 VPS. 1 vCPU and 1 GB RAM is the minimum target; 2 GB gives headroom.
2. Point the domain's A record (and AAAA, if the VPS has IPv6) at the VPS.
3. Install Docker Engine and the Compose plugin. Create a deploy user in the `docker` group. Allow SSH by key only.
4. Firewall: `ufw allow 22/tcp`, `ufw allow 80/tcp`, `ufw allow 443`, then `ufw enable`.
5. Copy `deploy/` to the server, run `cp .env.example .env` and set `DOMAIN`.
6. Run `docker compose pull && docker compose up -d`. Caddy fetches the TLS certificate on the first request.
7. Open `https://<domain>/healthz`, then play a game.

To build on the VPS instead of pulling from GHCR, run `docker compose up -d --build`.

**Updates and CI/CD**

- GitHub Actions builds the image on every `v*` tag, tags it with the version and `latest`, and pushes it to GHCR.
- An optional deploy job connects to the VPS over SSH (key stored in GitHub secrets) and runs `TAG=<version> docker compose pull app && docker compose up -d app`.
- To roll back, run the same command with the previous tag.
- A restart loses live games, because rooms live in memory. On SIGTERM the server sends every room a "server restarting" notice and waits up to 10 s. Deploy at quiet times. Saving rooms to Redis for loss-free restarts is a later step.
- Turn on `unattended-upgrades` on the VPS to keep it patched.

**Security**

- The server is authoritative: clients send intents, never results. Dice, decks and money live only on the server.
- Every frame must deserialise into `ClientMsg`. Maximum frame size 16 KB. Rate limit 20 messages/s per socket with a token bucket; above that, warn, then disconnect.
- Check `Origin` against `ALLOWED_ORIGINS` on the WebSocket upgrade.
- Names are at most 20 characters and chat messages at most 200. React escapes all text; drei `<Html>` shows only our own strings; never use `dangerouslySetInnerHTML`.
- Session tokens are 128-bit values from the OS random source. Room codes are 6 letters from an alphabet without look-alike characters. Optional room password.
- The app container runs as non-root with a read-only file system. Only Caddy exposes ports.
- Logs use `tracing` with JSON output and record room code, player id and error codes, never chat text.

**Open questions for the owner**

- [ ] Maximum players per room: 6 (default) or 8?
- [ ] Which languages at launch? The default is English only, ready for more.
- [ ] Domain name and VPS provider.
- [ ] Art direction: a made-up city in a stylised low-poly look (default), or something else?
- [ ] Should the 8 characters come from a 3D artist, or should the agent build them from CC0 packs (default)?
- [ ] Should spectators be able to watch games in progress? The default is yes, read-only.
- [ ] Accounts and stats after v1: yes or no?
- [ ] Tablets: locked to landscape like phones (default), or allow both orientations?
