# Pass Go WebSocket Protocol

All multiplayer traffic travels as UTF-8 JSON text frames over a single WebSocket endpoint at `/ws`.
Exact TypeScript bindings are generated automatically from `crates/protocol` into `web/src/generated/` via `make types`.

## Envelope

Every frame may carry an optional `reqId` string alongside the tagged message (`type` + `payload`):

```json
{ "reqId": "42", "type": "game.action", "payload": { "action": { "type": "ROLL_DICE" }, "expectedVersion": 3 } }
```

## Limits & Security

- **Max frame size**: 16 KB (frames above 16 KB are rejected with `error { code: "BAD_MESSAGE" }`).
- **Rate limit**: 20 messages/sec per socket (token bucket; bursty clients receive `RATE_LIMITED`, persistent abuse disconnects).
- **Origin validation**: When `ALLOWED_ORIGINS` is configured, WebSocket upgrade requests with non-matching `Origin` headers receive HTTP 403.
- **Input validation**: Player names ≤ 20 chars, chat text ≤ 200 chars, every frame deserialised strictly into `ClientMsg`.

## Client → Server

| Type | Payload | Notes |
| --- | --- | --- |
| `hello` | `{ name, character?, sessionToken? }` | First message. Providing a known `sessionToken` resumes the existing seat and sends `welcome`, `room.state`, and `game.snapshot`. |
| `room.create` | `{ config: GameConfig }` | Creates a new room with a 6-letter code; sender becomes host. |
| `room.join` | `{ code }` | Joins an open seat in `LOBBY`, or joins read-only as a spectator if full / already in game. |
| `room.leave` | _(none)_ | Leaves the current room. |
| `room.setReady` | `{ ready }` | Toggles ready status in `LOBBY`. |
| `room.setCharacter` | `{ character }` | Selects one of the 8 original characters (must be unused by other seats). |
| `room.addBot` | `{ difficulty }` | Host only, lobby only. |
| `room.removeBot` | `{ seatId }` | Host only, lobby only. |
| `room.updateConfig` | `{ config }` | Host only, lobby only. |
| `room.kick` | `{ playerId }` | Host only, lobby only. |
| `room.start` | _(none)_ | Host only. Requires ≥ 2 seats and all non-host humans ready. |
| `game.action` | `{ action, expectedVersion }` | Rejected with `STALE_VERSION` if version does not match. |
| `game.resync` | _(none)_ | Requests a fresh `game.snapshot`. |
| `chat.send` | `{ text }` | Broadcasts sanitized chat (≤ 200 chars) to room members. |
| `ping` | _(none)_ | Sent every 25 s; server replies `pong`. |

## Server → Client

| Type | Payload | Notes |
| --- | --- | --- |
| `welcome` | `{ sessionToken, playerId }` | 128-bit session token stored in client `localStorage`. |
| `room.state` | `{ code, hostId, seats, config, status }` | Sent on every lobby/room status change. |
| `game.update` | `{ version, events, state, legalActions }` | Redacted per viewer; drives 3D animation queue. |
| `game.snapshot` | `{ version, state, legalActions }` | Full redacted snapshot on join, resume, or version-gap resync. |
| `error` | `{ reqId?, code, message }` | Sent only to the offending client. |
| `chat.msg` | `{ from, text, at }` | Room chat message. |
| `presence` | `{ playerId, connected }` | Broadcast when a human disconnects or reconnects. |
| `notice` | `{ message }` | System notice (e.g., graceful server restart warning). |
| `pong` | _(none)_ | Reply to `ping`. |
