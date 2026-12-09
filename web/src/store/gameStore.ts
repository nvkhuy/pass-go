import { create } from 'zustand';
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
import {
  LocalTransport,
  type GameTransport,
  type RoomStateInfo,
  type TransportClientMsg,
  type TransportServerMsg,
} from '../net/transport';
import { loadLocalGame, type SavedLocalGame } from '../storage/autosave';
import { sfx, vibrate } from '../audio/sfx';
import { translateError } from '../i18n/en';
import { CHARACTERS } from '../data/characters';

export type Screen = 'home' | 'lobby' | 'game' | 'results';
export type QualityTier = 'low' | 'medium' | 'high';
export type ModalKind =
  | null
  | 'property'
  | 'build'
  | 'trade'
  | 'auction'
  | 'debt'
  | 'settings';

export interface LogEntry {
  id: number;
  at: number;
  text: string;
}

export interface ChatEntry {
  id: number;
  from: string;
  text: string;
  at: number;
}

export interface QueuedAnim {
  event: GameEvent;
  durationMs: number;
}

export interface MoneyFloat {
  id: number;
  playerId: number;
  delta: number;
  createdAt: number;
}

export interface GameAnnouncement {
  id: number;
  kind: 'property_bought' | 'auction_won' | 'building_built' | 'sent_to_jail' | 'card_drawn';
  title: string;
  subtitle: string;
  detail: string;
  accentColor: string;
  playerId: number;
  tileIndex?: number;
  buildingLevel?: number;
  amount?: number;
  deck?: 'FORTUNE' | 'TREASURY';
  requiresConfirm: boolean;
}

export const DEFAULT_CONFIG: GameConfig = {
  startingCash: 1500,
  freeParkingJackpot: false,
  doubleGoOnLand: false,
  auctionsEnabled: true,
  evenBuild: true,
  noRentInJail: false,
  turnTimerSecs: 60,
  auctionTimerSecs: 10,
  turnLimit: null,
  gameLimitMins: null,
};

export function eventDurationMs(ev: GameEvent): number {
  switch (ev.type) {
    case 'DICE_ROLLED':
      return 850;
    case 'TOKEN_MOVED':
      return Math.max(220, Math.min(1800, ev.path.length * 180));
    case 'CARD_DRAWN':
      return 1600;
    case 'PASSED_GO':
    case 'POT_COLLECTED':
      return 550;
    case 'RENT_PAID':
    case 'TAX_PAID':
    case 'PROPERTY_BOUGHT':
    case 'AUCTION_WON':
      return 600;
    case 'BUILDING_BUILT':
    case 'BUILDING_SOLD':
      return 480;
    case 'SENT_TO_JAIL':
    case 'LEFT_JAIL':
      return 650;
    case 'GAME_OVER':
      return 900;
    default:
      return 260;
  }
}

