import { useEffect, useState } from 'react';
import { useGameStore, type QualityTier } from '../store/gameStore';
import { en } from '../i18n/en';
import type { TradeTerms } from '../generated';

export function Modals() {
  const activeModal = useGameStore((s) => s.activeModal);
  const setActiveModal = useGameStore((s) => s.setActiveModal);
  const selectedTile = useGameStore((s) => s.selectedTile);
  const setSelectedTile = useGameStore((s) => s.setSelectedTile);
  const publicState = useGameStore((s) => s.publicState);
  const boardData = useGameStore((s) => s.boardData);
  const legalActions = useGameStore((s) => s.legalActions);
  const myPlayerId = useGameStore((s) => s.myPlayerId);
  const sendAction = useGameStore((s) => s.sendAction);

  const skipAnimations = useGameStore((s) => s.skipAnimations);
  const setSkipAnimations = useGameStore((s) => s.setSkipAnimations);
  const fastBots = useGameStore((s) => s.fastBots);
  const setFastBots = useGameStore((s) => s.setFastBots);
  const qualityTier = useGameStore((s) => s.qualityTier);
  const setQualityTier = useGameStore((s) => s.setQualityTier);
  const batterySaver = useGameStore((s) => s.batterySaver);
  const setBatterySaver = useGameStore((s) => s.setBatterySaver);
  const muted = useGameStore((s) => s.muted);
  const setMuted = useGameStore((s) => s.setMuted);

  const [bidInput, setBidInput] = useState(1);
  const [tradePartner, setTradePartner] = useState<number>(1);
  const [giveCash, setGiveCash] = useState(0);
  const [receiveCash, setReceiveCash] = useState(0);
  const [giveTiles, setGiveTiles] = useState<number[]>([]);
  const [receiveTiles, setReceiveTiles] = useState<number[]>([]);

  // Esc key closes dismissible modals
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && activeModal !== 'auction' && activeModal !== 'debt') {
        setSelectedTile(null);
        setActiveModal(null);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [activeModal, setActiveModal, setSelectedTile]);

  if (!activeModal) return null;

  const isMobile = useGameStore.getState().isMobile;
  const containerClass = isMobile
    ? 'pointer-events-auto fixed top-0 right-0 bottom-0 z-30 w-[60%] max-w-md overflow-y-auto border-l border-slate-700 bg-slate-900/95 p-4 text-slate-100 shadow-2xl backdrop-blur-md'
    : 'pointer-events-auto fixed top-1/2 left-1/2 z-30 max-h-[86dvh] w-[92vw] max-w-lg -translate-x-1/2 -translate-y-1/2 overflow-y-auto rounded-2xl border border-slate-700 bg-slate-900/95 p-5 text-slate-100 shadow-2xl backdrop-blur-md';

  // --- PROPERTY CARD MODAL ---
  if (activeModal === 'property' && selectedTile !== null && boardData && publicState) {
    const tile = boardData.tiles[selectedTile];
    const ts = publicState.tiles[selectedTile];
    const owner = ts?.owner !== null ? publicState.players.find((p) => p.id === ts.owner) : null;
    const canBuild = legalActions.find((a) => a.type === 'BUILD' && a.tile === selectedTile);
    const canSell = legalActions.find((a) => a.type === 'SELL_BUILDING' && a.tile === selectedTile);
    const canMort = legalActions.find((a) => a.type === 'MORTGAGE' && a.tile === selectedTile);
    const canUnmort = legalActions.find((a) => a.type === 'UNMORTGAGE' && a.tile === selectedTile);

    const group =
      tile.kind.kind === 'STREET'
        ? boardData.groups.find((g) => g.id === (tile.kind as { group: number }).group)
        : null;

    return (
      <div className={containerClass}>
        <div
          className="flex items-center justify-between rounded-xl px-4 py-3"
          style={{ backgroundColor: group?.hex ?? '#1e293b' }}
        >
          <div>
            <div className="text-[11px] font-bold uppercase tracking-wider text-white/80">
              {group ? `${group.name} (${group.badge})` : tile.kind.kind}
            </div>
            <h2 className="text-lg font-black text-white">{tile.name}</h2>
          </div>
          <button
            type="button"
            onClick={() => setSelectedTile(null)}
            className="rounded-lg bg-black/30 px-2.5 py-1 text-sm font-bold text-white hover:bg-black/50"
          >
            ✕
          </button>
        </div>

        <div className="mt-3 space-y-2 text-sm">
          <div className="flex justify-between">
            <span className="text-slate-400">{en.modals.owner}</span>
            <span className="font-bold">
              {owner ? owner.name : en.modals.unowned}
              {ts?.mortgaged && (
                <span className="ml-2 rounded bg-rose-700 px-1.5 py-0.5 text-[10px] font-black">
                  {en.modals.mortgaged}
                </span>
              )}
            </span>
          </div>

          {tile.kind.kind === 'STREET' && (() => {
            const street = tile.kind;
            return (
              <>
                <div className="flex justify-between">
                  <span className="text-slate-400">{en.modals.price}</span>
                  <span className="font-bold">${street.price}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-400">{en.modals.houseCost}</span>
                  <span className="font-bold">${street.houseCost}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-400">{en.modals.mortgageValue}</span>
                  <span className="font-bold">${street.mortgage}</span>
                </div>
                <div className="mt-2 rounded-xl border border-slate-800 bg-slate-950/70 p-3 text-xs">
                  <div className="mb-1.5 font-bold text-amber-400">{en.modals.rentTable}</div>
                  <div className="grid grid-cols-2 gap-y-1">
                    <span>{en.modals.baseRent}</span>
                    <span className="text-right font-mono">${street.rents[0]}</span>
                    <span>{en.modals.fullSetRent}</span>
                    <span className="text-right font-mono">${street.rents[0] * 2}</span>
                    {[1, 2, 3, 4].map((h) => (
                      <div key={h} className="contents">
                        <span>
                          {h} {en.modals.houses}
                        </span>
                        <span className="text-right font-mono">${street.rents[h]}</span>
                      </div>
                    ))}
                    <span className="font-bold text-amber-300">{en.modals.hotel}</span>
                    <span className="text-right font-mono font-bold text-amber-300">
                      ${street.rents[5]}
                    </span>
                  </div>
                </div>
              </>
            );
          })()}

          {tile.kind.kind === 'STATION' && (
            <div className="rounded-xl border border-slate-800 bg-slate-950/70 p-3 text-xs">
              <div className="mb-1 font-bold text-amber-400">
                Price ${tile.kind.price} · Mortgage ${tile.kind.mortgage}
              </div>
              <div>1 Station: $25 · 2: $50 · 3: $100 · 4: $200</div>
            </div>
          )}

          {tile.kind.kind === 'UTILITY' && (
            <div className="rounded-xl border border-slate-800 bg-slate-950/70 p-3 text-xs">
              <div className="mb-1 font-bold text-amber-400">
                Price ${tile.kind.price} · Mortgage ${tile.kind.mortgage}
              </div>
              <div>1 Utility: 4× dice roll · Both Utilities: 10× dice roll</div>
            </div>
          )}

          <div className="mt-3 flex flex-wrap gap-2">
            {canBuild && canBuild.type === 'BUILD' && (
              <button
                type="button"
                onClick={() => sendAction({ type: 'BUILD', tile: selectedTile })}
                className="flex-1 rounded-xl bg-emerald-600 px-3 py-2 text-xs font-bold hover:bg-emerald-500"
              >
                Build (${canBuild.cost})
              </button>
            )}
            {canSell && canSell.type === 'SELL_BUILDING' && (
              <button
                type="button"
                onClick={() => sendAction({ type: 'SELL_BUILDING', tile: selectedTile })}
                className="flex-1 rounded-xl bg-amber-600 px-3 py-2 text-xs font-bold hover:bg-amber-500"
              >
                Sell Building (+${canSell.refund})
              </button>
            )}
            {canMort && canMort.type === 'MORTGAGE' && (
              <button
                type="button"
                onClick={() => sendAction({ type: 'MORTGAGE', tile: selectedTile })}
                className="flex-1 rounded-xl bg-slate-700 px-3 py-2 text-xs font-bold hover:bg-slate-600"
              >
                Mortgage (+${canMort.value})
              </button>
            )}
            {canUnmort && canUnmort.type === 'UNMORTGAGE' && (
              <button
                type="button"
                onClick={() => sendAction({ type: 'UNMORTGAGE', tile: selectedTile })}
                className="flex-1 rounded-xl bg-sky-600 px-3 py-2 text-xs font-bold hover:bg-sky-500"
              >
                Unmortgage (-${canUnmort.cost})
              </button>
            )}
          </div>
        </div>
      </div>
    );
  }

  // --- LIVE AUCTION MODAL ---
  if (
    activeModal === 'auction' &&
    publicState?.pending?.kind === 'AUCTION' &&
    boardData
  ) {
    const a = publicState.pending;
    const tile = boardData.tiles[a.tile];
    const currentBidderId = a.activeBidders[a.currentBidderIdx];
    const currentBidder = publicState.players.find((p) => p.id === currentBidderId);
    const highestBidder =
      a.highestBidder !== null
        ? publicState.players.find((p) => p.id === a.highestBidder)
        : null;
    const bidTemplate = legalActions.find((act) => act.type === 'BID');
    const canPass = legalActions.some((act) => act.type === 'PASS_AUCTION');
    const minBid =
      bidTemplate && bidTemplate.type === 'BID' ? bidTemplate.min_amount : a.highestBid + 1;
    const maxBid = bidTemplate && bidTemplate.type === 'BID' ? bidTemplate.max_amount : 0;
    const effectiveBid = Math.max(minBid, Math.min(bidInput, maxBid || minBid));

    return (
      <div className={containerClass}>
        <div className="flex items-center justify-between border-b border-slate-800 pb-2">
          <h2 className="text-lg font-black text-amber-400">🔨 {en.modals.auctionTitle}</h2>
          <span className="rounded-lg bg-slate-800 px-2 py-1 text-xs font-bold">
            {tile?.name}
          </span>
        </div>

        <div className="mt-3 rounded-xl border border-slate-800 bg-slate-950/80 p-3 text-center">
          <div className="text-xs text-slate-400">{en.modals.highestBid}</div>
          <div className="text-3xl font-black text-emerald-400">
            {a.highestBid > 0 ? `$${a.highestBid}` : '$0'}
          </div>
          <div className="text-xs text-slate-300">
            {highestBidder ? `Leading: ${highestBidder.name}` : en.modals.noBidsYet}
          </div>
          <div className="mt-2 text-xs font-semibold text-sky-300">
            {en.modals.currentBidder}: {currentBidder?.name ?? '—'}
          </div>
        </div>

        {bidTemplate || canPass ? (
          <div className="mt-4 space-y-3">
            {bidTemplate && bidTemplate.type === 'BID' && (
              <>
                <div className="flex gap-2">
                  {[1, 10, 25, 50].map((inc) => {
                    const target = a.highestBid + inc;
                    const disabled = target > maxBid;
                    return (
                      <button
                        key={inc}
                        type="button"
                        disabled={disabled}
                        onClick={() => sendAction({ type: 'BID', amount: Math.max(minBid, target) })}
                        className="flex-1 rounded-xl bg-emerald-600 py-2.5 text-xs font-black text-white hover:bg-emerald-500 disabled:opacity-35"
                      >
                        +${inc} (${Math.max(minBid, target)})
                      </button>
                    );
                  })}
                </div>
                <div className="flex gap-2">
                  <input
                    type="number"
                    min={minBid}
                    max={maxBid}
                    value={effectiveBid}
                    onChange={(e) => setBidInput(Number(e.target.value))}
                    className="w-28 rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-center font-mono text-sm"
                  />
                  <button
                    type="button"
                    onClick={() => sendAction({ type: 'BID', amount: effectiveBid })}
                    className="flex-1 rounded-xl bg-amber-500 py-2 text-sm font-black text-slate-950 hover:bg-amber-400"
                  >
                    {en.hud.placeBid} (${effectiveBid})
                  </button>
                </div>
              </>
            )}
            <button
              type="button"
              onClick={() => sendAction({ type: 'PASS_AUCTION' })}
              className="w-full rounded-xl bg-rose-700 py-2.5 text-sm font-bold text-white hover:bg-rose-600"
            >
              {en.hud.passAuction}
            </button>
          </div>
        ) : (
          <p className="mt-4 text-center text-xs text-slate-400">
            Waiting for {currentBidder?.name} to bid...
          </p>
        )}
      </div>
    );
  }

  // --- BUILD & MORTGAGE MANAGER ---
  if (activeModal === 'build' && boardData && publicState && myPlayerId !== null) {
    const myOwnedTiles = boardData.tiles.filter(
      (t) => publicState.tiles[t.index]?.owner === myPlayerId,
    );
    return (
      <div className={containerClass}>
        <div className="flex items-center justify-between border-b border-slate-800 pb-2">
          <h2 className="text-lg font-black text-amber-400">🏗️ {en.hud.build}</h2>
          <button
            type="button"
            onClick={() => setActiveModal(null)}
            className="rounded-lg bg-slate-800 px-2.5 py-1 text-xs font-bold"
          >
            ✕
          </button>
        </div>

        <div className="mt-3 space-y-2">
          {myOwnedTiles.length === 0 ? (
            <p className="text-xs text-slate-400">You do not own any properties yet.</p>
          ) : (
            myOwnedTiles.map((t) => {
              const ts = publicState.tiles[t.index];
              const buildA = legalActions.find((a) => a.type === 'BUILD' && a.tile === t.index);
              const sellA = legalActions.find(
                (a) => a.type === 'SELL_BUILDING' && a.tile === t.index,
              );
              const mortA = legalActions.find((a) => a.type === 'MORTGAGE' && a.tile === t.index);
              const unmortA = legalActions.find(
                (a) => a.type === 'UNMORTGAGE' && a.tile === t.index,
              );
              const group =
                t.kind.kind === 'STREET'
                  ? boardData.groups.find((g) => g.id === (t.kind as { group: number }).group)
                  : null;

              return (
                <div
                  key={t.index}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-800 bg-slate-950/70 p-2.5 text-xs"
                >
                  <div className="flex items-center gap-2">
                    <span
                      className="inline-block h-4 w-4 rounded"
                      style={{ backgroundColor: group?.hex ?? '#475569' }}
                    />
                    <div>
                      <div className="font-bold text-white">{t.name}</div>
                      <div className="text-[11px] text-slate-400">
                        {ts.mortgaged
                          ? 'Mortgaged'
                          : ts.buildings === 5
                            ? '🏨 Hotel'
                            : ts.buildings > 0
                              ? `${'🏠'.repeat(ts.buildings)}`
                              : 'Unimproved'}
                      </div>
                    </div>
                  </div>
                  <div className="flex gap-1.5">
                    {buildA && buildA.type === 'BUILD' && (
                      <button
                        type="button"
                        onClick={() => sendAction({ type: 'BUILD', tile: t.index })}
                        className="rounded-lg bg-emerald-600 px-2.5 py-1.5 font-bold hover:bg-emerald-500"
                      >
                        +${buildA.cost}
                      </button>
                    )}
                    {sellA && sellA.type === 'SELL_BUILDING' && (
                      <button
                        type="button"
                        onClick={() => sendAction({ type: 'SELL_BUILDING', tile: t.index })}
                        className="rounded-lg bg-amber-600 px-2.5 py-1.5 font-bold hover:bg-amber-500"
                      >
                        Sell +${sellA.refund}
                      </button>
                    )}
                    {mortA && mortA.type === 'MORTGAGE' && (
                      <button
                        type="button"
                        onClick={() => sendAction({ type: 'MORTGAGE', tile: t.index })}
                        className="rounded-lg bg-slate-700 px-2.5 py-1.5 font-bold hover:bg-slate-600"
                      >
                        Mort +${mortA.value}
                      </button>
                    )}
                    {unmortA && unmortA.type === 'UNMORTGAGE' && (
                      <button
                        type="button"
                        onClick={() => sendAction({ type: 'UNMORTGAGE', tile: t.index })}
                        className="rounded-lg bg-sky-600 px-2.5 py-1.5 font-bold hover:bg-sky-500"
                      >
                        Unmort -${unmortA.cost}
                      </button>
                    )}
                  </div>
                </div>
              );
            })
          )}
        </div>
      </div>
    );
  }

  // --- TRADE DESK MODAL ---
  if (activeModal === 'trade' && publicState && boardData && myPlayerId !== null) {
    const others = publicState.players.filter((p) => !p.bankrupt && p.id !== myPlayerId);
    const partner = others.find((p) => p.id === tradePartner) ?? others[0];
    const myTiles = boardData.tiles.filter(
      (t) => publicState.tiles[t.index]?.owner === myPlayerId,
    );
    const partnerTiles = partner
      ? boardData.tiles.filter((t) => publicState.tiles[t.index]?.owner === partner.id)
      : [];

    const incoming = publicState.trades.filter((tr) => tr.to === myPlayerId);
    const outgoing = publicState.trades.filter((tr) => tr.from === myPlayerId);

    const toggleTile = (list: number[], setList: (v: number[]) => void, idx: number) => {
      setList(list.includes(idx) ? list.filter((x) => x !== idx) : [...list, idx]);
    };

    const submitTrade = () => {
      if (!partner) return;
      const terms: TradeTerms = {
        giveCash,
        giveTiles,
        giveJailCards: [],
        receiveCash,
        receiveTiles,
        receiveJailCards: [],
      };
      sendAction({ type: 'PROPOSE_TRADE', to: partner.id, terms });
      setGiveCash(0);
      setReceiveCash(0);
      setGiveTiles([]);
      setReceiveTiles([]);
    };

    return (
      <div className={containerClass}>
        <div className="flex items-center justify-between border-b border-slate-800 pb-2">
          <h2 className="text-lg font-black text-amber-400">🤝 {en.modals.tradeTitle}</h2>
          <button
            type="button"
            onClick={() => setActiveModal(null)}
            className="rounded-lg bg-slate-800 px-2.5 py-1 text-xs font-bold"
          >
            ✕
          </button>
        </div>

        {/* Incoming Offers */}
        {incoming.length > 0 && (
          <div className="mt-3 space-y-2">
            <div className="text-xs font-bold uppercase text-emerald-400">Incoming Offers</div>
            {incoming.map((tr) => {
              const sender = publicState.players.find((p) => p.id === tr.from);
              return (
                <div
                  key={tr.id}
                  className="rounded-xl border border-emerald-700/50 bg-emerald-950/40 p-3 text-xs"
                >
                  <div className="font-bold text-white">From {sender?.name}</div>
                  <div className="mt-1 text-slate-300">
                    Offers: ${tr.terms.giveCash}{' '}
                    {tr.terms.giveTiles.map((i) => boardData.tiles[i]?.name).join(', ')}
                  </div>
                  <div className="text-slate-300">
                    Wants: ${tr.terms.receiveCash}{' '}
                    {tr.terms.receiveTiles.map((i) => boardData.tiles[i]?.name).join(', ')}
                  </div>
                  <div className="mt-2 flex gap-2">
                    <button
                      type="button"
                      onClick={() => sendAction({ type: 'ACCEPT_TRADE', trade_id: tr.id })}
                      className="flex-1 rounded-lg bg-emerald-600 py-1.5 font-bold text-white"
                    >
                      {en.modals.acceptTrade}
                    </button>
                    <button
                      type="button"
                      onClick={() => sendAction({ type: 'REJECT_TRADE', trade_id: tr.id })}
                      className="flex-1 rounded-lg bg-rose-700 py-1.5 font-bold text-white"
                    >
                      {en.modals.rejectTrade}
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}

        {/* Outgoing Offers */}
        {outgoing.length > 0 && (
          <div className="mt-3 space-y-1.5">
            <div className="text-xs font-bold uppercase text-slate-400">Pending Sent Offers</div>
            {outgoing.map((tr) => {
              const rec = publicState.players.find((p) => p.id === tr.to);
              return (
                <div
                  key={tr.id}
                  className="flex items-center justify-between rounded-xl border border-slate-800 bg-slate-950/70 px-3 py-2 text-xs"
                >
                  <span>Offer #{tr.id} to {rec?.name}</span>
                  <button
                    type="button"
                    onClick={() => sendAction({ type: 'CANCEL_TRADE', trade_id: tr.id })}
                    className="rounded bg-slate-700 px-2 py-1 font-bold hover:bg-slate-600"
                  >
                    {en.modals.cancelTrade}
                  </button>
                </div>
              );
            })}
          </div>
        )}

        {/* New Offer Builder */}
        {partner && (
          <div className="mt-4 space-y-3 text-xs">
            <div>
              <label className="font-semibold text-slate-400">Trade Partner</label>
              <select
                value={partner.id}
                onChange={(e) => {
                  setTradePartner(Number(e.target.value));
                  setReceiveTiles([]);
                }}
                className="mt-1 w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-sm"
              >
                {others.map((o) => (
                  <option key={o.id} value={o.id}>
                    {o.name} (${o.cash})
                  </option>
                ))}
              </select>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div className="rounded-xl border border-slate-800 bg-slate-950/60 p-2.5">
                <div className="font-bold text-amber-300">You Give</div>
                <label className="mt-1.5 block text-[11px] text-slate-400">
                  Cash: ${giveCash}
                </label>
                <input
                  type="range"
                  min={0}
                  max={publicState.players[myPlayerId]?.cash ?? 0}
                  step={10}
                  value={giveCash}
                  onChange={(e) => setGiveCash(Number(e.target.value))}
                  className="w-full accent-amber-400"
                />
                <div className="mt-2 max-h-32 space-y-1 overflow-y-auto">
                  {myTiles.map((t) => (
                    <label key={t.index} className="flex items-center gap-1.5">
                      <input
                        type="checkbox"
                        checked={giveTiles.includes(t.index)}
                        onChange={() => toggleTile(giveTiles, setGiveTiles, t.index)}
                      />
                      <span className="truncate">{t.name}</span>
                    </label>
                  ))}
                </div>
              </div>

              <div className="rounded-xl border border-slate-800 bg-slate-950/60 p-2.5">
                <div className="font-bold text-sky-300">You Request</div>
                <label className="mt-1.5 block text-[11px] text-slate-400">
                  Cash: ${receiveCash}
                </label>
                <input
                  type="range"
                  min={0}
                  max={partner.cash}
                  step={10}
                  value={receiveCash}
                  onChange={(e) => setReceiveCash(Number(e.target.value))}
                  className="w-full accent-sky-400"
                />
                <div className="mt-2 max-h-32 space-y-1 overflow-y-auto">
                  {partnerTiles.map((t) => (
                    <label key={t.index} className="flex items-center gap-1.5">
                      <input
                        type="checkbox"
                        checked={receiveTiles.includes(t.index)}
                        onChange={() => toggleTile(receiveTiles, setReceiveTiles, t.index)}
                      />
                      <span className="truncate">{t.name}</span>
                    </label>
                  ))}
                </div>
              </div>
            </div>

            <button
              type="button"
              onClick={submitTrade}
              className="w-full rounded-xl bg-amber-500 py-2.5 text-sm font-black text-slate-950 hover:bg-amber-400"
            >
              {en.modals.proposeTrade}
            </button>
          </div>
        )}
      </div>
    );
  }

  // --- DEBT RESOLUTION MODAL ---
  if (activeModal === 'debt' && publicState?.pending?.kind === 'DEBT') {
    const debt = publicState.pending;
    const debtor = publicState.players.find((p) => p.id === debt.debtor);
    const isMe = debt.debtor === myPlayerId;
    return (
      <div className={containerClass}>
        <h2 className="text-lg font-black text-rose-400">⚠️ {en.modals.debtTitle}</h2>
        <p className="mt-1 text-xs text-slate-300">{en.modals.debtDesc}</p>
        <div className="mt-3 rounded-xl border border-rose-500/40 bg-rose-950/40 p-3 text-sm">
          <div>
            Debtor: <strong>{debtor?.name}</strong> (Cash: ${debtor?.cash ?? 0})
          </div>
          <div>
            Amount Owed: <strong className="text-rose-300">${debt.amount}</strong>
          </div>
        </div>
        {isMe && (
          <div className="mt-4 flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => setActiveModal('build')}
              className="flex-1 rounded-xl bg-amber-500 py-2.5 text-xs font-black text-slate-950"
            >
              Mortgage / Sell Buildings
            </button>
            <button
              type="button"
              onClick={() => setActiveModal('trade')}
              className="flex-1 rounded-xl bg-sky-600 py-2.5 text-xs font-bold text-white"
            >
              Trade
            </button>
            <button
              type="button"
              onClick={() => sendAction({ type: 'DECLARE_BANKRUPTCY' })}
              className="w-full rounded-xl bg-rose-700 py-2.5 text-sm font-black text-white hover:bg-rose-600"
            >
              {en.hud.bankrupt}
            </button>
          </div>
        )}
      </div>
    );
  }

  // --- SETTINGS MODAL ---
  if (activeModal === 'settings') {
    return (
      <div className={containerClass}>
        <div className="flex items-center justify-between border-b border-slate-800 pb-2">
          <h2 className="text-lg font-black text-amber-400">⚙️ Settings</h2>
          <button
            type="button"
            onClick={() => setActiveModal(null)}
            className="rounded-lg bg-slate-800 px-2.5 py-1 text-xs font-bold"
          >
            ✕
          </button>
        </div>

        <div className="mt-3 space-y-3 text-sm">
          <label className="flex items-center justify-between">
            <span>{en.hud.qualityLabel}</span>
            <select
              value={qualityTier}
              onChange={(e) => setQualityTier(e.target.value as QualityTier)}
              className="rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1 text-xs"
            >
              <option value="low">Low</option>
              <option value="medium">Medium</option>
              <option value="high">High</option>
            </select>
          </label>
          <label className="flex items-center justify-between">
            <span>{en.hud.skipAnimations}</span>
            <input
              type="checkbox"
              checked={skipAnimations}
              onChange={(e) => setSkipAnimations(e.target.checked)}
            />
          </label>
          <label className="flex items-center justify-between">
            <span>{en.hud.fastBots}</span>
            <input
              type="checkbox"
              checked={fastBots}
              onChange={(e) => setFastBots(e.target.checked)}
            />
          </label>
          <label className="flex items-center justify-between">
            <span>{en.hud.batterySaver}</span>
            <input
              type="checkbox"
              checked={batterySaver}
              onChange={(e) => setBatterySaver(e.target.checked)}
            />
          </label>
          <label className="flex items-center justify-between">
            <span>{en.hud.muteSound}</span>
            <input
              type="checkbox"
              checked={muted}
              onChange={(e) => setMuted(e.target.checked)}
            />
          </label>
        </div>
      </div>
    );
  }

  return null;
}
