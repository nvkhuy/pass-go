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
import type { WorkerRequest, WorkerResponse } from '../worker/engine.worker';
import { clearLocalGame, saveLocalGame, type SavedLocalGame } from '../storage/autosave';

export interface SeatInfo {
  seatId: number;
  playerId: number | null;
  name: string;
  character: string;
  isBot: boolean;
  botDifficulty: BotDifficulty | null;
  ready: boolean;
  connected: boolean;
}

export interface RoomStateInfo {
  code: string;
  hostId: number;
  seats: SeatInfo[];
  config: GameConfig;
  status: 'LOBBY' | 'IN_GAME' | 'FINISHED';
}

export type TransportServerMsg =
  | { type: 'ready'; payload: { boardData: BoardData; cardsData: CardsData } }
  | { type: 'welcome'; payload: { sessionToken: string; playerId: number } }
  | { type: 'room.state'; payload: RoomStateInfo }
  | {
      type: 'game.update';
      payload: {
        version: number;
        events: GameEvent[];
        state: PublicGameState;
        legalActions?: ActionTemplate[];
      };
    }
  | {
      type: 'game.snapshot';
      payload: {
        version: number;
        state: PublicGameState;
        legalActions?: ActionTemplate[];
      };
    }
  | { type: 'error'; payload: { reqId?: string; code: string; message: string } }
  | { type: 'chat.msg'; payload: { from: string; text: string; at: number } }
  | { type: 'presence'; payload: { playerId: number; connected: boolean } }
  | { type: 'notice'; payload: { message: string } }
  | { type: 'pong' };

export type TransportClientMsg =
  | { type: 'hello'; payload: { name: string; character: string; sessionToken?: string } }
  | { type: 'room.create'; payload: { config: GameConfig } }
  | { type: 'room.join'; payload: { code: string } }
  | { type: 'room.leave' }
  | { type: 'room.setReady'; payload: { ready: boolean } }
  | { type: 'room.setCharacter'; payload: { character: string } }
  | { type: 'room.addBot'; payload: { difficulty: BotDifficulty } }
  | { type: 'room.removeBot'; payload: { seatId: number } }
  | { type: 'room.updateConfig'; payload: { config: GameConfig } }
  | { type: 'room.kick'; payload: { playerId: number } }
  | { type: 'room.start' }
  | { type: 'game.action'; payload: { action: Action; expectedVersion: number; player?: number } }
  | { type: 'game.resync' }
  | { type: 'chat.send'; payload: { text: string } }
  | { type: 'ping' };

export interface GameTransport {
  readonly mode: 'local' | 'multiplayer';
  send(msg: TransportClientMsg): void;
  onMessage(cb: (msg: TransportServerMsg) => void): () => void;
  close(): void;
}

export class LocalTransport implements GameTransport {
  readonly mode = 'local' as const;
  private worker: Worker;
  private listeners = new Set<(msg: TransportServerMsg) => void>();
  private currentSave: SavedLocalGame | null = null;
  private fastBots = false;

  constructor() {
    this.worker = new Worker(new URL('../worker/engine.worker.ts', import.meta.url), {
      type: 'module',
    });
    this.worker.onmessage = (ev: MessageEvent<WorkerResponse>) => {
      this.handleWorkerMsg(ev.data);
    };
    this.post({ type: 'INIT' });
  }

  private post(req: WorkerRequest) {
    this.worker.postMessage(req);
  }

  private emit(msg: TransportServerMsg) {
    for (const cb of this.listeners) {
      cb(msg);
    }
  }

  private handleWorkerMsg(msg: WorkerResponse) {
    switch (msg.type) {
      case 'READY':
        this.emit({
          type: 'ready',
          payload: { boardData: msg.boardData, cardsData: msg.cardsData },
        });
        break;
      case 'SNAPSHOT':
        this.emit({
          type: 'game.snapshot',
          payload: {
            version: msg.version,
            state: msg.state,
            legalActions: msg.legalActions,
          },
        });
        break;
      case 'UPDATE':
        if (this.currentSave) {
          this.currentSave.actions.push(msg.appliedAction);
          this.currentSave.savedAt = Date.now();
          this.currentSave.turnNumber = msg.state.turn.number;
          if (msg.state.turn.phase === 'GAME_OVER') {
            void clearLocalGame();
          } else {
            void saveLocalGame({ ...this.currentSave });
          }
        }
        this.emit({
          type: 'game.update',
          payload: {
            version: msg.version,
            events: msg.events,
            state: msg.state,
            legalActions: msg.legalActions,
          },
        });
        break;
      case 'ERROR':
        this.emit({
          type: 'error',
          payload: { code: msg.code, message: msg.message },
        });
        break;
    }
  }

  startSoloGame(opts: {
    seed: number;
    config: GameConfig;
    players: PlayerInit[];
    botDifficulties: Array<BotDifficulty | null>;
    hotSeat: boolean;
  }) {
    this.currentSave = {
      id: `local-${opts.seed}`,
      savedAt: Date.now(),
      seed: opts.seed,
      config: opts.config,
      players: opts.players,
      botDifficulties: opts.botDifficulties,
      hotSeat: opts.hotSeat,
      actions: [],
      turnNumber: 1,
    };
    void saveLocalGame({ ...this.currentSave });
    this.post({
      type: 'START_LOCAL',
      ...opts,
      fastBots: this.fastBots,
    });
  }

  resumeSavedGame(saved: SavedLocalGame) {
    this.currentSave = {
      ...saved,
      actions: [...saved.actions],
    };
    this.post({
      type: 'RESUME_LOCAL',
      seed: saved.seed,
      config: saved.config,
      players: saved.players,
      botDifficulties: saved.botDifficulties,
      hotSeat: saved.hotSeat,
      fastBots: this.fastBots,
      actions: saved.actions,
    });
  }

  setFastBots(fast: boolean) {
    this.fastBots = fast;
    this.post({ type: 'SET_FAST_BOTS', fastBots: fast });
  }

  send(msg: TransportClientMsg): void {
    if (msg.type === 'game.action') {
      this.post({
        type: 'ACTION',
        player: msg.payload.player ?? 0,
        action: msg.payload.action,
        expectedVersion: msg.payload.expectedVersion,
      });
    } else if (msg.type === 'game.resync') {
      this.post({ type: 'REQUEST_SNAPSHOT' });
    } else if (msg.type === 'chat.send') {
      this.emit({
        type: 'chat.msg',
        payload: { from: 'You', text: msg.payload.text.slice(0, 200), at: Date.now() },
      });
    }
  }

  onMessage(cb: (msg: TransportServerMsg) => void): () => void {
    this.listeners.add(cb);
    return () => {
      this.listeners.delete(cb);
    };
  }

  close(): void {
    this.worker.terminate();
    this.listeners.clear();
  }
}
