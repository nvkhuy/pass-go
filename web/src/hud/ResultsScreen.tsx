import { useGameStore } from '../store/gameStore';
import { characterById } from '../data/characters';
import { en } from '../i18n/en';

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
    <div className="pointer-events-none fixed inset-0 z-20 flex items-end justify-center p-4 sm:items-center">
      <div className="pointer-events-auto w-full max-w-lg rounded-2xl border border-amber-500/40 bg-slate-900/90 p-5 text-slate-100 shadow-2xl backdrop-blur-md">
        <div className="text-center">
          <div className="text-xs font-bold uppercase tracking-widest text-amber-400">
            {en.results.winner}
          </div>
          <h2 className="mt-1 text-3xl font-black text-white">🏆 {winner?.name}</h2>
          <p className="mt-1 text-xs text-slate-400">
            {en.results.turnsPlayed}: {publicState.turn.number}
          </p>
        </div>

        <div className="mt-4 space-y-2">
          {ranked.map((p, idx) => {
            const ch = characterById(p.character);
            const propCount = publicState.tiles.filter((t) => t.owner === p.id).length;
            return (
              <div
                key={p.id}
                className="flex items-center justify-between rounded-xl border border-slate-800 bg-slate-950/70 px-3 py-2 text-sm"
              >
                <div className="flex items-center gap-2.5">
                  <span className="w-5 font-mono font-bold text-slate-400">#{idx + 1}</span>
                  <span
                    className="h-4 w-4 rounded-full"
                    style={{ backgroundColor: ch.rimColor }}
                  />
                  <span className="font-bold text-white">{p.name}</span>
                  {p.bankrupt && (
                    <span className="rounded bg-rose-800 px-1.5 py-0.5 text-[10px]">Bankrupt</span>
                  )}
                </div>
                <div className="text-right font-mono text-xs">
                  <div className="font-bold text-emerald-400">${computeWorth(p.id)}</div>
                  <div className="text-slate-400">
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
            className="flex-1 rounded-xl bg-amber-500 py-3 text-sm font-black text-slate-950 hover:bg-amber-400"
          >
            {en.results.backHome}
          </button>
        </div>
      </div>
    </div>
  );
}
