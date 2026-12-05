# Multi-stage Dockerfile for Pass Go (target final image < 60 MB)
# Stage 1: cargo-chef planner
FROM rust:1.86-slim AS chef
RUN apt-get update && apt-get install -y --no-install-recommends \
    pkg-config musl-tools curl ca-certificates binaryen \
    && rm -rf /var/lib/apt/lists/*
RUN cargo install cargo-chef --locked
WORKDIR /app

FROM chef AS planner
COPY Cargo.toml Cargo.lock* ./
COPY crates ./crates
RUN cargo chef prepare --recipe-path recipe.json

# Stage 2: Build static Rust server binary (musl)
FROM chef AS server-builder
ARG TARGETARCH
RUN set -eux; \
    case "${TARGETARCH:-amd64}" in \
      amd64) MUSL_TARGET="x86_64-unknown-linux-musl" ;; \
      arm64) MUSL_TARGET="aarch64-unknown-linux-musl" ;; \
      *) echo "Unsupported arch: $TARGETARCH"; exit 1 ;; \
    esac; \
    echo "$MUSL_TARGET" > /tmp/musl_target; \
    rustup target add "$MUSL_TARGET"
COPY --from=planner /app/recipe.json recipe.json
RUN MUSL_TARGET=$(cat /tmp/musl_target) && \
    cargo chef cook --release --target "$MUSL_TARGET" --package pass-go-server --recipe-path recipe.json
COPY Cargo.toml Cargo.lock* ./
COPY crates ./crates
RUN MUSL_TARGET=$(cat /tmp/musl_target) && \
    cargo build --release --target "$MUSL_TARGET" --package pass-go-server && \
    cp "target/${MUSL_TARGET}/release/pass-go-server" /usr/local/bin/pass-go-server && \
    strip /usr/local/bin/pass-go-server || true

# Stage 3: Build WASM engine + generate TS bindings
FROM chef AS wasm-builder
RUN rustup target add wasm32-unknown-unknown
RUN curl -sSf https://rustwasm.github.io/wasm-pack/installer/init.sh | sh
COPY Cargo.toml Cargo.lock* ./
COPY crates ./crates
RUN mkdir -p /app/web/src/generated && \
    TS_RS_EXPORT_DIR=/app/web/src/generated cargo test -p pass-go-engine -p pass-go-bots -p pass-go-protocol export_bindings
RUN wasm-pack build crates/engine-wasm --target web --out-dir ../../web/src/wasm-pkg --release && \
    wasm-opt -Oz --enable-bulk-memory --enable-nontrapping-float-to-int --enable-sign-ext \
      /app/web/src/wasm-pkg/pass_go_engine_wasm_bg.wasm \
      -o /app/web/src/wasm-pkg/pass_go_engine_wasm_bg.wasm

# Stage 4: Build 3D assets, compile web app, and precompress .br + .gz
FROM node:22-slim AS web-builder
RUN corepack enable && corepack prepare pnpm@latest --activate
RUN apt-get update && apt-get install -y --no-install-recommends brotli gzip && rm -rf /var/lib/apt/lists/*
WORKDIR /app
COPY web/package.json web/pnpm-lock.yaml* web/pnpm-workspace.yaml* ./web/
RUN cd web && pnpm install --frozen-lockfile || pnpm install
COPY assets-src ./assets-src
COPY web ./web
COPY --from=wasm-builder /app/web/src/wasm-pkg ./web/src/wasm-pkg
COPY --from=wasm-builder /app/web/src/generated ./web/src/generated
RUN node assets-src/export-assets.mjs && \
    node web/scripts/gen-types-index.mjs && \
    cd web && pnpm build && \
    find dist -type f \( -name '*.js' -o -name '*.css' -o -name '*.html' -o -name '*.svg' -o -name '*.json' -o -name '*.wasm' -o -name '*.glb' \) \
      -exec sh -c 'gzip -9 -k "$1" && brotli -9 -k "$1"' _ {} \;

# Stage 5: Minimal distroless runtime
FROM gcr.io/distroless/static-debian12:nonroot AS runtime
WORKDIR /app
COPY --from=server-builder /usr/local/bin/pass-go-server /app/pass-go-server
COPY --from=web-builder /app/web/dist /app/web/dist
ENV STATIC_DIR=/app/web/dist
ENV PORT=8080
ENV RUST_LOG=info
EXPOSE 8080
USER nonroot:nonroot
HEALTHCHECK --interval=30s --timeout=3s --start-period=5s --retries=3 \
  CMD ["/app/pass-go-server", "--healthcheck"]
ENTRYPOINT ["/app/pass-go-server"]
