import { useEffect, useState } from 'react';
import { useGameStore } from '../store/gameStore';
import { characterById } from '../data/characters';
import { en } from '../i18n/en';
import { Modals } from './Modals';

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
  const activeAnim = useGameStore((s) => s.activeAnim);

  const [drawerOpen, setDrawerOpen] = useState(false);
  const [drawerTab, setDrawerTab] = useState<'log' | 'chat'>('log');
  const [chatInput, setChatInput] = useState('');
  const [expandedPlayer, setExpandedPlayer] = useState<number | null>(null);

  // Keyboard shortcuts: Space to Roll, Enter to Buy/EndTurn
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
      const legal = useGameStore.getState().legalActions;
      if (e.code === 'Space' && legal.some((a) => a.type === 'ROLL_DICE')) {
        e.preventDefault();
        useGameStore.getState().sendAction({ type: 'ROLL_DICE' });
      } else if (e.key === 'Enter') {
        if (legal.some((a) => a.type === 'BUY')) {
          useGameStore.getState().sendAction({ type: 'BUY' });
        } else if (legal.some((a) => a.type === 'END_TURN')) {
          useGameStore.getState().sendAction({ type: 'END_TURN' });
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
        paddingTop: 'max(0.5rem, env(safe-area-inset-top))',
        paddingBottom: 'max(0.5rem, env(safe-area-inset-bottom))',
        paddingLeft: 'max(0.5rem, env(safe-area-inset-left))',
        paddingRight: 'max(0.5rem, env(safe-area-inset-right))',
      }}
    >
      {/* Top Status Bar */}
      <div className="pointer-events-auto flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-700/70 bg-slate-900/85 px-3 py-1.5 text-xs text-slate-100 backdrop-blur-md">
        <div className="flex items-center gap-3">
          <span className="font-black text-amber-400">{en.appTitle}</span>
          <span className="rounded bg-slate-800 px-2 py-0.5 font-mono">
            {en.hud.turnLabel} #{publicState.turn.number}
          </span>
          <span className="hidden text-slate-300 sm:inline">
            {isMyTurn ? (
              <strong className="text-emerald-400">{en.hud.yourTurn}</strong>
            ) : (
              `${activePlayer?.name ?? ''}’s turn`
            )}
          </span>
          {publicState.config.freeParkingJackpot && (
            <span className="rounded bg-amber-500/20 px-2 py-0.5 font-bold text-amber-300">
              Pot: ${publicState.bank.freeParkingPot}
            </span>
          )}
          <span className="hidden text-slate-400 md:inline">
            🏠 {publicState.bank.houses} · 🏨 {publicState.bank.hotels}
          </span>
        </div>

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={toggleTopDownCamera}
            className="rounded-lg bg-slate-800 px-2 py-1 font-semibold hover:bg-slate-700"
          >
            {topDownCamera ? '🎥 Orbit' : '🗺️ Top'}
          </button>
          <button
            type="button"
            onClick={() => setFastBots(!fastBots)}
            className={`rounded-lg px-2 py-1 font-semibold ${
              fastBots ? 'bg-amber-500 text-slate-950' : 'bg-slate-800 hover:bg-slate-700'
            }`}
          >
            ⚡ Fast
          </button>
          <button
            type="button"
            onClick={() => setSkipAnimations(!skipAnimations)}
            className={`hidden rounded-lg px-2 py-1 font-semibold sm:inline-block ${
              skipAnimations ? 'bg-sky-500 text-slate-950' : 'bg-slate-800 hover:bg-slate-700'
            }`}
          >
            ⏭ Skip
          </button>
          <button
            type="button"
            onClick={() => setDrawerOpen((v) => !v)}
            className="rounded-lg bg-slate-800 px-2 py-1 font-semibold hover:bg-slate-700"
          >
            💬 {drawerOpen ? 'Hide' : 'Log'}
          </button>
          <button
            type="button"
            onClick={() => setActiveModal('settings')}
            className="rounded-lg bg-slate-800 px-2 py-1 font-semibold hover:bg-slate-700"
            aria-label="Settings"
          >
            ⚙️
          </button>
          <button
            type="button"
            onClick={returnHome}
            className="rounded-lg bg-rose-900/80 px-2 py-1 font-semibold text-rose-100 hover:bg-rose-800"
          >
            {en.hud.leaveGame}
          </button>
        </div>
      </div>

      {/* Banners (errors, server notices, bot takeover) */}
      <div className="pointer-events-none mx-auto mt-1 flex flex-col items-center gap-1">
        {serverNotice && (
          <div className="pointer-events-auto rounded-lg border border-amber-400/50 bg-amber-950/90 px-3 py-1 text-xs font-bold text-amber-200">
            {serverNotice}
          </div>
        )}
        {botTakeover && (
          <div className="pointer-events-auto rounded-lg border border-sky-400/50 bg-sky-950/90 px-3 py-1 text-xs font-bold text-sky-200">
            🤖 {en.hud.botTakeoverBanner}
          </div>
        )}
        {errorBanner && (
          <div className="pointer-events-auto flex items-center gap-2 rounded-lg border border-rose-500/60 bg-rose-950/95 px-3 py-1.5 text-xs font-semibold text-rose-200 shadow-lg">
            <span>{errorBanner}</span>
            <button type="button" onClick={clearError} className="font-black text-rose-300">
              ✕
            </button>
          </div>
        )}
      </div>

      {/* Middle Area: Left Player Panels + Right Log/Chat Drawer */}
      <div className="relative flex flex-1 items-start justify-between py-2">
        {/* Left edge: Player panels */}
        <div className="pointer-events-auto flex max-h-[65dvh] flex-col gap-1.5 overflow-y-auto pr-1">
          {publicState.players.map((p) => {
            const ch = characterById(p.character);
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
                className={`relative flex flex-col rounded-xl border px-2.5 py-1.5 text-left transition backdrop-blur-md ${
                  p.bankrupt
                    ? 'border-slate-800 bg-slate-950/50 opacity-45'
                    : isTurn
                      ? 'border-amber-400 bg-slate-900/90 shadow-lg shadow-amber-500/15'
                      : 'border-slate-700/60 bg-slate-900/75 hover:border-slate-500'
                } ${isMobile ? 'w-36' : 'w-48'}`}
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5 truncate">
                    <span
                      className="inline-block h-3.5 w-3.5 shrink-0 rounded-full border border-white/40"
                      style={{ backgroundColor: ch.rimColor }}
                    />
                    <span className="truncate text-xs font-bold text-white">{p.name}</span>
                  </div>
                  <span className="font-mono text-xs font-black text-emerald-400">${p.cash}</span>
                </div>

                {myFloat && (
                  <span
                    className={`pointer-events-none absolute -top-2 right-2 rounded px-1.5 text-[11px] font-black shadow ${
                      myFloat.delta >= 0
                        ? 'bg-emerald-500 text-slate-950'
                        : 'bg-rose-600 text-white'
                    }`}
                  >
                    {myFloat.delta >= 0 ? `+$${myFloat.delta}` : `-$${Math.abs(myFloat.delta)}`}
                  </span>
                )}

                <div className="mt-1 flex flex-wrap items-center gap-1 text-[10px]">
                  {p.jail.inJail && (
                    <span className="rounded bg-orange-600/80 px-1.5 font-bold text-white">
                      Detention
                    </span>
                  )}
                  {p.bankrupt && (
                    <span className="rounded bg-rose-800 px-1.5 font-bold text-white">
                      {en.hud.bankruptBadge}
                    </span>
                  )}
                  {!p.connected && !p.isBot && (
                    <span className="rounded bg-slate-700 px-1.5 font-bold text-slate-300">
                      {en.hud.disconnectedBadge}
                    </span>
                  )}
                  {p.jailCards.length > 0 && (
                    <span className="rounded bg-amber-600/80 px-1.5 font-bold text-white">
                      🎫 ×{p.jailCards.length}
                    </span>
                  )}
                  {ownedGroups.map((g) => (
                    <span
                      key={g.badge}
                      className="rounded px-1 font-mono font-bold text-white"
                      style={{ backgroundColor: g.hex }}
                      title={`Group ${g.badge}: ${g.count}/${g.total}`}
                    >
                      {g.badge}:{g.count}/{g.total}
                    </span>
                  ))}
                </div>

                {expanded && boardData && (
                  <div className="mt-1.5 border-t border-slate-800 pt-1 text-[10px] text-slate-300">
                    Tile: {boardData.tiles[p.position]?.name}
                  </div>
                )}
              </button>
            );
          })}
        </div>

        {/* Right side: Collapsible Game Log + Chat drawer */}
        {drawerOpen && (
          <div className="pointer-events-auto flex h-64 w-72 flex-col rounded-xl border border-slate-700/80 bg-slate-900/92 text-xs text-slate-100 shadow-2xl backdrop-blur-md">
            <div className="flex border-b border-slate-800">
              <button
                type="button"
                onClick={() => setDrawerTab('log')}
                className={`flex-1 py-1.5 font-bold ${
                  drawerTab === 'log' ? 'bg-slate-800 text-amber-400' : 'text-slate-400'
                }`}
              >
                {en.hud.logTab}
              </button>
              <button
                type="button"
                onClick={() => setDrawerTab('chat')}
                className={`flex-1 py-1.5 font-bold ${
                  drawerTab === 'chat' ? 'bg-slate-800 text-sky-400' : 'text-slate-400'
                }`}
              >
                {en.hud.chatTab}
              </button>
            </div>

            {drawerTab === 'log' ? (
              <div
                aria-live="polite"
                className="flex-1 space-y-1 overflow-y-auto p-2 text-[11px] text-slate-300"
              >
                {gameLog.length === 0 ? (
                  <div className="text-slate-500">Match started.</div>
                ) : (
                  [...gameLog].reverse().map((entry) => (
                    <div key={entry.id} className="border-b border-slate-800/60 pb-1">
                      {entry.text}
                    </div>
                  ))
                )}
              </div>
            ) : (
              <div className="flex flex-1 flex-col overflow-hidden">
                <div className="flex-1 space-y-1 overflow-y-auto p-2 text-[11px]">
                  {chatMessages.map((m) => (
                    <div key={m.id}>
                      <strong className="text-sky-300">{m.from}: </strong>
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
                  className="flex border-t border-slate-800 p-1.5"
                >
                  <input
                    type="text"
                    maxLength={200}
                    value={chatInput}
                    onChange={(e) => setChatInput(e.target.value)}
                    placeholder={en.hud.chatPlaceholder}
                    className="flex-1 rounded-l-lg bg-slate-950 px-2 py-1 text-xs outline-none"
                  />
                  <button
                    type="submit"
                    className="rounded-r-lg bg-sky-500 px-2.5 py-1 font-bold text-slate-950"
                  >
                    {en.hud.sendChat}
                  </button>
                </form>
              </div>
            )}
          </div>
        )}
      </div>

      {/* Action Bar: bottom bar on desktop, right thumb column on compact mobile landscape */}
      <div
        className={`pointer-events-auto flex flex-wrap items-center justify-center gap-2 ${
          isMobile
            ? 'fixed right-2 bottom-2 flex-col items-end'
            : 'mx-auto rounded-2xl border border-slate-700/70 bg-slate-900/90 px-3 py-2 shadow-2xl backdrop-blur-md'
        }`}
      >
        {canPayFine && (
          <button
            type="button"
            onClick={() => sendAction({ type: 'PAY_JAIL_FINE' })}
            className="min-h-[48px] rounded-xl bg-amber-600 px-4 py-2 text-xs font-black text-white shadow hover:bg-amber-500 active:scale-95"
          >
            {en.hud.payFine}
          </button>
        )}

        {canUseCard && (
          <button
            type="button"
            onClick={() => sendAction({ type: 'USE_JAIL_CARD' })}
            className="min-h-[48px] rounded-xl bg-emerald-600 px-4 py-2 text-xs font-black text-white shadow hover:bg-emerald-500 active:scale-95"
          >
            🎫 {en.hud.useCard}
          </button>
        )}

        <button
          type="button"
          disabled={!canRoll}
          title={canRoll ? 'Spacebar' : en.errors.NOT_YOUR_TURN}
          onClick={() => sendAction({ type: 'ROLL_DICE' })}
          className="min-h-[48px] rounded-xl bg-amber-500 px-5 py-2 text-sm font-black text-slate-950 shadow-lg hover:bg-amber-400 active:scale-95 disabled:cursor-not-allowed disabled:bg-slate-800 disabled:text-slate-500"
        >
          🎲 {en.hud.roll}
        </button>

        {buyAction && buyAction.type === 'BUY' && (
          <button
            type="button"
            onClick={() => sendAction({ type: 'BUY' })}
            className="min-h-[48px] rounded-xl bg-emerald-500 px-5 py-2 text-sm font-black text-slate-950 shadow-lg hover:bg-emerald-400 active:scale-95"
          >
            {en.hud.buy} (${buyAction.price})
          </button>
        )}

        {declineAction && (
          <button
            type="button"
            onClick={() => sendAction({ type: 'DECLINE' })}
            className="min-h-[48px] rounded-xl bg-orange-500 px-4 py-2 text-sm font-black text-slate-950 shadow hover:bg-orange-400 active:scale-95"
          >
            {publicState.config.auctionsEnabled ? `🔨 ${en.hud.decline}` : en.hud.declineNoAuction}
          </button>
        )}

        <button
          type="button"
          disabled={!canManage}
          title={canManage ? en.hud.build : en.errors.INVALID_PHASE}
          onClick={() => setActiveModal('build')}
          className="min-h-[48px] rounded-xl bg-slate-800 px-4 py-2 text-xs font-bold text-slate-100 hover:bg-slate-700 disabled:opacity-40"
        >
          🏗️ {en.hud.build}
        </button>

        <button
          type="button"
          disabled={!canTrade && !hasIncomingTrade}
          title={canTrade ? en.hud.trade : en.errors.TRADE_NOT_ALLOWED}
          onClick={() => setActiveModal('trade')}
          className={`min-h-[48px] rounded-xl px-4 py-2 text-xs font-bold ${
            hasIncomingTrade
              ? 'animate-pulse bg-emerald-600 text-white'
              : 'bg-slate-800 text-slate-100 hover:bg-slate-700 disabled:opacity-40'
          }`}
        >
          🤝 {en.hud.trade}
          {hasIncomingTrade ? ' (!)' : ''}
        </button>

        {canBankrupt && (
          <button
            type="button"
            onClick={() => setActiveModal('debt')}
            className="min-h-[48px] rounded-xl bg-rose-600 px-4 py-2 text-xs font-black text-white shadow hover:bg-rose-500"
          >
            ⚠️ Resolve Debt
          </button>
        )}

        <button
          type="button"
          disabled={!canEndTurn}
          title={canEndTurn ? 'Enter' : en.errors.INVALID_PHASE}
          onClick={() => sendAction({ type: 'END_TURN' })}
          className="min-h-[48px] rounded-xl bg-sky-500 px-5 py-2 text-sm font-black text-slate-950 shadow-lg hover:bg-sky-400 active:scale-95 disabled:cursor-not-allowed disabled:bg-slate-800 disabled:text-slate-500"
        >
          {en.hud.endTurn}
        </button>

        {activeAnim && (
          <span className="hidden text-[11px] font-semibold text-amber-300 md:inline">
            Playing...
          </span>
        )}
      </div>

      <Modals />
    </div>
  );
}
