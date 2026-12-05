.DEFAULT_GOAL := help

PORT ?= 8080
E2E_PORT ?= 18080

.PHONY: help setup dev run build wasm types assets fmt lint check \
        test test-rust test-web test-e2e coverage bench sim load-test \
        docker docker-up docker-down clean

help: ## Show this list of frequent commands
	@echo "Pass Go — Frequent Commands"
	@echo ""
	@awk 'BEGIN {FS = ":.*##"} /^[a-zA-Z0-9_-]+:.*##/ { printf "  \033[36m%-14s\033[0m %s\n", $$1, $$2 }' $(MAKEFILE_LIST)

setup: ## Install JS dependencies, generate TS types, build WASM, and export 3D assets
	cd web && pnpm install
	cd e2e && pnpm install
	$(MAKE) types
	$(MAKE) wasm
	$(MAKE) assets

dev: ## Start Rust server (:8080) and Vite dev server (:5173) together
	@trap 'kill 0' INT TERM; \
	(if command -v cargo-watch >/dev/null 2>&1; then PORT=$(PORT) cargo watch -x 'run -p pass-go-server'; else PORT=$(PORT) cargo run -p pass-go-server; fi) & \
	(cd web && pnpm dev) & \
	wait

run: build ## Build everything and run the production server locally on :$(PORT)
	PORT=$(PORT) STATIC_DIR=web/dist ./target/release/pass-go-server

build: types wasm assets ## Full release build (types + WASM + 3D assets + web dist + Rust server)
	cd web && pnpm build
	cargo build --release -p pass-go-server

wasm: ## Compile crates/engine-wasm to WebAssembly and run wasm-opt -Oz
	wasm-pack build crates/engine-wasm --target web --out-dir ../../web/src/wasm-pkg --release
	@if command -v wasm-opt >/dev/null 2>&1; then \
		wasm-opt -Oz --enable-bulk-memory --enable-nontrapping-float-to-int --enable-sign-ext \
			web/src/wasm-pkg/pass_go_engine_wasm_bg.wasm \
			-o web/src/wasm-pkg/pass_go_engine_wasm_bg.wasm; \
	fi
	@rm -f web/src/wasm-pkg/.gitignore
	@gzip -c web/src/wasm-pkg/pass_go_engine_wasm_bg.wasm | wc -c | awk '{printf "WASM gzipped size: %.1f KB\n", $$1/1024}'

types: ## Regenerate TypeScript bindings in web/src/generated/ from Rust (ts-rs)
	rm -rf web/src/generated
	mkdir -p web/src/generated
	TS_RS_EXPORT_DIR="$(PWD)/web/src/generated" cargo test -p pass-go-engine -p pass-go-bots -p pass-go-protocol export_bindings
	node web/scripts/gen-types-index.mjs

assets: ## Export procedural 3D character and prop .glb models into web/public/assets/models
	node assets-src/export-assets.mjs

fmt: ## Auto-format Rust (rustfmt) and TypeScript/CSS (Prettier)
	cargo fmt --all
	cd web && pnpm format

lint: ## Run rustfmt --check, clippy -D warnings, ESLint, and TypeScript typecheck
	cargo fmt --all -- --check
	cargo clippy --workspace --all-targets -- -D warnings
	cd web && pnpm lint && pnpm typecheck

check: lint test ## Run all linters, typechecks, and unit/integration tests

test: test-rust test-web ## Run Rust and Web unit/integration tests

test-rust: ## Run all Rust unit, proptest invariant, fuzz, and server integration tests
	cargo test --workspace

test-web: ## Run Vitest unit & native-vs-WASM parity tests
	cd web && pnpm test

test-e2e: ## Build web + server and run Playwright E2E suite (solo, multiplayer, mobile)
	cd web && pnpm build
	cargo build -p pass-go-server
	@set -e; \
	PORT=$(E2E_PORT) STATIC_DIR=web/dist ./target/debug/pass-go-server & \
	SPID=$$!; \
	trap "kill $$SPID 2>/dev/null || true" EXIT; \
	sleep 1; \
	cd e2e && E2E_BASE_URL=http://127.0.0.1:$(E2E_PORT) pnpm test

coverage: ## Check Rust engine line coverage (enforces >= 90%)
	cargo llvm-cov -p pass-go-engine --fail-under-lines 90 --summary-only

bench: ## Run Criterion benchmarks on the Rust engine
	cargo bench -p pass-go-engine --bench engine_bench -- --quick

sim: ## Run the 100,000-game Medium-bot simulation (pass GAMES=N to override)
	cargo run --release -p pass-go-bots --example sim_100k -- $(GAMES)

load-test: ## Run 1,000-socket / 200-room WebSocket load test
	ulimit -n 8192 && cargo run --release -p pass-go-server --example load_test

docker: ## Build the production multi-stage Docker image locally
	docker build -f deploy/Dockerfile -t pass-go:local .

docker-up: ## Start app + Caddy via Docker Compose (detached)
	cd deploy && docker compose up -d --build

docker-down: ## Stop Docker Compose stack
	cd deploy && docker compose down

clean: ## Remove Rust target/, web dist/, and built WASM artifacts
	cargo clean
	rm -rf web/dist web/src/wasm-pkg
