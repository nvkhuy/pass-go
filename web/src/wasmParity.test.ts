import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { initSync, WasmGame, wasm_board_data } from './wasm-pkg/pass_go_engine_wasm';
import parityFixture from './__fixtures__/native-parity.json';

describe('native Rust vs WASM engine parity', () => {
  it('produces the exact same final state hash across 80 actions', () => {
    const wasmBytes = readFileSync(
      join(process.cwd(), 'src/wasm-pkg/pass_go_engine_wasm_bg.wasm'),
    );
    initSync({ module: wasmBytes });

    const board = wasm_board_data() as { tiles: unknown[] };
    expect(board.tiles).toHaveLength(40);

    const game = new WasmGame(
      parityFixture.config,
      parityFixture.players,
      parityFixture.seed,
    );

    for (const [player, action] of parityFixture.actions) {
      game.apply(player as number, action, 0);
    }

    expect(game.version()).toBe(parityFixture.expectedVersion);
    expect(game.state_hash()).toBe(parityFixture.expectedHash);
    game.free();
  });
});
