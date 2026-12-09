import { useEffect, useState } from 'react';
import { useGameStore } from '../store/gameStore';
import { en } from '../i18n/en';
import { Modals } from './Modals';
import { AnnouncementModal } from './AnnouncementModal';
import { CharacterAvatar } from '../components/CharacterAvatar';
import {
  BoltIcon,
  CameraIcon,
  ChatIcon,
  CoinIcon,
  DiceIcon,
  GavelIcon,
  HouseIcon,
  SettingsIcon,
  SkipIcon,
  TicketIcon,
  TradeIcon,
} from '../components/Icons';

export function GameHud() {
  const publicState = useGameStore((s) => s.publicState);
  const boardData = useGameStore((s) => s.boardData);
  const legalActions = useGameStore((s) => s.legalActions);
  const myPlayerId = useGameStore((s) => s.myPlayerId);
  const sendAction = useGameStore((s) => s.sendAction);
  const sendChat = useGameStore((s) => s.sendChat);
  const gameLog = useGameStore((s) => s.gameLog);
  const chatMessages = useGameStore((s) => s.chatMessages);
  const errorBanner = useGameStore((s) => s.errorBanner);
  const clearError = useGameStore((s) => s.clearError);
  const botTakeover = useGameStore((s) => s.botTakeover);
  const serverNotice = useGameStore((s) => s.serverNotice);
  const setActiveModal = useGameStore((s) => s.setActiveModal);
  const topDownCamera = useGameStore((s) => s.topDownCamera);
  const toggleTopDownCamera = useGameStore((s) => s.toggleTopDownCamera);
  const skipAnimations = useGameStore((s) => s.skipAnimations);
  const setSkipAnimations = useGameStore((s) => s.setSkipAnimations);
  const fastBots = useGameStore((s) => s.fastBots);
  const setFastBots = useGameStore((s) => s.setFastBots);
  const isMobile = useGameStore((s) => s.isMobile);
  const returnHome = useGameStore((s) => s.returnHome);
  const moneyFloats = useGameStore((s) => s.moneyFloats);

  const [drawerOpen, setDrawerOpen] = useState(false);
  const [drawerTab, setDrawerTab] = useState<'log' | 'chat'>('log');
  const [chatInput, setChatInput] = useState('');
  const [expandedPlayer, setExpandedPlayer] = useState<number | null>(null);

  // Keyboard shortcuts: Space to Roll, Enter to Buy/EndTurn (paused while an announcement modal is up)
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
      const st = useGameStore.getState();
      if (st.pendingAnnouncement) return;
      const legal = st.legalActions;
      if (e.code === 'Space' && legal.some((a) => a.type === 'ROLL_DICE')) {
        e.preventDefault();
        st.sendAction({ type: 'ROLL_DICE' });
      } else if (e.key === 'Enter') {
        if (legal.some((a) => a.type === 'BUY')) {
          st.sendAction({ type: 'BUY' });
        } else if (legal.some((a) => a.type === 'END_TURN')) {
          st.sendAction({ type: 'END_TURN' });
        }
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  if (!publicState) return null;

  const canRoll = legalActions.some((a) => a.type === 'ROLL_DICE');
  const buyAction = legalActions.find((a) => a.type === 'BUY');
  const declineAction = legalActions.find((a) => a.type === 'DECLINE');
  const canEndTurn = legalActions.some((a) => a.type === 'END_TURN');
  const canPayFine = legalActions.some((a) => a.type === 'PAY_JAIL_FINE');
  const canUseCard = legalActions.some((a) => a.type === 'USE_JAIL_CARD');
  const canManage = legalActions.some(
    (a) =>
      a.type === 'BUILD' ||
      a.type === 'SELL_BUILDING' ||
      a.type === 'MORTGAGE' ||
      a.type === 'UNMORTGAGE',
  );
  const canTrade = legalActions.some(
    (a) => a.type === 'PROPOSE_TRADE' || a.type === 'ACCEPT_TRADE',
  );
  const hasIncomingTrade = publicState.trades.some((t) => t.to === myPlayerId);
  const canBankrupt = legalActions.some((a) => a.type === 'DECLARE_BANKRUPTCY');

  const isMyTurn = publicState.turn.current === myPlayerId;
  const activePlayer = publicState.players.find((p) => p.id === publicState.turn.current);
  const recentFloats = moneyFloats.filter((f) => Date.now() - f.createdAt < 2400);

  return (
    <div
      className="pointer-events-none fixed inset-0 z-20 flex flex-col justify-between"
      style={{
        paddingTop: 'max(0.45rem, env(safe-area-inset-top))',
        paddingBottom: 'max(0.45rem, env(safe-area-inset-bottom))',
        paddingLeft: 'max(0.5rem, env(safe-area-inset-left))',
        paddingRight: 'max(0.5rem, env(safe-area-inset-right))',
      }}
    >
      {/* Minimal Split Corner Top Bar — leaves the entire top-center 3D diorama wide open! */}
      <div className="flex items-start justify-between gap-2">
        {/* Top-Left Compact Turn & Status Pill */}
        <div className="toy-pill pointer-events-auto flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[11px] text-slate-800">
          <span className="rounded-full bg-gradient-to-b from-rose-500 to-red-600 px-2 py-0.5 font-display text-xs font-black text-white shadow-xs">
            {en.appTitle}
          </span>
          <span className="font-display font-black text-sky-800">
            {en.hud.turnLabel} #{publicState.turn.number}
          </span>
          <span className="hidden text-slate-300 sm:inline">•</span>
          <span className="hidden font-extrabold sm:inline">
            {isMyTurn ? (
              <strong className="text-emerald-600">{en.hud.yourTurn}</strong>
            ) : (
              <span className="text-slate-600">{activePlayer?.name}</span>
            )}
          </span>
          {publicState.config.freeParkingJackpot && (
            <span className="inline-flex items-center gap-0.5 rounded-full bg-amber-100 px-2 py-0.5 font-black text-amber-800">
              <CoinIcon className="h-3 w-3" />${publicState.bank.freeParkingPot}
            </span>
          )}
        </div>

        {/* Top-Right Compact Tool Pill */}
        <div className="toy-pill pointer-events-auto flex items-center gap-1 rounded-full px-1.5 py-1 text-[11px] text-slate-700">
          <button
            type="button"
            onClick={toggleTopDownCamera}
            title={topDownCamera ? en.hud.orbitView : en.hud.topDown}
            className="inline-flex items-center gap-1 rounded-full px-2 py-0.5 font-extrabold hover:bg-sky-100/80"
          >
            <CameraIcon className="h-3.5 w-3.5 text-sky-600" />
            <span className="hidden sm:inline">{topDownCamera ? 'Orbit' : 'Top'}</span>
          </button>
          <button
            type="button"
            onClick={() => setFastBots(!fastBots)}
            className={`inline-flex items-center gap-0.5 rounded-full px-2 py-0.5 font-extrabold transition ${
              fastBots ? 'bg-amber-400 text-amber-950' : 'hover:bg-amber-100/80'
            }`}
          >
            <BoltIcon className="h-3 w-3" />
            <span>Fast</span>
          </button>
          <button
            type="button"
            onClick={() => setSkipAnimations(!skipAnimations)}
            className={`hidden items-center gap-0.5 rounded-full px-2 py-0.5 font-extrabold transition sm:inline-flex ${
              skipAnimations ? 'bg-sky-500 text-white' : 'hover:bg-sky-100/80'
            }`}
          >
            <SkipIcon className="h-3 w-3" />
            <span>Skip</span>
          </button>
          <button
            type="button"
            onClick={() => setDrawerOpen((v) => !v)}
            className={`inline-flex items-center gap-0.5 rounded-full px-2 py-0.5 font-extrabold transition ${
              drawerOpen ? 'bg-teal-500 text-white' : 'hover:bg-teal-100/80'
            }`}
          >
            <ChatIcon className="h-3.5 w-3.5" />
            <span className="hidden md:inline">{drawerOpen ? 'Hide' : 'Log'}</span>
          </button>
          <button
            type="button"
            onClick={() => setActiveModal('settings')}
            className="inline-flex items-center justify-center rounded-full p-1 hover:bg-slate-200/70"
            aria-label="Settings"
          >
            <SettingsIcon className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onClick={returnHome}
            className="rounded-full bg-rose-500 px-2.5 py-0.5 font-extrabold text-white hover:bg-rose-600"
          >
            {en.hud.leaveGame}
          </button>
        </div>
      </div>

      {/* Transient Status Banners */}
      {(serverNotice || botTakeover || errorBanner) && (
        <div className="pointer-events-none mx-auto mt-1 flex flex-col items-center gap-1">
          {serverNotice && (
            <div className="pointer-events-auto rounded-full border-2 border-amber-300 bg-amber-50/95 px-3 py-0.5 text-[11px] font-extrabold text-amber-900 shadow">
              {serverNotice}
            </div>
          )}
          {botTakeover && (
            <div className="pointer-events-auto rounded-full border-2 border-sky-300 bg-sky-50/95 px-3 py-0.5 text-[11px] font-extrabold text-sky-900 shadow">
              {en.hud.botTakeoverBanner}
            </div>
          )}
          {errorBanner && (
            <div className="pointer-events-auto flex items-center gap-2 rounded-full border-2 border-rose-400 bg-rose-50/95 px-3 py-0.5 text-[11px] font-extrabold text-rose-700 shadow">
              <span>{errorBanner}</span>
              <button type="button" onClick={clearError} className="font-black text-rose-500">
                ✕
              </button>
            </div>
          )}
        </div>
      )}

      {/* Middle Area: Slim Left Player Strip + Collapsible Right Log/Chat Drawer */}
      <div className="relative flex flex-1 items-start justify-between py-1.5">
        <div className="pointer-events-auto flex max-h-[60dvh] flex-col gap-1.5 overflow-y-auto pr-1">
          {publicState.players.map((p) => {
            const isTurn = publicState.turn.current === p.id;
            const ownedGroups = boardData
              ? boardData.groups
                  .map((g) => ({
                    hex: g.hex,
                    badge: g.badge,
                    count: g.tiles.filter((idx) => publicState.tiles[idx]?.owner === p.id).length,
                    total: g.tiles.length,
                  }))
                  .filter((g) => g.count > 0)
              : [];
            const myFloat = recentFloats.find((f) => f.playerId === p.id);
            const expanded = expandedPlayer === p.id;

            return (
              <button
                key={p.id}
                type="button"
                onClick={() => setExpandedPlayer(expanded ? null : p.id)}
                className={`relative flex flex-col rounded-2xl border-2 px-2 py-1 text-left transition ${
                  p.bankrupt
                    ? 'border-slate-300/80 bg-white/50 opacity-50'
                    : isTurn
                      ? 'border-amber-400 bg-white/95 shadow-md ring-2 ring-amber-300/60'
                      : 'border-white/85 bg-white/82 shadow-sm hover:bg-white/95'
                } ${isMobile ? 'w-30' : 'w-38'}`}
              >
                <div className="flex items-center gap-1.5">
                  <CharacterAvatar characterId={p.character} size="xs" />
                  <div className="min-w-0 flex-1">
                    <div className="truncate text-[11px] leading-tight font-black text-slate-800">
                      {p.name}
                    </div>
                    <div className="flex items-center gap-0.5 font-mono text-[11px] leading-tight font-black text-emerald-600">
                      <CoinIcon className="h-3 w-3 shrink-0" />${p.cash}
                    </div>
                  </div>
                  {isTurn && !p.bankrupt && (
                    <span className="h-2 w-2 shrink-0 rounded-full bg-emerald-500 ring-2 ring-emerald-200" />
                  )}
                </div>

                {myFloat && (
                  <span
                    key={myFloat.id}
                    className={`animate-money-float pointer-events-none absolute -top-2 right-1.5 rounded-full border border-white px-1.5 py-0.5 text-[10px] font-black shadow ${
                      myFloat.delta >= 0
                        ? 'bg-emerald-500 text-white'
                        : 'bg-rose-500 text-white'
                    }`}
                  >
                    {myFloat.delta >= 0 ? `+$${myFloat.delta}` : `-$${Math.abs(myFloat.delta)}`}
                  </span>
                )}

                {/* Compact dot row for owned sets / jail / cards (full labels shown on click!) */}
                {(p.jail.inJail || p.bankrupt || !p.connected || p.jailCards.length > 0 || ownedGroups.length > 0) && (
                  <div className="mt-1 flex flex-wrap items-center gap-1">
                    {p.jail.inJail && (
                      <span className="rounded-full bg-orange-500 px-1.5 text-[9px] font-black text-white">
                        Jail
                      </span>
                    )}
                    {p.bankrupt && (
                      <span className="rounded-full bg-rose-600 px-1.5 text-[9px] font-black text-white">
                        Out
                      </span>
                    )}
                    {!p.connected && !p.isBot && (
                      <span className="rounded-full bg-slate-200 px-1 text-[9px] font-black text-slate-600">
                        Off
                      </span>
                    )}
                    {p.jailCards.length > 0 && (
                      <span className="inline-flex items-center rounded-full bg-amber-400 px-1 text-[9px] font-black text-amber-950">
                        <TicketIcon className="h-2.5 w-2.5" />
                      </span>
                    )}
                    {ownedGroups.map((g) => (
                      <span
                        key={g.badge}
                        className="inline-block h-2.5 w-2.5 rounded-full border border-white shadow-xs"
                        style={{ backgroundColor: g.hex }}
                        title={`Group ${g.badge}: ${g.count}/${g.total}`}
                      />
                    ))}
                  </div>
                )}

                {expanded && boardData && (
                  <div className="mt-1 border-t border-slate-200/80 pt-1 text-[10px] font-bold text-slate-500">
                    <div>{boardData.tiles[p.position]?.name}</div>
                    {ownedGroups.length > 0 && (
                      <div className="mt-0.5 flex flex-wrap gap-1">
                        {ownedGroups.map((g) => (
                          <span
                            key={g.badge}
                            className="rounded px-1 font-mono text-[9px] font-black text-white"
                            style={{ backgroundColor: g.hex }}
                          >
                            {g.badge}:{g.count}/{g.total}
                          </span>
                        ))}
                      </div>
                    )}
                  </div>
                )}
              </button>
            );
          })}
        </div>

        {/* Collapsible Right Log/Chat Drawer */}
        {drawerOpen && (
          <div className="toy-panel animate-soft-pop pointer-events-auto flex h-60 w-68 flex-col overflow-hidden rounded-2xl text-xs text-slate-800">
            <div className="flex border-b border-slate-200/80 bg-slate-50/90">
              <button
                type="button"
                onClick={() => setDrawerTab('log')}
                className={`flex-1 py-1.5 font-display text-xs font-black ${
                  drawerTab === 'log'
                    ? 'border-b-2 border-emerald-500 bg-white text-emerald-700'
                    : 'text-slate-500'
                }`}
              >
                {en.hud.logTab}
              </button>
              <button
                type="button"
                onClick={() => setDrawerTab('chat')}
                className={`flex-1 py-1.5 font-display text-xs font-black ${
                  drawerTab === 'chat'
                    ? 'border-b-2 border-sky-500 bg-white text-sky-700'
                    : 'text-slate-500'
                }`}
              >
                {en.hud.chatTab}
              </button>
            </div>

            {drawerTab === 'log' ? (
              <div
                aria-live="polite"
                className="flex-1 space-y-1 overflow-y-auto p-2 text-[11px] font-semibold text-slate-700"
              >
                {gameLog.length === 0 ? (
                  <div className="text-slate-400">Match started.</div>
                ) : (
                  [...gameLog].reverse().map((entry) => (
                    <div key={entry.id} className="border-b border-slate-100 pb-1">
                      {entry.text}
                    </div>
                  ))
                )}
              </div>
            ) : (
              <div className="flex flex-1 flex-col overflow-hidden">
                <div className="flex-1 space-y-1 overflow-y-auto p-2 text-[11px] font-semibold text-slate-700">
                  {chatMessages.map((m) => (
                    <div key={m.id}>
                      <strong className="text-sky-600">{m.from}: </strong>
                      <span>{m.text}</span>
                    </div>
                  ))}
                </div>
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    if (!chatInput.trim()) return;
                    sendChat(chatInput);
                    setChatInput('');
                  }}
                  className="flex border-t border-slate-200/80 p-1"
                >
                  <input
                    type="text"
                    maxLength={200}
                    value={chatInput}
                    onChange={(e) => setChatInput(e.target.value)}
                    placeholder={en.hud.chatPlaceholder}
                    className="flex-1 rounded-l-lg bg-slate-100 px-2 py-1 text-xs font-semibold outline-none"
                  />
                  <button
                    type="submit"
                    className="rounded-r-lg bg-sky-500 px-2.5 py-1 font-extrabold text-white"
                  >
                    {en.hud.sendChat}
                  </button>
                </form>
              </div>
            )}
          </div>
        )}
      </div>

      {/* Minimal Floating Action Buttons — no heavy background bar blocking the bottom corner! */}
      <div
        className={`pointer-events-auto flex flex-wrap items-center justify-center gap-2 ${
          isMobile ? 'fixed right-2 bottom-2 flex-col items-end' : 'mx-auto pb-0.5'
        }`}
      >
        {canPayFine && (
          <button
            type="button"
            onClick={() => sendAction({ type: 'PAY_JAIL_FINE' })}
            className="btn-3d min-h-[44px] rounded-full border-b-4 border-amber-700 bg-gradient-to-b from-amber-400 to-amber-500 px-4 py-1.5 font-display text-xs font-black text-amber-950 shadow-lg"
          >
            {en.hud.payFine}
          </button>
        )}

        {canUseCard && (
          <button
            type="button"
            onClick={() => sendAction({ type: 'USE_JAIL_CARD' })}
            className="btn-3d inline-flex min-h-[44px] items-center gap-1 rounded-full border-b-4 border-emerald-700 bg-gradient-to-b from-emerald-400 to-emerald-500 px-4 py-1.5 font-display text-xs font-black text-white shadow-lg"
          >
            <TicketIcon className="h-3.5 w-3.5" />
            {en.hud.useCard}
          </button>
        )}

        <button
          type="button"
          disabled={!canRoll}
          title={canRoll ? 'Spacebar' : en.errors.NOT_YOUR_TURN}
          onClick={() => sendAction({ type: 'ROLL_DICE' })}
          className={`btn-3d inline-flex min-h-[48px] items-center gap-1.5 rounded-full border-b-4 px-5 py-2 font-display text-sm font-black tracking-wide shadow-lg disabled:cursor-not-allowed disabled:border-slate-300 disabled:bg-white/80 disabled:bg-none disabled:text-slate-400 disabled:shadow-sm ${
            canRoll
              ? 'border-emerald-700 bg-gradient-to-b from-lime-400 via-emerald-500 to-emerald-600 text-white shadow-emerald-600/35 ring-3 ring-white/80'
              : 'border-slate-300 bg-white/80 text-slate-400'
          }`}
        >
          <DiceIcon className="h-5 w-5" />
          {en.hud.roll}
        </button>

        {buyAction && buyAction.type === 'BUY' && (
          <button
            type="button"
            onClick={() => sendAction({ type: 'BUY' })}
            className="btn-3d inline-flex min-h-[48px] items-center gap-1 rounded-full border-b-4 border-amber-700 bg-gradient-to-b from-amber-300 via-amber-400 to-amber-500 px-5 py-2 font-display text-sm font-black text-amber-950 shadow-lg ring-3 ring-white/80"
          >
            <CoinIcon className="h-4 w-4" />
            {en.hud.buy} (${buyAction.price})
          </button>
        )}

        {declineAction && (
          <button
            type="button"
            onClick={() => sendAction({ type: 'DECLINE' })}
            className="btn-3d inline-flex min-h-[44px] items-center gap-1 rounded-full border-b-4 border-orange-700 bg-gradient-to-b from-orange-400 to-orange-500 px-4 py-1.5 font-display text-xs font-black text-white shadow-lg"
          >
            {publicState.config.auctionsEnabled && <GavelIcon className="h-3.5 w-3.5" />}
            {publicState.config.auctionsEnabled ? en.hud.decline : en.hud.declineNoAuction}
          </button>
        )}

        <button
          type="button"
          disabled={!canManage}
          title={canManage ? en.hud.build : en.errors.INVALID_PHASE}
          onClick={() => setActiveModal('build')}
          className="btn-3d inline-flex min-h-[40px] items-center gap-1 rounded-full border-b-3 border-slate-300 bg-white/92 px-3.5 py-1.5 text-xs font-extrabold text-slate-700 shadow-md hover:bg-emerald-50 disabled:opacity-45"
        >
          <HouseIcon className="h-3.5 w-3.5" />
          <span className="hidden sm:inline">{en.hud.build}</span>
        </button>

        <button
          type="button"
          disabled={!canTrade && !hasIncomingTrade}
          title={canTrade ? en.hud.trade : en.errors.TRADE_NOT_ALLOWED}
          onClick={() => setActiveModal('trade')}
          className={`btn-3d inline-flex min-h-[40px] items-center gap-1 rounded-full border-b-3 px-3.5 py-1.5 text-xs font-extrabold shadow-md ${
            hasIncomingTrade
              ? 'animate-pulse border-emerald-700 bg-emerald-500 text-white'
              : 'border-slate-300 bg-white/92 text-slate-700 hover:bg-sky-50 disabled:opacity-45'
          }`}
        >
          <TradeIcon className="h-3.5 w-3.5 text-sky-600" />
          <span className="hidden sm:inline">{en.hud.trade}</span>
          {hasIncomingTrade ? ' (!)' : ''}
        </button>

        {canBankrupt && (
          <button
            type="button"
            onClick={() => setActiveModal('debt')}
            className="btn-3d min-h-[44px] rounded-full border-b-4 border-rose-800 bg-rose-600 px-4 py-1.5 font-display text-xs font-black text-white shadow-lg"
          >
            Resolve Debt
          </button>
        )}

        <button
          type="button"
          disabled={!canEndTurn}
          title={canEndTurn ? 'Enter' : en.errors.INVALID_PHASE}
          onClick={() => sendAction({ type: 'END_TURN' })}
          className={`btn-3d min-h-[46px] rounded-full border-b-4 px-5 py-2 font-display text-sm font-black shadow-lg disabled:cursor-not-allowed disabled:border-slate-300 disabled:bg-white/80 disabled:bg-none disabled:text-slate-400 disabled:shadow-sm ${
            canEndTurn
              ? 'border-sky-700 bg-gradient-to-b from-sky-400 to-sky-600 text-white ring-3 ring-white/80'
              : 'border-slate-300 bg-white/80 text-slate-400'
          }`}
        >
          {en.hud.endTurn}
        </button>
      </div>

      <Modals />
      <AnnouncementModal />
    </div>
  );
}
