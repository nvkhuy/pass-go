import { useEffect, useState } from 'react';
import { useGameStore, type QualityTier } from '../store/gameStore';
import { en } from '../i18n/en';
import type { TradeTerms } from '../generated';
import {
  GavelIcon,
  HotelIcon,
  HouseIcon,
  SettingsIcon,
  TradeIcon,
} from '../components/Icons';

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
    ? 'toy-panel animate-soft-pop pointer-events-auto fixed top-0 right-0 bottom-0 z-30 w-[62%] max-w-md overflow-y-auto rounded-l-3xl p-4 text-slate-800'
    : 'toy-panel animate-soft-pop pointer-events-auto fixed top-1/2 left-1/2 z-30 max-h-[86dvh] w-[92vw] max-w-lg -translate-x-1/2 -translate-y-1/2 overflow-y-auto rounded-[28px] p-5 text-slate-800';

  // --- PROPERTY DEED CARD MODAL (styled like a tactile miniature Title Deed!) ---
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
          className="flex items-center justify-between rounded-2xl border-2 border-white px-4 py-3 shadow-md"
          style={{ backgroundColor: group?.hex ?? '#0284c7' }}
        >
          <div>
            <div className="text-[11px] font-black tracking-wider text-white/90 uppercase">
              {group ? `${group.name} (${group.badge})` : tile.kind.kind}
            </div>
            <h2 className="font-display text-xl font-black text-white drop-shadow-xs">
              {tile.name}
            </h2>
          </div>
          <button
            type="button"
            onClick={() => setSelectedTile(null)}
            className="rounded-xl bg-black/25 px-2.5 py-1 text-sm font-black text-white hover:bg-black/40"
          >
            ✕
          </button>
        </div>

        <div className="mt-3.5 space-y-2 text-sm">
          <div className="flex justify-between rounded-xl bg-slate-100/90 px-3 py-2">
            <span className="font-bold text-slate-500">{en.modals.owner}</span>
            <span className="font-black text-slate-800">
              {owner ? owner.name : en.modals.unowned}
              {ts?.mortgaged && (
                <span className="ml-2 rounded-full bg-rose-500 px-2 py-0.5 text-[10px] font-black text-white">
                  {en.modals.mortgaged}
                </span>
              )}
            </span>
          </div>

          {tile.kind.kind === 'STREET' && (() => {
            const street = tile.kind;
            return (
              <>
                <div className="grid grid-cols-3 gap-2 text-center text-xs">
                  <div className="rounded-xl border-2 border-slate-200/80 bg-white p-2">
                    <div className="font-bold text-slate-400">{en.modals.price}</div>
                    <div className="font-mono text-base font-black text-slate-800">
                      ${street.price}
                    </div>
                  </div>
                  <div className="rounded-xl border-2 border-slate-200/80 bg-white p-2">
                    <div className="font-bold text-slate-400">{en.modals.houseCost}</div>
                    <div className="font-mono text-base font-black text-emerald-600">
                      ${street.houseCost}
                    </div>
                  </div>
                  <div className="rounded-xl border-2 border-slate-200/80 bg-white p-2">
                    <div className="font-bold text-slate-400">{en.modals.mortgageValue}</div>
                    <div className="font-mono text-base font-black text-amber-600">
                      ${street.mortgage}
                    </div>
                  </div>
                </div>
                <div className="mt-2 rounded-2xl border-2 border-amber-200/80 bg-amber-50/70 p-3.5 text-xs">
                  <div className="mb-2 font-display text-sm font-black text-amber-900">
                    {en.modals.rentTable}
                  </div>
                  <div className="grid grid-cols-2 gap-y-1.5 font-bold text-slate-700">
                    <span>{en.modals.baseRent}</span>
                    <span className="text-right font-mono font-black">${street.rents[0]}</span>
                    <span>{en.modals.fullSetRent}</span>
                    <span className="text-right font-mono font-black">${street.rents[0] * 2}</span>
                    {[1, 2, 3, 4].map((h) => (
                      <div key={h} className="contents">
                        <span>
                          {h} {en.modals.houses}
                        </span>
                        <span className="text-right font-mono font-black">${street.rents[h]}</span>
                      </div>
                    ))}
                    <span className="font-black text-rose-600">{en.modals.hotel}</span>
                    <span className="text-right font-mono font-black text-rose-600">
                      ${street.rents[5]}
                    </span>
                  </div>
                </div>
              </>
            );
          })()}

          {tile.kind.kind === 'STATION' && (
            <div className="rounded-2xl border-2 border-amber-200 bg-amber-50/70 p-3.5 text-xs font-bold text-slate-700">
              <div className="mb-1 font-display text-sm font-black text-amber-900">
                Price ${tile.kind.price} · Mortgage ${tile.kind.mortgage}
              </div>
              <div>1 Station: $25 · 2: $50 · 3: $100 · 4: $200</div>
            </div>
          )}

          {tile.kind.kind === 'UTILITY' && (
            <div className="rounded-2xl border-2 border-teal-200 bg-teal-50/70 p-3.5 text-xs font-bold text-slate-700">
              <div className="mb-1 font-display text-sm font-black text-teal-900">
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
                className="btn-3d flex-1 rounded-2xl border-b-4 border-emerald-700 bg-emerald-500 px-3 py-2.5 font-display text-xs font-black text-white"
              >
                Build (${canBuild.cost})
              </button>
            )}
            {canSell && canSell.type === 'SELL_BUILDING' && (
              <button
                type="button"
                onClick={() => sendAction({ type: 'SELL_BUILDING', tile: selectedTile })}
                className="btn-3d flex-1 rounded-2xl border-b-4 border-amber-700 bg-amber-400 px-3 py-2.5 font-display text-xs font-black text-amber-950"
              >
                Sell Building (+${canSell.refund})
              </button>
            )}
            {canMort && canMort.type === 'MORTGAGE' && (
              <button
                type="button"
                onClick={() => sendAction({ type: 'MORTGAGE', tile: selectedTile })}
                className="btn-3d flex-1 rounded-2xl border-b-4 border-slate-400 bg-slate-200 px-3 py-2.5 font-display text-xs font-black text-slate-700"
              >
                Mortgage (+${canMort.value})
              </button>
            )}
            {canUnmort && canUnmort.type === 'UNMORTGAGE' && (
              <button
                type="button"
                onClick={() => sendAction({ type: 'UNMORTGAGE', tile: selectedTile })}
                className="btn-3d flex-1 rounded-2xl border-b-4 border-sky-700 bg-sky-500 px-3 py-2.5 font-display text-xs font-black text-white"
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
        <div className="flex items-center justify-between border-b-2 border-amber-100 pb-2.5">
          <h2 className="inline-flex items-center gap-2 font-display text-xl font-black text-amber-700">
            <GavelIcon className="h-5 w-5 text-amber-600" />
            {en.modals.auctionTitle}
          </h2>
          <span className="rounded-full bg-amber-100 px-3 py-1 text-xs font-black text-amber-900">
            {tile?.name}
          </span>
        </div>

        <div className="mt-3 rounded-2xl border-2 border-emerald-200 bg-gradient-to-b from-emerald-50 to-white p-4 text-center">
          <div className="text-xs font-extrabold tracking-wider text-slate-400 uppercase">
            {en.modals.highestBid}
          </div>
          <div className="font-display text-4xl font-black text-emerald-600">
            {a.highestBid > 0 ? `$${a.highestBid}` : '$0'}
          </div>
          <div className="text-xs font-bold text-slate-600">
            {highestBidder ? `Leading: ${highestBidder.name}` : en.modals.noBidsYet}
          </div>
          <div className="mt-2 inline-block rounded-full bg-sky-100 px-3 py-0.5 text-xs font-black text-sky-800">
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
                        className="btn-3d flex-1 rounded-xl border-b-4 border-emerald-700 bg-emerald-500 py-2.5 font-display text-xs font-black text-white disabled:opacity-35"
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
                    className="w-28 rounded-xl border-2 border-slate-200 bg-white px-3 py-2 text-center font-mono text-sm font-black text-slate-800"
                  />
                  <button
                    type="button"
                    onClick={() => sendAction({ type: 'BID', amount: effectiveBid })}
                    className="btn-3d flex-1 rounded-xl border-b-4 border-amber-700 bg-gradient-to-b from-amber-400 to-amber-500 py-2 font-display text-sm font-black text-amber-950"
                  >
                    {en.hud.placeBid} (${effectiveBid})
                  </button>
                </div>
              </>
            )}
            <button
              type="button"
              onClick={() => sendAction({ type: 'PASS_AUCTION' })}
              className="btn-3d w-full rounded-xl border-b-4 border-rose-700 bg-rose-500 py-2.5 font-display text-sm font-black text-white"
            >
              {en.hud.passAuction}
            </button>
          </div>
        ) : (
          <p className="mt-4 text-center text-xs font-bold text-slate-500">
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
        <div className="flex items-center justify-between border-b-2 border-emerald-100 pb-2.5">
          <h2 className="inline-flex items-center gap-2 font-display text-xl font-black text-slate-800">
            <HouseIcon className="h-5 w-5" />
            {en.hud.build}
          </h2>
          <button
            type="button"
            onClick={() => setActiveModal(null)}
            className="rounded-xl bg-slate-100 px-2.5 py-1 text-xs font-black text-slate-600 hover:bg-slate-200"
          >
            ✕
          </button>
        </div>

        <div className="mt-3 space-y-2">
          {myOwnedTiles.length === 0 ? (
            <p className="py-4 text-center text-xs font-bold text-slate-400">
              You do not own any properties yet.
            </p>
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
                  className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border-2 border-slate-200/80 bg-white p-2.5 text-xs shadow-xs"
                >
                  <div className="flex items-center gap-2.5">
                    <span
                      className="inline-block h-7 w-3 rounded-full shadow-xs"
                      style={{ backgroundColor: group?.hex ?? '#64748b' }}
                    />
                    <div>
                      <div className="font-extrabold text-slate-800">{t.name}</div>
                      <div className="flex items-center gap-1 text-[11px] font-bold text-slate-500">
                        {ts.mortgaged ? (
                          <span className="text-rose-600">Mortgaged</span>
                        ) : ts.buildings === 5 ? (
                          <span className="inline-flex items-center gap-1 text-rose-600">
                            <HotelIcon className="h-3.5 w-3.5" /> Hotel
                          </span>
                        ) : ts.buildings > 0 ? (
                          <span className="inline-flex items-center gap-0.5 text-emerald-700">
                            {Array.from({ length: ts.buildings }).map((_, i) => (
                              <HouseIcon key={i} className="h-3.5 w-3.5" />
                            ))}
                          </span>
                        ) : (
                          'Unimproved'
                        )}
                      </div>
                    </div>
                  </div>
                  <div className="flex gap-1.5">
                    {buildA && buildA.type === 'BUILD' && (
                      <button
                        type="button"
                        onClick={() => sendAction({ type: 'BUILD', tile: t.index })}
                        className="btn-3d rounded-xl border-b-2 border-emerald-700 bg-emerald-500 px-2.5 py-1.5 font-black text-white"
                      >
                        +${buildA.cost}
                      </button>
                    )}
                    {sellA && sellA.type === 'SELL_BUILDING' && (
                      <button
                        type="button"
                        onClick={() => sendAction({ type: 'SELL_BUILDING', tile: t.index })}
                        className="btn-3d rounded-xl border-b-2 border-amber-700 bg-amber-400 px-2.5 py-1.5 font-black text-amber-950"
                      >
                        Sell +${sellA.refund}
                      </button>
                    )}
                    {mortA && mortA.type === 'MORTGAGE' && (
                      <button
                        type="button"
                        onClick={() => sendAction({ type: 'MORTGAGE', tile: t.index })}
                        className="btn-3d rounded-xl border-b-2 border-slate-400 bg-slate-200 px-2.5 py-1.5 font-black text-slate-700"
                      >
                        Mort +${mortA.value}
                      </button>
                    )}
                    {unmortA && unmortA.type === 'UNMORTGAGE' && (
                      <button
                        type="button"
                        onClick={() => sendAction({ type: 'UNMORTGAGE', tile: t.index })}
                        className="btn-3d rounded-xl border-b-2 border-sky-700 bg-sky-500 px-2.5 py-1.5 font-black text-white"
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
        <div className="flex items-center justify-between border-b-2 border-sky-100 pb-2.5">
          <h2 className="inline-flex items-center gap-2 font-display text-xl font-black text-slate-800">
            <TradeIcon className="h-5 w-5 text-sky-600" />
            {en.modals.tradeTitle}
          </h2>
          <button
            type="button"
            onClick={() => setActiveModal(null)}
            className="rounded-xl bg-slate-100 px-2.5 py-1 text-xs font-black text-slate-600 hover:bg-slate-200"
          >
            ✕
          </button>
        </div>

        {incoming.length > 0 && (
          <div className="mt-3 space-y-2">
            <div className="text-[11px] font-black tracking-wider text-emerald-700 uppercase">
              Incoming Offers
            </div>
            {incoming.map((tr) => {
              const sender = publicState.players.find((p) => p.id === tr.from);
              return (
                <div
                  key={tr.id}
                  className="rounded-2xl border-2 border-emerald-200 bg-emerald-50/80 p-3 text-xs"
                >
                  <div className="font-black text-slate-800">From {sender?.name}</div>
                  <div className="mt-1 font-bold text-slate-600">
                    Offers: ${tr.terms.giveCash}{' '}
                    {tr.terms.giveTiles.map((i) => boardData.tiles[i]?.name).join(', ')}
                  </div>
                  <div className="font-bold text-slate-600">
                    Wants: ${tr.terms.receiveCash}{' '}
                    {tr.terms.receiveTiles.map((i) => boardData.tiles[i]?.name).join(', ')}
                  </div>
                  <div className="mt-2 flex gap-2">
                    <button
                      type="button"
                      onClick={() => sendAction({ type: 'ACCEPT_TRADE', trade_id: tr.id })}
                      className="btn-3d flex-1 rounded-xl border-b-3 border-emerald-700 bg-emerald-500 py-1.5 font-black text-white"
                    >
                      {en.modals.acceptTrade}
                    </button>
                    <button
                      type="button"
                      onClick={() => sendAction({ type: 'REJECT_TRADE', trade_id: tr.id })}
                      className="btn-3d flex-1 rounded-xl border-b-3 border-rose-700 bg-rose-500 py-1.5 font-black text-white"
                    >
                      {en.modals.rejectTrade}
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}

        {outgoing.length > 0 && (
          <div className="mt-3 space-y-1.5">
            <div className="text-[11px] font-black tracking-wider text-slate-400 uppercase">
              Pending Sent Offers
            </div>
            {outgoing.map((tr) => {
              const rec = publicState.players.find((p) => p.id === tr.to);
              return (
                <div
                  key={tr.id}
                  className="flex items-center justify-between rounded-xl border-2 border-slate-200 bg-white px-3 py-2 text-xs font-bold"
                >
                  <span>Offer #{tr.id} to {rec?.name}</span>
                  <button
                    type="button"
                    onClick={() => sendAction({ type: 'CANCEL_TRADE', trade_id: tr.id })}
                    className="rounded-lg bg-slate-200 px-2.5 py-1 font-black text-slate-700 hover:bg-slate-300"
                  >
                    {en.modals.cancelTrade}
                  </button>
                </div>
              );
            })}
          </div>
        )}

        {partner && (
          <div className="mt-4 space-y-3 text-xs">
            <div>
              <label className="font-extrabold text-slate-500 uppercase">Trade Partner</label>
              <select
                value={partner.id}
                onChange={(e) => {
                  setTradePartner(Number(e.target.value));
                  setReceiveTiles([]);
                }}
                className="mt-1 w-full rounded-xl border-2 border-slate-200 bg-white px-3 py-2 text-sm font-extrabold text-slate-800"
              >
                {others.map((o) => (
                  <option key={o.id} value={o.id}>
                    {o.name} (${o.cash})
                  </option>
                ))}
              </select>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div className="rounded-2xl border-2 border-amber-200 bg-amber-50/70 p-3">
                <div className="font-display text-sm font-black text-amber-800">You Give</div>
                <label className="mt-1.5 block text-[11px] font-extrabold text-slate-600">
                  Cash: ${giveCash}
                </label>
                <input
                  type="range"
                  min={0}
                  max={publicState.players[myPlayerId]?.cash ?? 0}
                  step={10}
                  value={giveCash}
                  onChange={(e) => setGiveCash(Number(e.target.value))}
                  className="w-full accent-amber-500"
                />
                <div className="mt-2 max-h-32 space-y-1 overflow-y-auto font-bold text-slate-700">
                  {myTiles.map((t) => (
                    <label key={t.index} className="flex items-center gap-1.5">
                      <input
                        type="checkbox"
                        checked={giveTiles.includes(t.index)}
                        onChange={() => toggleTile(giveTiles, setGiveTiles, t.index)}
                        className="accent-amber-500"
                      />
                      <span className="truncate">{t.name}</span>
                    </label>
                  ))}
                </div>
              </div>

              <div className="rounded-2xl border-2 border-sky-200 bg-sky-50/70 p-3">
                <div className="font-display text-sm font-black text-sky-800">You Request</div>
                <label className="mt-1.5 block text-[11px] font-extrabold text-slate-600">
                  Cash: ${receiveCash}
                </label>
                <input
                  type="range"
                  min={0}
                  max={partner.cash}
                  step={10}
                  value={receiveCash}
                  onChange={(e) => setReceiveCash(Number(e.target.value))}
                  className="w-full accent-sky-500"
                />
                <div className="mt-2 max-h-32 space-y-1 overflow-y-auto font-bold text-slate-700">
                  {partnerTiles.map((t) => (
                    <label key={t.index} className="flex items-center gap-1.5">
                      <input
                        type="checkbox"
                        checked={receiveTiles.includes(t.index)}
                        onChange={() => toggleTile(receiveTiles, setReceiveTiles, t.index)}
                        className="accent-sky-500"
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
              className="btn-3d w-full rounded-2xl border-b-4 border-emerald-700 bg-gradient-to-b from-emerald-400 to-emerald-500 py-2.5 font-display text-sm font-black text-white shadow"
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
        <h2 className="font-display text-xl font-black text-rose-600">{en.modals.debtTitle}</h2>
        <p className="mt-1 text-xs font-bold text-slate-500">{en.modals.debtDesc}</p>
        <div className="mt-3 rounded-2xl border-2 border-rose-200 bg-rose-50 p-3.5 text-sm font-bold text-slate-700">
          <div>
            Debtor: <strong className="text-slate-900">{debtor?.name}</strong> (Cash: $
            {debtor?.cash ?? 0})
          </div>
          <div>
            Amount Owed: <strong className="text-rose-600">${debt.amount}</strong>
          </div>
        </div>
        {isMe && (
          <div className="mt-4 flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => setActiveModal('build')}
              className="btn-3d flex-1 rounded-2xl border-b-4 border-amber-700 bg-amber-400 py-2.5 font-display text-xs font-black text-amber-950"
            >
              Mortgage / Sell Buildings
            </button>
            <button
              type="button"
              onClick={() => setActiveModal('trade')}
              className="btn-3d flex-1 rounded-2xl border-b-4 border-sky-700 bg-sky-500 py-2.5 font-display text-xs font-black text-white"
            >
              Trade
            </button>
            <button
              type="button"
              onClick={() => sendAction({ type: 'DECLARE_BANKRUPTCY' })}
              className="btn-3d w-full rounded-2xl border-b-4 border-rose-800 bg-rose-600 py-2.5 font-display text-sm font-black text-white"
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
        <div className="flex items-center justify-between border-b-2 border-slate-100 pb-2.5">
          <h2 className="inline-flex items-center gap-2 font-display text-xl font-black text-slate-800">
            <SettingsIcon className="h-5 w-5 text-sky-600" />
            Settings
          </h2>
          <button
            type="button"
            onClick={() => setActiveModal(null)}
            className="rounded-xl bg-slate-100 px-2.5 py-1 text-xs font-black text-slate-600 hover:bg-slate-200"
          >
            ✕
          </button>
        </div>

        <div className="mt-3.5 space-y-3 text-sm font-bold text-slate-700">
          <label className="flex items-center justify-between rounded-xl bg-slate-50 px-3 py-2">
            <span>{en.hud.qualityLabel}</span>
            <select
              value={qualityTier}
              onChange={(e) => setQualityTier(e.target.value as QualityTier)}
              className="rounded-xl border-2 border-slate-200 bg-white px-2.5 py-1 text-xs font-extrabold text-slate-800"
            >
              <option value="low">Low</option>
              <option value="medium">Medium</option>
              <option value="high">High</option>
            </select>
          </label>
          <label className="flex items-center justify-between rounded-xl bg-slate-50 px-3 py-2">
            <span>{en.hud.skipAnimations}</span>
            <input
              type="checkbox"
              checked={skipAnimations}
              onChange={(e) => setSkipAnimations(e.target.checked)}
              className="h-4 w-4 accent-emerald-500"
            />
          </label>
          <label className="flex items-center justify-between rounded-xl bg-slate-50 px-3 py-2">
            <span>{en.hud.fastBots}</span>
            <input
              type="checkbox"
              checked={fastBots}
              onChange={(e) => setFastBots(e.target.checked)}
              className="h-4 w-4 accent-emerald-500"
            />
          </label>
          <label className="flex items-center justify-between rounded-xl bg-slate-50 px-3 py-2">
            <span>{en.hud.batterySaver}</span>
            <input
              type="checkbox"
              checked={batterySaver}
              onChange={(e) => setBatterySaver(e.target.checked)}
              className="h-4 w-4 accent-emerald-500"
            />
          </label>
          <label className="flex items-center justify-between rounded-xl bg-slate-50 px-3 py-2">
            <span>{en.hud.muteSound}</span>
            <input
              type="checkbox"
              checked={muted}
              onChange={(e) => setMuted(e.target.checked)}
              className="h-4 w-4 accent-emerald-500"
            />
          </label>
        </div>
      </div>
    );
  }

  return null;
}
