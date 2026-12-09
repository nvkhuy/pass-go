import { beforeEach, describe, expect, it, vi } from 'vitest';
import { useGameStore, DEFAULT_CONFIG } from './gameStore';
import type { GameTransport, TransportClientMsg, TransportServerMsg } from '../net/transport';
import type { PublicGameState } from '../generated';

function mockState(version: number, cash0 = 1500): PublicGameState {
  return {
    id: 'test-game',
    version,
    config: DEFAULT_CONFIG,
    players: [
      {
        id: 0,
        name: 'Alice',
        character: 'pip',
        isBot: false,
        cash: cash0,
        position: 0,
        jail: { inJail: false, turnsInJail: 0 },
        jailCards: [],
        bankrupt: false,
        connected: true,
      },
      {
        id: 1,
        name: 'Bob',
        character: 'mochi',
        isBot: true,
        cash: 1500,
        position: 0,
        jail: { inJail: false, turnsInJail: 0 },
        jailCards: [],
        bankrupt: false,
        connected: true,
      },
    ],
    tiles: Array.from({ length: 40 }, () => ({ owner: null, buildings: 0, mortgaged: false })),
    bank: { houses: 32, hotels: 12, freeParkingPot: 0, netFlow: -3000 },
    decks: { fortuneRemaining: 16, treasuryRemaining: 16 },
    turn: {
      current: 0,
      phase: 'PRE_ROLL',
      doublesThisTurn: 0,
      lastRoll: null,
      number: 1,
      extraRoll: false,
    },
    pending: null,
    trades: [],
    winner: null,
    viewer: 0,
  };
}

class MockTransport implements GameTransport {
  readonly mode = 'local' as const;
  sent: TransportClientMsg[] = [];
  private listeners = new Set<(m: TransportServerMsg) => void>();

  send(msg: TransportClientMsg): void {
    this.sent.push(msg);
  }
  onMessage(cb: (msg: TransportServerMsg) => void): () => void {
    this.listeners.add(cb);
    return () => this.listeners.delete(cb);
  }
  emit(msg: TransportServerMsg) {
    this.listeners.forEach((cb) => cb(msg));
  }
  close(): void {
    this.listeners.clear();
  }
}

describe('gameStore event queue and version resync', () => {
  let transport: MockTransport;

  beforeEach(() => {
    vi.useFakeTimers();
    transport = new MockTransport();
    useGameStore.getState().attachTransport(transport);
    useGameStore.setState({
      skipAnimations: false,
      lastVersion: -1,
      eventQueue: [],
      activeAnim: null,
      pendingSnapshot: null,
      gameLog: [],
    });
  });

  it('plays events in order before committing snapshot and applies immediately when skipped', () => {
    transport.emit({
      type: 'game.snapshot',
      payload: { version: 0, state: mockState(0, 1500), legalActions: [{ type: 'ROLL_DICE' }] },
    });
    expect(useGameStore.getState().publicState?.version).toBe(0);

    transport.emit({
      type: 'game.update',
      payload: {
        version: 1,
        events: [
          { type: 'DICE_ROLLED', player: 0, d1: 3, d2: 4, is_double: false },
          { type: 'TOKEN_MOVED', player: 0, from: 0, to: 7, path: [1, 2, 3, 4, 5, 6, 7] },
        ],
        state: mockState(1, 1700),
        legalActions: [{ type: 'END_TURN' }],
      },
    });

    // First event is active, second is queued, publicState waits until queue drains
    expect(useGameStore.getState().activeAnim?.event.type).toBe('DICE_ROLLED');
    expect(useGameStore.getState().eventQueue).toHaveLength(1);
    expect(useGameStore.getState().publicState?.version).toBe(0);

    // Flush immediately commits snapshot
    useGameStore.getState().flushAnimationsImmediately();
    expect(useGameStore.getState().activeAnim).toBeNull();
    expect(useGameStore.getState().publicState?.version).toBe(1);
    expect(useGameStore.getState().publicState?.players[0].cash).toBe(1700);
  });

  it('requests resync on version gap', () => {
    transport.emit({
      type: 'game.snapshot',
      payload: { version: 2, state: mockState(2), legalActions: [] },
    });
    transport.emit({
      type: 'game.update',
      payload: {
        version: 5, // gap! expected 3
        events: [],
        state: mockState(5),
        legalActions: [],
      },
    });

    expect(transport.sent.some((m) => m.type === 'game.resync')).toBe(true);
  });

  it('pauses on purchase/jail announcements until user confirms OK', () => {
    transport.emit({
      type: 'game.snapshot',
      payload: { version: 0, state: mockState(0, 1500), legalActions: [{ type: 'BUY', tile: 1, price: 60 }] },
    });

    transport.emit({
      type: 'game.update',
      payload: {
        version: 1,
        events: [{ type: 'PROPERTY_BOUGHT', player: 0, tile: 1, price: 60 }],
        state: mockState(1, 1440),
        legalActions: [{ type: 'END_TURN' }],
      },
    });

    expect(useGameStore.getState().pendingAnnouncement?.kind).toBe('property_bought');
    expect(useGameStore.getState().pendingAnnouncement?.requiresConfirm).toBe(true);
    // Advancing timers should NOT auto-dismiss while waiting for user confirmation
    vi.advanceTimersByTime(5000);
    expect(useGameStore.getState().pendingAnnouncement?.kind).toBe('property_bought');

    // User clicks OK -> clears announcement and commits next game step
    useGameStore.getState().confirmAnnouncement();
    expect(useGameStore.getState().pendingAnnouncement).toBeNull();
    expect(useGameStore.getState().publicState?.version).toBe(1);
    expect(useGameStore.getState().publicState?.players[0].cash).toBe(1440);
  });
});
