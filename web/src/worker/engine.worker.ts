/// <reference lib="webworker" />

import initWasm, {
  WasmGame,
  wasm_board_data,
  wasm_cards_data,
} from '../wasm-pkg/pass_go_engine_wasm';
import type {
  Action,
  ActionTemplate,
  BoardData,
  BotDifficulty,
  CardsData,
  GameConfig,
  GameEvent,
  PlayerInit,
  PublicGameState,
} from '../generated';

export type WorkerRequest =
  | { type: 'INIT' }
  | {
      type: 'START_LOCAL';
      seed: number;
      config: GameConfig;
      players: PlayerInit[];
      botDifficulties: Array<BotDifficulty | null>;
      hotSeat: boolean;
      fastBots: boolean;
    }
  | {
      type: 'RESUME_LOCAL';
      seed: number;
      config: GameConfig;
      players: PlayerInit[];
      botDifficulties: Array<BotDifficulty | null>;
      hotSeat: boolean;
      fastBots: boolean;
      actions: Array<{ player: number; action: Action }>;
    }
  | { type: 'ACTION'; player: number; action: Action; expectedVersion: number }
  | { type: 'SET_FAST_BOTS'; fastBots: boolean }
  | { type: 'REQUEST_SNAPSHOT' };

export type WorkerResponse =
  | { type: 'READY'; boardData: BoardData; cardsData: CardsData }
  | {
      type: 'SNAPSHOT';
      version: number;
      state: PublicGameState;
      legalActions: ActionTemplate[];
      activeActor: number;
    }
  | {
      type: 'UPDATE';
      version: number;
      events: GameEvent[];
      state: PublicGameState;
      legalActions: ActionTemplate[];
      activeActor: number;
      appliedAction: { player: number; action: Action };
    }
  | { type: 'ERROR'; code: string; message: string };

let wasmReady = false;
let game: WasmGame | null = null;
let botDifficulties: Array<BotDifficulty | null> = [];
let gameSeed = 1;
let hotSeatMode = false;
let fastBotsMode = false;
let botTimer: ReturnType<typeof setTimeout> | null = null;

function clearBotTimer() {
  if (botTimer !== null) {
    clearTimeout(botTimer);
    botTimer = null;
  }
}

function activeActorFor(state: PublicGameState): number {
  if (state.trades.length > 0) {
    const incomingToBot = state.trades.find((t) => botDifficulties[t.to] !== null);
    if (incomingToBot) return incomingToBot.to;
  }
  if (state.pending) {
    if (state.pending.kind === 'AUCTION') {
      return (
        state.pending.activeBidders[state.pending.currentBidderIdx] ?? state.turn.current
      );
    }
    if (state.pending.kind === 'HOUSE_SHORTAGE_AUCTION') {
      return (
        state.pending.activeBidders[state.pending.currentBidderIdx] ?? state.turn.current
      );
    }
    if (state.pending.kind === 'DEBT') {
      return state.pending.debtor;
    }
  }
  return state.turn.current;
}

function viewerFor(state: PublicGameState): number {
  const actor = activeActorFor(state);
  if (hotSeatMode && botDifficulties[actor] === null) {
    return actor;
  }
  return 0;
}

function scheduleBotIfNeeded(state: PublicGameState) {
  clearBotTimer();
  if (!game || state.turn.phase === 'GAME_OVER') return;

  const actor = activeActorFor(state);
  const diff = botDifficulties[actor];
  if (!diff) return;

  // Natural 400-900ms bot think delay, or 45ms when fastBots is enabled
  const delay = fastBotsMode ? 45 : 420 + ((state.version * 137 + actor * 97) % 460);
  botTimer = setTimeout(() => {
    if (!game) return;
    try {
      const curState = game.public_state(viewerFor(state)) as PublicGameState;
      if (curState.turn.phase === 'GAME_OVER') return;
      const curActor = activeActorFor(curState);
      const curDiff = botDifficulties[curActor];
      if (!curDiff) return;

      const action = game.bot_decide(
        curActor,
        curDiff,
        gameSeed + curActor * 7919 + curState.version,
      ) as Action;
      runAction(curActor, action);
    } catch (err) {
      postMessage({
        type: 'ERROR',
        code: 'BOT_ERROR',
        message: String(err),
      } satisfies WorkerResponse);
    }
  }, delay);
}

