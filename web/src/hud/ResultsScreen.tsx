import { useGameStore } from '../store/gameStore';
import { en } from '../i18n/en';
import { CharacterAvatar } from '../components/CharacterAvatar';
import { TrophyIcon } from '../components/Icons';

export function ResultsScreen() {
  const publicState = useGameStore((s) => s.publicState);
  const boardData = useGameStore((s) => s.boardData);
  const returnHome = useGameStore((s) => s.returnHome);

  if (!publicState) return null;

  const computeWorth = (playerId: number) => {
    const p = publicState.players.find((pl) => pl.id === playerId);
    if (!p || p.bankrupt) return 0;
    let total = p.cash;
    if (boardData) {
      publicState.tiles.forEach((ts, idx) => {
        if (ts.owner !== playerId) return;
        const def = boardData.tiles[idx];
        if (!def) return;
        if (def.kind.kind === 'STREET') {
          total += ts.mortgaged ? def.kind.mortgage : def.kind.price;
          total += ts.buildings * def.kind.houseCost;
        } else if (def.kind.kind === 'STATION' || def.kind.kind === 'UTILITY') {
          total += ts.mortgaged ? def.kind.mortgage : def.kind.price;
        }
      });
    }
    return total;
  };

  const ranked = [...publicState.players].sort((a, b) => {
    if (a.id === publicState.winner) return -1;
    if (b.id === publicState.winner) return 1;
    return computeWorth(b.id) - computeWorth(a.id);
  });

  const winner = publicState.players.find((p) => p.id === publicState.winner) ?? ranked[0];

  return (
    <div className="pointer-events-none fixed inset-0 z-20 flex items-end justify-center p-4 sm:items-end sm:pb-6">
      <div className="toy-panel animate-soft-pop pointer-events-auto w-full max-w-lg rounded-[28px] p-5 text-slate-800">
        <div className="text-center">
          <div className="inline-flex items-center gap-1.5 rounded-full bg-amber-100 px-3 py-1 text-xs font-black tracking-wider text-amber-800 uppercase">
            <TrophyIcon className="h-4 w-4" />
            {en.results.winner}
          </div>
          <h2 className="mt-1.5 font-display text-3xl font-black text-slate-900">
            {winner?.name}
          </h2>
          <p className="mt-0.5 text-xs font-bold text-slate-500">
            {en.results.turnsPlayed}: {publicState.turn.number}
          </p>
        </div>

        <div className="mt-4 space-y-2">
          {ranked.map((p, idx) => {
            const propCount = publicState.tiles.filter((t) => t.owner === p.id).length;
            return (
              <div
                key={p.id}
                className={`flex items-center justify-between rounded-2xl border-2 px-3 py-2 text-sm ${
                  idx === 0
                    ? 'border-amber-300 bg-amber-50/90'
                    : 'border-slate-200/80 bg-white'
                }`}
              >
                <div className="flex items-center gap-2.5">
                  <span className="w-6 font-display font-black text-slate-500">#{idx + 1}</span>
                  <CharacterAvatar characterId={p.character} size="sm" />
                  <span className="font-extrabold text-slate-800">{p.name}</span>
                  {p.bankrupt && (
                    <span className="rounded-full bg-rose-100 px-2 py-0.5 text-[10px] font-black text-rose-700">
                      Bankrupt
                    </span>
                  )}
                </div>
                <div className="text-right font-mono text-xs">
                  <div className="font-black text-emerald-600">${computeWorth(p.id)}</div>
                  <div className="font-semibold text-slate-500">
                    Cash ${p.cash} · {propCount} tiles
                  </div>
                </div>
              </div>
            );
          })}
        </div>

        <div className="mt-5 flex gap-3">
          <button
            type="button"
            onClick={returnHome}
            className="btn-3d flex-1 rounded-2xl border-b-4 border-emerald-700 bg-gradient-to-b from-lime-400 via-emerald-500 to-emerald-600 py-3 font-display text-base font-black text-white shadow-lg"
          >
            {en.results.backHome}
          </button>
        </div>
      </div>
    </div>
  );
}
