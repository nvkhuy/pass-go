import { useEffect } from 'react';
import { useGameStore } from '../store/gameStore';
import { CharacterAvatar } from '../components/CharacterAvatar';
import { CoinIcon, GavelIcon, HotelIcon, HouseIcon } from '../components/Icons';

/**
 * Celebratory / dramatic event announcement pop-up for key board events:
 * Buying new land, winning an auction, building houses/hotels, being sent to Detention,
 * or drawing a Fortune/Treasury card. Waits for user "OK" confirmation before advancing.
 */
export function AnnouncementModal() {
  const announcement = useGameStore((s) => s.pendingAnnouncement);
  const confirmAnnouncement = useGameStore((s) => s.confirmAnnouncement);
  const publicState = useGameStore((s) => s.publicState);
  const pendingSnapshot = useGameStore((s) => s.pendingSnapshot);

  useEffect(() => {
    if (!announcement) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
      if (e.key === 'Enter' || e.code === 'Space' || e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        confirmAnnouncement();
      }
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [announcement, confirmAnnouncement]);

  if (!announcement) return null;

  const players = pendingSnapshot?.state.players ?? publicState?.players ?? [];
  const actor = players.find((p) => p.id === announcement.playerId);

  return (
    <div className="pointer-events-none fixed inset-0 z-40 flex items-end justify-center p-4 pb-20 sm:pb-24">
      <div
        role="dialog"
        aria-live="assertive"
        aria-label={announcement.title}
        className="toy-panel animate-bounce-in pointer-events-auto w-full max-w-sm overflow-hidden rounded-[26px] text-slate-800"
      >
        {/* Vivid Event Header Banner */}
        <div
          className="relative flex items-center justify-between px-4 py-2.5 text-white"
          style={{ backgroundColor: announcement.accentColor }}
        >
          <div className="flex items-center gap-2">
            {announcement.kind === 'building_built' &&
              (announcement.buildingLevel === 5 ? (
                <HotelIcon className="h-5 w-5 drop-shadow-xs" />
              ) : (
                <HouseIcon className="h-5 w-5 drop-shadow-xs" />
              ))}
            {announcement.kind === 'auction_won' && (
              <GavelIcon className="h-5 w-5 drop-shadow-xs" />
            )}
            <div>
              <div className="text-[10px] font-black tracking-widest text-white/85 uppercase">
                {announcement.title}
              </div>
              <div className="font-display text-lg leading-tight font-black drop-shadow-xs">
                {announcement.subtitle}
              </div>
            </div>
          </div>

          {announcement.amount !== undefined && (
            <span className="inline-flex items-center gap-1 rounded-full bg-black/25 px-2.5 py-1 font-mono text-xs font-black text-amber-200">
              <CoinIcon className="h-3.5 w-3.5" />${announcement.amount}
            </span>
          )}
        </div>

        {/* Compact Body with Chibi Portrait + Event Detail + OK Confirmation */}
        <div className="flex items-center gap-3 p-3.5">
          {actor && <CharacterAvatar characterId={actor.character} size="md" />}
          <div className="min-w-0 flex-1">
            <p className="text-xs leading-snug font-extrabold text-slate-700">
              {announcement.detail}
            </p>
            {announcement.kind === 'building_built' && announcement.buildingLevel && (
              <div className="mt-1 flex items-center gap-0.5">
                {announcement.buildingLevel === 5 ? (
                  <HotelIcon className="h-4 w-4" />
                ) : (
                  Array.from({ length: announcement.buildingLevel }).map((_, i) => (
                    <HouseIcon key={i} className="h-4 w-4" />
                  ))
                )}
              </div>
            )}
          </div>
          <button
            type="button"
            autoFocus
            onClick={confirmAnnouncement}
            className="btn-3d shrink-0 rounded-2xl border-b-4 border-emerald-700 bg-gradient-to-b from-lime-400 via-emerald-500 to-emerald-600 px-5 py-2.5 font-display text-sm font-black text-white shadow-md"
          >
            OK
          </button>
        </div>
      </div>
    </div>
  );
}