function runAction(player: number, action: Action) {
  if (!game) return;
  try {
    const preState = game.public_state(0) as PublicGameState;
    const viewer = viewerFor(preState);
    const out = game.apply(player, action, viewer) as {
      state: PublicGameState;
      events: GameEvent[];
    };
    const nextViewer = viewerFor(out.state);
    const finalState =
      nextViewer === viewer ? out.state : (game.public_state(nextViewer) as PublicGameState);
    const actor = activeActorFor(finalState);
    const legal = game.legal_actions(nextViewer) as ActionTemplate[];

    postMessage({
      type: 'UPDATE',
      version: finalState.version,
      events: out.events,
      state: finalState,
      legalActions: legal,
      activeActor: actor,
      appliedAction: { player, action },
    } satisfies WorkerResponse);

    scheduleBotIfNeeded(finalState);
  } catch (err) {
    const code = String(err);
    postMessage({
      type: 'ERROR',
      code,
      message: code,
    } satisfies WorkerResponse);
  }
}

async function ensureWasm() {
  if (!wasmReady) {
    await initWasm();
    wasmReady = true;
  }
}

self.onmessage = async (ev: MessageEvent<WorkerRequest>) => {
  const msg = ev.data;
  try {
    await ensureWasm();

    if (msg.type === 'INIT') {
      const boardData = wasm_board_data() as BoardData;
      const cardsData = wasm_cards_data() as CardsData;
      postMessage({ type: 'READY', boardData, cardsData } satisfies WorkerResponse);
      return;
    }

    if (msg.type === 'SET_FAST_BOTS') {
      fastBotsMode = msg.fastBots;
      return;
    }

    if (msg.type === 'START_LOCAL') {
      clearBotTimer();
      game?.free();
      gameSeed = msg.seed;
      botDifficulties = msg.botDifficulties;
      hotSeatMode = msg.hotSeat;
      fastBotsMode = msg.fastBots;
      game = new WasmGame(msg.config, msg.players, msg.seed);

      const state = game.public_state(0) as PublicGameState;
      const legal = game.legal_actions(0) as ActionTemplate[];
      postMessage({
        type: 'SNAPSHOT',
        version: state.version,
        state,
        legalActions: legal,
        activeActor: activeActorFor(state),
      } satisfies WorkerResponse);
      scheduleBotIfNeeded(state);
      return;
    }

    if (msg.type === 'RESUME_LOCAL') {
      clearBotTimer();
      game?.free();
      gameSeed = msg.seed;
      botDifficulties = msg.botDifficulties;
      hotSeatMode = msg.hotSeat;
      fastBotsMode = msg.fastBots;
      game = new WasmGame(msg.config, msg.players, msg.seed);

      for (const entry of msg.actions) {
        game.apply(entry.player, entry.action, 0);
      }

      const pre = game.public_state(0) as PublicGameState;
      const viewer = viewerFor(pre);
      const state = game.public_state(viewer) as PublicGameState;
      const legal = game.legal_actions(viewer) as ActionTemplate[];
      postMessage({
        type: 'SNAPSHOT',
        version: state.version,
        state,
        legalActions: legal,
        activeActor: activeActorFor(state),
      } satisfies WorkerResponse);
      scheduleBotIfNeeded(state);
      return;
    }

    if (msg.type === 'REQUEST_SNAPSHOT') {
      if (!game) return;
      const pre = game.public_state(0) as PublicGameState;
      const viewer = viewerFor(pre);
      const state = game.public_state(viewer) as PublicGameState;
      const legal = game.legal_actions(viewer) as ActionTemplate[];
      postMessage({
        type: 'SNAPSHOT',
        version: state.version,
        state,
        legalActions: legal,
        activeActor: activeActorFor(state),
      } satisfies WorkerResponse);
      return;
    }

    if (msg.type === 'ACTION') {
      if (!game) return;
      if (game.version() !== msg.expectedVersion) {
        postMessage({
          type: 'ERROR',
          code: 'STALE_VERSION',
          message: 'State version changed',
        } satisfies WorkerResponse);
        return;
      }
      runAction(msg.player, msg.action);
    }
  } catch (err) {
    postMessage({
      type: 'ERROR',
      code: 'WORKER_ERROR',
      message: String(err),
    } satisfies WorkerResponse);
  }
};