export function formatEventLog(
  ev: GameEvent,
  state: PublicGameState | null,
  board: BoardData | null,
): string | null {
  const pName = (id: number) => state?.players.find((p) => p.id === id)?.name ?? `Player ${id + 1}`;
  const tName = (idx: number) => board?.tiles[idx]?.name ?? `Tile ${idx}`;

  switch (ev.type) {
    case 'DICE_ROLLED':
      return `${pName(ev.player)} rolled ${ev.d1} + ${ev.d2}${ev.is_double ? ' (Doubles!)' : ''}.`;
    case 'TOKEN_MOVED':
      return `${pName(ev.player)} moved to ${tName(ev.to)}.`;
    case 'PASSED_GO':
      return `${pName(ev.player)} collected $${ev.amount} at Pass Go.`;
    case 'PROPERTY_BOUGHT':
      return `${pName(ev.player)} bought ${tName(ev.tile)} for $${ev.price}.`;
    case 'RENT_PAID':
      return `${pName(ev.from)} paid $${ev.amount} rent to ${pName(ev.to)} for ${tName(ev.tile)}.`;
    case 'TAX_PAID':
      return `${pName(ev.player)} paid $${ev.amount} (${tName(ev.tile)})${ev.to_pot ? ' into Civic Plaza' : ''}.`;
    case 'POT_COLLECTED':
      return `${pName(ev.player)} collected the $${ev.amount} Civic Plaza jackpot!`;
    case 'CARD_DRAWN':
      return `${pName(ev.player)} drew ${ev.deck === 'FORTUNE' ? 'Fortune' : 'Treasury'}: "${ev.title}" — ${ev.text}`;
    case 'SENT_TO_JAIL':
      return `${pName(ev.player)} was sent to Detention!`;
    case 'LEFT_JAIL':
      return `${pName(ev.player)} left Detention (${ev.method.toLowerCase().replace('_', ' ')}).`;
    case 'AUCTION_STARTED':
      return `Auction started for ${tName(ev.tile)}!`;
    case 'BID_PLACED':
      return `${pName(ev.player)} bid $${ev.amount}.`;
    case 'AUCTION_WON':
      return ev.winner !== null
        ? `${pName(ev.winner)} won ${tName(ev.tile)} for $${ev.amount}.`
        : `No bids for ${tName(ev.tile)} — kept by the bank.`;
    case 'BUILDING_BUILT':
      return `${pName(ev.player)} built a ${ev.level === 5 ? 'hotel' : `house (#${ev.level})`} on ${tName(ev.tile)}.`;
    case 'BUILDING_SOLD':
      return `${pName(ev.player)} sold a building on ${tName(ev.tile)} (+$${ev.refund}).`;
    case 'MORTGAGED':
      return `${pName(ev.player)} mortgaged ${tName(ev.tile)} for $${ev.value}.`;
    case 'UNMORTGAGED':
      return `${pName(ev.player)} unmortgaged ${tName(ev.tile)} for $${ev.cost}.`;
    case 'TRADE_PROPOSED':
      return `${pName(ev.from)} proposed a trade to ${pName(ev.to)}.`;
    case 'TRADE_COMPLETED':
      return `Trade completed between ${pName(ev.from)} and ${pName(ev.to)}.`;
    case 'TRADE_REJECTED':
      return `Trade #${ev.trade_id} was declined.`;
    case 'TRADE_CANCELLED':
      return `Trade #${ev.trade_id} was cancelled.`;
    case 'DEBT_STARTED':
      return `${pName(ev.debtor)} owes $${ev.amount} and must raise funds!`;
    case 'DEBT_CLEARED':
      return `${pName(ev.debtor)} cleared their debt.`;
    case 'PLAYER_BANKRUPT':
      return `${pName(ev.player)} declared bankruptcy!`;
    case 'GAME_OVER':
      return `${pName(ev.winner)} won the game!`;
  }
}

interface PendingSnapshot {
  version: number;
  state: PublicGameState;
  legalActions: ActionTemplate[];
}

interface GameStore {
  screen: Screen;
  transport: GameTransport | null;
  mode: 'local' | 'multiplayer';
  boardData: BoardData | null;
  cardsData: CardsData | null;

  // Player identity & home preferences
  playerName: string;
  selectedCharacter: string;
  savedGame: SavedLocalGame | null;

  // Live game state
  publicState: PublicGameState | null;
  pendingSnapshot: PendingSnapshot | null;
  lastVersion: number;
  legalActions: ActionTemplate[];
  myPlayerId: number | null;
  hotSeat: boolean;
  roomState: RoomStateInfo | null;
  connectionStatus: 'disconnected' | 'connecting' | 'connected' | 'reconnecting';
  botTakeover: boolean;
  serverNotice: string | null;

  // Animation queue & effects
  eventQueue: QueuedAnim[];
  activeAnim: QueuedAnim | null;
  pendingAnnouncement: GameAnnouncement | null;
  animSpeedMultiplier: number;
  lastDiceRoll: { d1: number; d2: number; rollId: number } | null;
  activeCardEvent: Extract<GameEvent, { type: 'CARD_DRAWN' }> | null;
  moneyFloats: MoneyFloat[];
  queuedInput: Action | null;

  // UI state
  gameLog: LogEntry[];
  chatMessages: ChatEntry[];
  errorBanner: string | null;
  selectedTile: number | null;
  selectedPlayer: number | null;
  activeModal: ModalKind;
  skipAnimations: boolean;
  fastBots: boolean;
  topDownCamera: boolean;
  qualityTier: QualityTier;
  batterySaver: boolean;
  muted: boolean;

  // Mobile & viewport
  viewRotated: boolean;
  showRotateHint: boolean;
  isFullscreen: boolean;
  isMobile: boolean;
  webglSupported: boolean;

  // Actions
  initLocalBoot: () => void;
  setPlayerName: (name: string) => void;
  setSelectedCharacter: (charId: string) => void;
  startSolo: (opts: {
    botCount: number;
    difficulty: BotDifficulty;
    config: GameConfig;
    hotSeat: boolean;
  }) => void;
  resumeSaved: () => void;
  attachTransport: (transport: GameTransport) => void;
  handleServerMessage: (msg: TransportServerMsg) => void;
  sendAction: (action: Action) => void;
  sendChat: (text: string) => void;
  sendTransport: (msg: TransportClientMsg) => void;
  advanceAnimationQueue: () => void;
  confirmAnnouncement: () => void;
  flushAnimationsImmediately: () => void;
  setSelectedTile: (tile: number | null) => void;
  setSelectedPlayer: (playerId: number | null) => void;
  setActiveModal: (modal: ModalKind) => void;
  setSkipAnimations: (v: boolean) => void;
  setFastBots: (v: boolean) => void;
  toggleTopDownCamera: () => void;
  setQualityTier: (tier: QualityTier) => void;
  setBatterySaver: (v: boolean) => void;
  setMuted: (v: boolean) => void;
  setViewportFlags: (flags: {
    viewRotated?: boolean;
    isFullscreen?: boolean;
    isMobile?: boolean;
  }) => void;
  dismissRotateHint: () => void;
  setWebglSupported: (v: boolean) => void;
  setConnectionStatus: (s: GameStore['connectionStatus']) => void;
  clearError: () => void;
  returnHome: () => void;
}

let nextLogId = 1;
let nextChatId = 1;
let nextFloatId = 1;
let nextRollId = 1;
let nextAnnouncementId = 1;
let animTimer: ReturnType<typeof setTimeout> | null = null;
let transportUnsub: (() => void) | null = null;

function tileAccentColor(tileIdx: number, board: BoardData | null): string {
  const tile = board?.tiles[tileIdx];
  if (!tile) return '#0284c7';
  if (tile.kind.kind === 'STREET') {
    const g = board?.groups.find((gr) => gr.id === (tile.kind as { group: number }).group);
    return g?.hex ?? '#0284c7';
  }
  if (tile.kind.kind === 'STATION') return '#1e3a5f';
  if (tile.kind.kind === 'UTILITY') return '#0f766e';
  return '#0284c7';
}

function buildAnnouncement(
  ev: GameEvent,
  state: PublicGameState | null,
  board: BoardData | null,
  fastBots: boolean,
): GameAnnouncement | null {
  const playerObj = (id: number) => state?.players.find((p) => p.id === id);
  const pName = (id: number) => playerObj(id)?.name ?? `Player ${id + 1}`;
  const tName = (idx: number) => board?.tiles[idx]?.name ?? `Tile ${idx}`;
  const needsConfirmFor = (id: number) => !(fastBots && playerObj(id)?.isBot);

  switch (ev.type) {
    case 'PROPERTY_BOUGHT':
      return {
        id: nextAnnouncementId++,
        kind: 'property_bought',
        title: 'New Land Purchased!',
        subtitle: tName(ev.tile),
        detail: `${pName(ev.player)} acquired ${tName(ev.tile)} for $${ev.price}.`,
        accentColor: tileAccentColor(ev.tile, board),
        playerId: ev.player,
        tileIndex: ev.tile,
        amount: ev.price,
        requiresConfirm: needsConfirmFor(ev.player),
      };
    case 'AUCTION_WON':
      if (ev.winner === null) return null;
      return {
        id: nextAnnouncementId++,
        kind: 'auction_won',
        title: 'Sold at Auction!',
        subtitle: tName(ev.tile),
        detail: `${pName(ev.winner)} won ${tName(ev.tile)} with a bid of $${ev.amount}!`,
        accentColor: tileAccentColor(ev.tile, board),
        playerId: ev.winner,
        tileIndex: ev.tile,
        amount: ev.amount,
        requiresConfirm: needsConfirmFor(ev.winner),
      };
    case 'BUILDING_BUILT':
      return {
        id: nextAnnouncementId++,
        kind: 'building_built',
        title: ev.level === 5 ? 'Grand Hotel Built!' : 'New House Built!',
        subtitle: tName(ev.tile),
        detail:
          ev.level === 5
            ? `${pName(ev.player)} upgraded ${tName(ev.tile)} to a luxury Hotel!`
            : `${pName(ev.player)} built House #${ev.level} on ${tName(ev.tile)}.`,
        accentColor: ev.level === 5 ? '#e63946' : '#16a34a',
        playerId: ev.player,
        tileIndex: ev.tile,
        buildingLevel: ev.level,
        requiresConfirm: needsConfirmFor(ev.player),
      };
    case 'SENT_TO_JAIL':
      return {
        id: nextAnnouncementId++,
        kind: 'sent_to_jail',
        title: 'Sent to Detention!',
        subtitle: 'Do Not Pass Go',
        detail: `${pName(ev.player)} has been escorted straight to Detention!`,
        accentColor: '#ea580c',
        playerId: ev.player,
        tileIndex: 10,
        requiresConfirm: needsConfirmFor(ev.player),
      };
    case 'CARD_DRAWN':
      return {
        id: nextAnnouncementId++,
        kind: 'card_drawn',
        title: ev.deck === 'FORTUNE' ? 'Fortune Card' : 'Treasury Vault',
        subtitle: ev.title,
        detail: `${pName(ev.player)}: ${ev.text}`,
        accentColor: ev.deck === 'FORTUNE' ? '#f97316' : '#0284c7',
        playerId: ev.player,
        deck: ev.deck,
        requiresConfirm: needsConfirmFor(ev.player),
      };
    default:
      return null;
  }
}

function clearAnimTimer() {
  if (animTimer !== null) {
    clearTimeout(animTimer);
    animTimer = null;
  }
}

function triggerEventAudioAndHaptics(ev: GameEvent) {
  switch (ev.type) {
    case 'DICE_ROLLED':
      sfx.diceRoll();
      vibrate(25);
      break;
    case 'TOKEN_MOVED':
      sfx.hop();
      break;
    case 'PROPERTY_BOUGHT':
    case 'AUCTION_WON':
      sfx.buy();
      break;
    case 'PASSED_GO':
    case 'POT_COLLECTED':
      sfx.coin();
      break;
    case 'RENT_PAID':
    case 'TAX_PAID':
      sfx.pay();
      vibrate([20, 30, 20]);
      break;
    case 'CARD_DRAWN':
      sfx.card();
      break;
    case 'BUILDING_BUILT':
      sfx.build();
      break;
    case 'SENT_TO_JAIL':
      sfx.jail();
      vibrate(60);
      break;
    case 'AUCTION_STARTED':
      sfx.auctionBell();
      break;
    case 'GAME_OVER':
      sfx.victory();
      break;
  }
}

function scheduleNextAnimStep(get: () => GameStore) {
  clearAnimTimer();
  const state = get();
  const active = state.activeAnim;
  if (!active) return;

  // Pause and wait for the user's OK confirmation when an interactive announcement is shown
  if (state.pendingAnnouncement?.requiresConfirm) {
    return;
  }

  const totalQueuedMs = state.eventQueue.reduce((acc, item) => acc + item.durationMs, 0);
  // Speed up smoothly whenever > 8s of animation is queued, or when fastBots is on
  let speed = 1;
  if (totalQueuedMs > 8000) {
    speed = Math.min(4, totalQueuedMs / 3500);
  } else if (state.fastBots) {
    speed = 2.2;
  }
  const wait = Math.max(40, Math.round(active.durationMs / speed));
  animTimer = setTimeout(() => {
    get().advanceAnimationQueue();
  }, wait);
}

export const useGameStore = create<GameStore>((set, get) => ({
  screen: 'home',
  transport: null,
  mode: 'local',
  boardData: null,
  cardsData: null,

  playerName:
    (typeof localStorage !== 'undefined' && localStorage.getItem('pass-go-name')) || 'Captain Alex',
  selectedCharacter:
    (typeof localStorage !== 'undefined' && localStorage.getItem('pass-go-char')) || 'pip',
  savedGame: null,

  publicState: null,
  pendingSnapshot: null,
  lastVersion: -1,
  legalActions: [],
  myPlayerId: 0,
  hotSeat: false,
  roomState: null,
  connectionStatus: 'disconnected',
  botTakeover: false,
  serverNotice: null,

  eventQueue: [],
  activeAnim: null,
  pendingAnnouncement: null,
  animSpeedMultiplier: 1,
  lastDiceRoll: null,
  activeCardEvent: null,
  moneyFloats: [],
  queuedInput: null,

  gameLog: [],
  chatMessages: [],
  errorBanner: null,
  selectedTile: null,
  selectedPlayer: null,
  activeModal: null,
  skipAnimations: false,
  fastBots: false,
  topDownCamera: false,
  qualityTier:
    typeof window !== 'undefined' && window.matchMedia('(pointer: coarse)').matches
      ? 'low'
      : 'high',
  batterySaver: false,
  muted: false,

  viewRotated: false,
  showRotateHint: false,
  isFullscreen: false,
  isMobile: false,
  webglSupported: true,

  initLocalBoot: () => {
    if (!get().transport) {
      const local = new LocalTransport();
      get().attachTransport(local);
    }
    void loadLocalGame().then((saved) => {
      if (saved) set({ savedGame: saved });
    });
  },

  setPlayerName: (name) => {
    const trimmed = name.slice(0, 20);
    set({ playerName: trimmed });
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem('pass-go-name', trimmed);
    }
  },

  setSelectedCharacter: (charId) => {
    set({ selectedCharacter: charId });
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem('pass-go-char', charId);
    }
    const { transport, mode } = get();
    if (transport && mode === 'multiplayer') {
      transport.send({ type: 'room.setCharacter', payload: { character: charId } });
    }
  },

  attachTransport: (transport) => {
    clearAnimTimer();
    if (transportUnsub) {
      transportUnsub();
      transportUnsub = null;
    }
    const prev = get().transport;
    if (prev && prev !== transport) {
      prev.close();
    }
    transportUnsub = transport.onMessage((msg) => get().handleServerMessage(msg));
    set({ transport, mode: transport.mode });
  },

  startSolo: ({ botCount, difficulty, config, hotSeat }) => {
    sfx.unlock();
    let transport = get().transport;
    if (!transport || transport.mode !== 'local') {
      transport = new LocalTransport();
      get().attachTransport(transport);
    }
    const local = transport as LocalTransport;
    local.setFastBots(get().fastBots);

    const { playerName, selectedCharacter } = get();
    const used = new Set<string>([selectedCharacter]);
    const availChars = CHARACTERS.map((c) => c.id).filter((id) => !used.has(id));

    const players: PlayerInit[] = [
      {
        name: playerName.trim() || 'Captain Alex',
        character: selectedCharacter,
        isBot: false,
      },
    ];
    const botDifficulties: Array<BotDifficulty | null> = [null];

    const totalOthers = Math.max(1, Math.min(5, botCount));
    for (let i = 0; i < totalOthers; i++) {
      const cid = availChars[i % availChars.length];
      const cName = CHARACTERS.find((c) => c.id === cid)?.name ?? `Player ${i + 2}`;
      players.push({
        name: hotSeat ? `Player ${i + 2}` : `${cName} (${difficulty.toLowerCase()})`,
        character: cid,
        isBot: !hotSeat,
      });
      botDifficulties.push(hotSeat ? null : difficulty);
    }

    const seed = Math.floor(Math.random() * 1_000_000_000) + 1;
    set({
      screen: 'game',
      hotSeat,
      myPlayerId: 0,
      lastVersion: -1,
      eventQueue: [],
      activeAnim: null,
      pendingAnnouncement: null,
      pendingSnapshot: null,
      gameLog: [],
      moneyFloats: [],
      activeModal: null,
      selectedTile: null,
      errorBanner: null,
      botTakeover: false,
    });

    local.startSoloGame({
      seed,
      config,
      players,
      botDifficulties,
      hotSeat,
    });
  },

  resumeSaved: () => {
    const saved = get().savedGame;
    if (!saved) return;
    sfx.unlock();
    let transport = get().transport;
    if (!transport || transport.mode !== 'local') {
      transport = new LocalTransport();
      get().attachTransport(transport);
    }
    const local = transport as LocalTransport;
    local.setFastBots(get().fastBots);

    set({
      screen: 'game',
      hotSeat: saved.hotSeat,
      myPlayerId: 0,
      lastVersion: -1,
      eventQueue: [],
      activeAnim: null,
      pendingAnnouncement: null,
      pendingSnapshot: null,
      gameLog: [
        {
          id: nextLogId++,
          at: Date.now(),
          text: `Resumed saved match at Turn ${saved.turnNumber}.`,
        },
      ],
      errorBanner: null,
    });
    local.resumeSavedGame(saved);
  },

  handleServerMessage: (msg) => {
    const cur = get();

    switch (msg.type) {
      case 'ready':
        set({ boardData: msg.payload.boardData, cardsData: msg.payload.cardsData });
        break;

      case 'welcome':
        if (typeof localStorage !== 'undefined') {
          localStorage.setItem('pass-go-session', msg.payload.sessionToken);
        }
        set({ myPlayerId: msg.payload.playerId, connectionStatus: 'connected' });
        break;

      case 'room.state': {
        const rs = msg.payload;
        const nextScreen: Screen =
          rs.status === 'LOBBY'
            ? 'lobby'
            : rs.status === 'FINISHED'
              ? 'results'
              : 'game';
        set({
          roomState: rs,
          screen: nextScreen,
          errorBanner: null,
        });
        break;
      }

      case 'game.snapshot': {
        clearAnimTimer();
        const st = msg.payload.state;
        const legal = msg.payload.legalActions ?? [];
        const isOver = st.turn.phase === 'GAME_OVER';
        set({
          publicState: st,
          pendingSnapshot: null,
          lastVersion: msg.payload.version,
          legalActions: legal,
          eventQueue: [],
          activeAnim: null,
          pendingAnnouncement: null,
          activeCardEvent: null,
          myPlayerId: st.viewer ?? cur.myPlayerId,
          screen: isOver ? 'results' : 'game',
          activeModal:
            st.turn.phase === 'AUCTION'
              ? 'auction'
              : st.turn.phase === 'DEBT'
                ? 'debt'
                : cur.activeModal === 'auction' || cur.activeModal === 'debt'
                  ? null
                  : cur.activeModal,
        });
        break;
      }

      case 'game.update': {
        const { version, events, state, legalActions } = msg.payload;
        // Detect version gap -> drop event queue and ask for fresh snapshot
        if (cur.lastVersion >= 0 && version !== cur.lastVersion + 1) {
          clearAnimTimer();
          set({ eventQueue: [], activeAnim: null, pendingSnapshot: null });
          cur.transport?.send({ type: 'game.resync' });
          return;
        }

        const logEntries: LogEntry[] = [];
        const floats: MoneyFloat[] = [];
        for (const ev of events) {
          const text = formatEventLog(ev, state, cur.boardData);
          if (text) {
            logEntries.push({ id: nextLogId++, at: Date.now(), text });
          }
          if (ev.type === 'PASSED_GO' || ev.type === 'POT_COLLECTED') {
            floats.push({ id: nextFloatId++, playerId: ev.player, delta: ev.amount, createdAt: Date.now() });
          } else if (ev.type === 'RENT_PAID') {
            floats.push({ id: nextFloatId++, playerId: ev.from, delta: -ev.amount, createdAt: Date.now() });
            floats.push({ id: nextFloatId++, playerId: ev.to, delta: ev.amount, createdAt: Date.now() });
          } else if (ev.type === 'TAX_PAID') {
            floats.push({ id: nextFloatId++, playerId: ev.player, delta: -ev.amount, createdAt: Date.now() });
          } else if (ev.type === 'PROPERTY_BOUGHT') {
            floats.push({ id: nextFloatId++, playerId: ev.player, delta: -ev.price, createdAt: Date.now() });
          }
        }

        const mergedLog = [...cur.gameLog, ...logEntries].slice(-120);
        const mergedFloats = [...cur.moneyFloats.slice(-6), ...floats];

        // If skipAnimations is on or there are no visual events, apply snapshot immediately
        if (cur.skipAnimations || events.length === 0) {
          const isOver = state.turn.phase === 'GAME_OVER';
          const lastDice = [...events].reverse().find((e) => e.type === 'DICE_ROLLED');
          set({
            publicState: state,
            pendingSnapshot: null,
            lastVersion: version,
            legalActions: legalActions ?? cur.legalActions,
            myPlayerId: state.viewer ?? cur.myPlayerId,
            gameLog: mergedLog,
            moneyFloats: mergedFloats,
            lastDiceRoll:
              lastDice && lastDice.type === 'DICE_ROLLED'
                ? { d1: lastDice.d1, d2: lastDice.d2, rollId: nextRollId++ }
                : cur.lastDiceRoll,
            screen: isOver ? 'results' : 'game',
            activeModal:
              state.turn.phase === 'AUCTION'
                ? 'auction'
                : state.turn.phase === 'DEBT'
                  ? 'debt'
                  : cur.activeModal === 'auction' || cur.activeModal === 'debt'
                    ? null
                    : cur.activeModal,
          });
          return;
        }

        const newAnims: QueuedAnim[] = events.map((event) => ({
          event,
          durationMs: eventDurationMs(event),
        }));

        const allQueued = [...cur.eventQueue, ...newAnims];
        const snap: PendingSnapshot = {
          version,
          state,
          legalActions: legalActions ?? cur.legalActions,
        };

        if (!cur.activeAnim) {
          const [first, ...rest] = allQueued;
          triggerEventAudioAndHaptics(first.event);
          const announcement = buildAnnouncement(first.event, state, cur.boardData, cur.fastBots);
          set({
            lastVersion: version,
            pendingSnapshot: snap,
            activeAnim: first,
            pendingAnnouncement: announcement,
            eventQueue: rest,
            gameLog: mergedLog,
            moneyFloats: mergedFloats,
            lastDiceRoll:
              first.event.type === 'DICE_ROLLED'
                ? { d1: first.event.d1, d2: first.event.d2, rollId: nextRollId++ }
                : cur.lastDiceRoll,
            activeCardEvent: first.event.type === 'CARD_DRAWN' ? first.event : null,
          });
          scheduleNextAnimStep(get);
        } else {
          set({
            lastVersion: version,
            pendingSnapshot: snap,
            eventQueue: allQueued,
            gameLog: mergedLog,
            moneyFloats: mergedFloats,
          });
        }
        break;
      }

      case 'error':
        set({ errorBanner: translateError(msg.payload.code) });
        if (msg.payload.code === 'STALE_VERSION') {
          cur.transport?.send({ type: 'game.resync' });
        }
        break;

      case 'chat.msg':
        set({
          chatMessages: [
            ...cur.chatMessages.slice(-80),
            {
              id: nextChatId++,
              from: msg.payload.from,
              text: msg.payload.text,
              at: msg.payload.at,
            },
          ],
        });
        break;

      case 'presence': {
        const st = cur.publicState;
        if (st) {
          const players = st.players.map((p) =>
            p.id === msg.payload.playerId ? { ...p, connected: msg.payload.connected } : p,
          );
          set({
            publicState: { ...st, players },
            botTakeover: players.some((p) => !p.isBot && !p.connected && !p.bankrupt),
          });
        }
        break;
      }

      case 'notice':
        set({ serverNotice: msg.payload.message });
        break;

      case 'pong':
        break;
    }
  },

  advanceAnimationQueue: () => {
    const cur = get();
    if (cur.eventQueue.length > 0) {
      const [next, ...rest] = cur.eventQueue;
      triggerEventAudioAndHaptics(next.event);
      const refState = cur.pendingSnapshot?.state ?? cur.publicState;
      const announcement = buildAnnouncement(next.event, refState, cur.boardData, cur.fastBots);
      set({
        activeAnim: next,
        pendingAnnouncement: announcement,
        eventQueue: rest,
        lastDiceRoll:
          next.event.type === 'DICE_ROLLED'
            ? { d1: next.event.d1, d2: next.event.d2, rollId: nextRollId++ }
            : cur.lastDiceRoll,
        activeCardEvent: next.event.type === 'CARD_DRAWN' ? next.event : null,
      });
      scheduleNextAnimStep(get);
      return;
    }

    // Queue empty: commit pending snapshot!
    clearAnimTimer();
    const snap = cur.pendingSnapshot;
    if (snap) {
      const st = snap.state;
      const isOver = st.turn.phase === 'GAME_OVER';
      const queuedInput = cur.queuedInput;
      set({
        publicState: st,
        pendingSnapshot: null,
        legalActions: snap.legalActions,
        myPlayerId: st.viewer ?? cur.myPlayerId,
        activeAnim: null,
        pendingAnnouncement: null,
        activeCardEvent: null,
        queuedInput: null,
        screen: isOver ? 'results' : 'game',
        activeModal:
          st.turn.phase === 'AUCTION'
            ? 'auction'
            : st.turn.phase === 'DEBT'
              ? 'debt'
              : cur.activeModal === 'auction' || cur.activeModal === 'debt'
                ? null
                : cur.activeModal,
      });
      if (queuedInput && !isOver) {
        get().sendAction(queuedInput);
      }
    } else {
      set({ activeAnim: null, pendingAnnouncement: null, activeCardEvent: null });
    }
  },

  confirmAnnouncement: () => {
    const cur = get();
    if (!cur.pendingAnnouncement) return;
    set({ pendingAnnouncement: null });
    get().advanceAnimationQueue();
  },

  flushAnimationsImmediately: () => {
    clearAnimTimer();
    const cur = get();
    const snap = cur.pendingSnapshot;
    if (snap) {
      const isOver = snap.state.turn.phase === 'GAME_OVER';
      set({
        publicState: snap.state,
        pendingSnapshot: null,
        legalActions: snap.legalActions,
        myPlayerId: snap.state.viewer ?? cur.myPlayerId,
        eventQueue: [],
        activeAnim: null,
        pendingAnnouncement: null,
        activeCardEvent: null,
        screen: isOver ? 'results' : 'game',
      });
    } else {
      set({ eventQueue: [], activeAnim: null, pendingAnnouncement: null, activeCardEvent: null });
    }
  },

  sendAction: (action) => {
    sfx.unlock();
    const cur = get();
    if (!cur.transport || !cur.publicState) return;
    if (cur.activeAnim || cur.eventQueue.length > 0) {
      // Queue user input entered during animations so it fires right after
      set({ queuedInput: action });
      return;
    }
    const actor = cur.myPlayerId ?? cur.publicState.turn.current;
    set({ errorBanner: null });
    cur.transport.send({
      type: 'game.action',
      payload: {
        action,
        expectedVersion: cur.publicState.version,
        player: actor,
      },
    });
  },

  sendChat: (text) => {
    const trimmed = text.trim().slice(0, 200);
    if (!trimmed) return;
    get().transport?.send({ type: 'chat.send', payload: { text: trimmed } });
  },

  sendTransport: (msg) => {
    get().transport?.send(msg);
  },

  setSelectedTile: (tile) =>
    set({
      selectedTile: tile,
      activeModal: tile !== null ? 'property' : null,
    }),

  setSelectedPlayer: (playerId) => set({ selectedPlayer: playerId }),
  setActiveModal: (modal) => set({ activeModal: modal }),

  setSkipAnimations: (v) => {
    set({ skipAnimations: v });
    if (v) get().flushAnimationsImmediately();
  },

  setFastBots: (v) => {
    set({ fastBots: v });
    const t = get().transport;
    if (t && t.mode === 'local') {
      (t as LocalTransport).setFastBots(v);
    }
  },

  toggleTopDownCamera: () => set((s) => ({ topDownCamera: !s.topDownCamera })),
  setQualityTier: (qualityTier) => set({ qualityTier }),
  setBatterySaver: (batterySaver) => set({ batterySaver }),
  setMuted: (muted) => {
    sfx.setMuted(muted);
    set({ muted });
  },

  setViewportFlags: (flags) =>
    set((s) => {
      const nextRotated = flags.viewRotated ?? s.viewRotated;
      const firstRotated =
        nextRotated &&
        !s.viewRotated &&
        typeof sessionStorage !== 'undefined' &&
        !sessionStorage.getItem('pass-go-rotate-hint-seen');
      return {
        viewRotated: nextRotated,
        isFullscreen: flags.isFullscreen ?? s.isFullscreen,
        isMobile: flags.isMobile ?? s.isMobile,
        showRotateHint: firstRotated ? true : s.showRotateHint,
      };
    }),

  dismissRotateHint: () => {
    if (typeof sessionStorage !== 'undefined') {
      sessionStorage.setItem('pass-go-rotate-hint-seen', '1');
    }
    set({ showRotateHint: false });
  },

  setWebglSupported: (webglSupported) => set({ webglSupported }),
  setConnectionStatus: (connectionStatus) => set({ connectionStatus }),
  clearError: () => set({ errorBanner: null }),

  returnHome: () => {
    clearAnimTimer();
    const cur = get();
    if (cur.mode === 'multiplayer' && cur.transport) {
      cur.transport.send({ type: 'room.leave' });
      cur.transport.close();
      const local = new LocalTransport();
      get().attachTransport(local);
    }
    void loadLocalGame().then((saved) => set({ savedGame: saved }));
    set({
      screen: 'home',
      roomState: null,
      publicState: null,
      pendingSnapshot: null,
      eventQueue: [],
      activeAnim: null,
      pendingAnnouncement: null,
      activeCardEvent: null,
      activeModal: null,
      selectedTile: null,
      errorBanner: null,
      botTakeover: false,
      serverNotice: null,
    });
  },
}));
