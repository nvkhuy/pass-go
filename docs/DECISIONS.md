# Architecture & Implementation Decisions

This log records every notable decision and any departure from `BUILD_PLAN.md`.

## 2026-12-05 — Initial Scaffold & Original World Design

- **Original City & Theme ("Veridian Bay")**: To strictly follow the trademark rule, all 40 tiles, 8 colour groups, 8 characters, and 32 Fortune/Treasury cards are completely original, themed around a vibrant coastal metropolis ("Veridian Bay"). No trademarked names, classic token shapes, or Hasbro colour layout are used.
  - Colour groups (distinct palette & colour-blind symbol badges):
    - Group 0 (2 streets): **Terracotta** (`#B85D3B`, badge `A`) — *Harbor Alley*, *Saltworks Lane*
    - Group 1 (3 streets): **Teal** (`#2A9D8F`, badge `B`) — *Driftwood Quay*, *Kelp Market*, *Lantern Pier*
    - Group 2 (3 streets): **Magenta** (`#C84B8A`, badge `C`) — *Silk Weaver Row*, *Orchid Arcade*, *Velvet Terrace*
    - Group 3 (3 streets): **Amber** (`#E08E2B`, badge `D`) — *Clockmaker Way*, *Foundry Square*, *Brass Bell Plaza*
    - Group 4 (3 streets): **Crimson** (`#C93B3B`, badge `E`) — *Redwood Avenue*, *Cinder Hill*, *Signal Ridge*
    - Group 5 (3 streets): **Ochre** (`#D4B830`, badge `F`) — *Sunburst Walk*, *Marigold Court*, *Solstice Promenade*
    - Group 6 (3 streets): **Emerald** (`#2D8659`, badge `G`) — *Botanical Drive*, *Cypress Park*, *Veridian Gardens*
    - Group 7 (2 streets): **Indigo** (`#3B4CCA`, badge `H`) — *Observatory Heights*, *Starlight Spire*
  - Stations (4): *Northbound Depot*, *Eastgate Terminal*, *Southport Ferry*, *Westwind Rail*
  - Utilities (2): *Tidal Powerworks*, *Aqueduct Basin*
  - Taxes (2): *Civic Levy* ($200), *Harbor Tariff* ($100)
  - Corners: *PASS GO* (0), *Detention / Just Visiting* (10), *Civic Plaza* (20, Free Parking pot), *Sent to Detention* (30)
  - 8 Original Characters: *Pip* (Clockwork Owl), *Mochi* (Space Otter), *Bram* (Acorn Knight), *Zuzu* (Paper Crane), *Koda* (Teapot Fox), *Vesper* (Lantern Moth), *Tango* (Compass Frog), *Nori* (Cloud Cat).

- **3D Asset Pipeline (Blender not installed locally)**: `blender` is not installed in the local build environment. Instead of using placeholder cubes, we build a deterministic Node.js procedural glTF 2.0 (`.glb`) exporter (`assets-src/export-assets.mjs`) that generates clean, stylized low-poly rigged `.glb` meshes with embedded skeletal/node animation clips (`idle`, `hop`, `land`, `pay`, `celebrate`, `sad`, `jailed`) for all 8 characters, plus house, hotel, dice, card, and board assets, and optimizes/validates them with `@gltf-transform/core`. Every asset is 100% original and documented in `assets-src/CREDITS.md`.

- **TypeScript Types Export (`ts-rs`)**: `engine` and `protocol` enable `ts-rs` behind a default `ts` Cargo feature (disabled in `engine-wasm`) so WASM stays minimal and `make types` exports clean `.ts` files into `web/src/generated/`.

- **Crate Naming**: Workspace crates are named `pass-go-engine`, `pass-go-bots`, `pass-go-protocol`, `pass-go-engine-wasm`, `pass-go-server` in `crates/{engine,bots,protocol,engine-wasm,server}` to avoid collisions and match Cargo conventions.

- **Distroless Self-Healthcheck**: Because `gcr.io/distroless/static-debian12:nonroot` intentionally omits `curl` and `wget`, `pass-go-server` accepts `--healthcheck`, performing a lightweight loopback HTTP `GET /healthz` probe so Docker `HEALTHCHECK` works natively inside distroless with zero extra image weight.

- **Local Environment Boundaries (Docker daemon, real phones, live VPS)**:
  - Docker CLI is installed locally, but the Docker Desktop daemon is not running on this workstation; the multi-stage `deploy/Dockerfile` and `deploy/docker-compose.yml` are ready to build locally or on a VPS.
  - Physical iPhone/Android hardware playtesting and live VPS deployment (`docs/DEPLOY.md`) require owner devices, domain name, and VPS credentials; mobile viewport emulation (iPhone portrait forced-landscape + Pixel landscape) is verified automatically via Playwright.

- **No GitHub Actions CI**: Removed `.github/workflows/ci.yml` per owner request to avoid CI pipeline costs. Run `make check`, `make test-e2e`, `make coverage`, and `make docker` locally instead.
