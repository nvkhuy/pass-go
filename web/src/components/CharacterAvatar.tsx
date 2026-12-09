import { characterById } from '../data/characters';

interface CharacterAvatarProps {
  characterId: string;
  size?: 'xs' | 'sm' | 'md' | 'lg';
  className?: string;
}

const SIZE_MAP = {
  xs: 'h-6 w-6',
  sm: 'h-8 w-8',
  md: 'h-11 w-11',
  lg: 'h-14 w-14',
};

/**
 * Hand-crafted chibi vector medallion portraits for all 8 original Veridian Bay characters.
 */
export function CharacterAvatar({
  characterId,
  size = 'md',
  className = '',
}: CharacterAvatarProps) {
  const ch = characterById(characterId);

  return (
    <div
      className={`relative shrink-0 overflow-hidden rounded-full border-2 border-white shadow-md ${SIZE_MAP[size]} ${className}`}
      style={{
        background: `radial-gradient(circle at 32% 28%, ${ch.accent}, ${ch.rimColor})`,
      }}
      aria-hidden="true"
    >
      <svg viewBox="0 0 64 64" className="h-full w-full">
        {/* Soft glossy top highlight */}
        <ellipse cx="32" cy="14" rx="22" ry="11" fill="rgba(255,255,255,0.38)" />

        {/* Shoulders / body peek */}
        <ellipse cx="32" cy="58" rx="18" ry="11" fill={ch.primary} stroke="#1e293b" strokeWidth="2.2" />

        {/* Character-specific silhouette behind/on head */}
        {ch.id === 'pip' && (
          <>
            {/* Owl ear tufts */}
            <polygon points="15,24 19,10 26,20" fill={ch.primary} stroke="#1e293b" strokeWidth="2" strokeLinejoin="round" />
            <polygon points="49,24 45,10 38,20" fill={ch.primary} stroke="#1e293b" strokeWidth="2" strokeLinejoin="round" />
            <circle cx="32" cy="34" r="17" fill="#fff4dc" stroke="#1e293b" strokeWidth="2.2" />
            {/* Brass goggles */}
            <circle cx="24" cy="21" r="6" fill="#38bdf8" stroke="#d97706" strokeWidth="2.8" />
            <circle cx="40" cy="21" r="6" fill="#38bdf8" stroke="#d97706" strokeWidth="2.8" />
            <line x1="30" y1="21" x2="34" y2="21" stroke="#d97706" strokeWidth="2.8" />
            {/* Beak */}
            <polygon points="29,37 35,37 32,42" fill="#f59e0b" stroke="#1e293b" strokeWidth="1.6" strokeLinejoin="round" />
          </>
        )}

        {ch.id === 'mochi' && (
          <>
            {/* Space Otter ears + helmet rim */}
            <circle cx="15" cy="24" r="5.5" fill={ch.primary} stroke="#1e293b" strokeWidth="2" />
            <circle cx="49" cy="24" r="5.5" fill={ch.primary} stroke="#1e293b" strokeWidth="2" />
            <circle cx="32" cy="34" r="17" fill="#f7dec3" stroke="#1e293b" strokeWidth="2.2" />
            <circle cx="32" cy="34" r="21" fill="none" stroke="#ffffff" strokeWidth="2.5" opacity="0.85" />
            <ellipse cx="32" cy="39" rx="4.5" ry="3.2" fill="#7c3f12" />
          </>
        )}

        {ch.id === 'bram' && (
          <>
            {/* Acorn Knight face + cap */}
            <circle cx="32" cy="36" r="16" fill="#fde5c4" stroke="#1e293b" strokeWidth="2.2" />
            <path d="M14,29 C14,15 50,15 50,29 Z" fill="#8b4d24" stroke="#1e293b" strokeWidth="2.2" />
            <rect x="13" y="27" width="38" height="4.5" rx="2" fill="#fbbf24" stroke="#1e293b" strokeWidth="1.8" />
            <path d="M32,16 L34,9" stroke="#78350f" strokeWidth="3.5" strokeLinecap="round" />
          </>
        )}

        {ch.id === 'zuzu' && (
          <>
            {/* Origami Paper Crane */}
            <polygon points="10,44 22,30 22,48" fill="#ffffff" stroke="#1e293b" strokeWidth="2" strokeLinejoin="round" />
            <polygon points="54,44 42,30 42,48" fill="#ffffff" stroke="#1e293b" strokeWidth="2" strokeLinejoin="round" />
            <polygon points="28,17 32,8 36,17" fill="#ec4899" stroke="#1e293b" strokeWidth="2" strokeLinejoin="round" />
            <circle cx="32" cy="33" r="16.5" fill="#fce7f3" stroke="#1e293b" strokeWidth="2.2" />
            <polygon points="28,37 36,37 32,44" fill="#fbbf24" stroke="#1e293b" strokeWidth="1.6" strokeLinejoin="round" />
          </>
        )}

        {ch.id === 'koda' && (
          <>
            {/* Teapot Fox ears + lid beret */}
            <polygon points="14,28 18,10 27,22" fill="#ef4444" stroke="#1e293b" strokeWidth="2" strokeLinejoin="round" />
            <polygon points="50,28 46,10 37,22" fill="#ef4444" stroke="#1e293b" strokeWidth="2" strokeLinejoin="round" />
            <circle cx="32" cy="35" r="16.5" fill="#fed7aa" stroke="#1e293b" strokeWidth="2.2" />
            <ellipse cx="32" cy="18" rx="9" ry="3.2" fill="#fbbf24" stroke="#1e293b" strokeWidth="1.8" />
            <circle cx="32" cy="13" r="3" fill="#fbbf24" stroke="#1e293b" strokeWidth="1.6" />
            <ellipse cx="32" cy="40" rx="3.5" ry="2.4" fill="#1e293b" />
          </>
        )}

        {ch.id === 'vesper' && (
          <>
            {/* Lantern Moth wings + antennae */}
            <ellipse cx="14" cy="38" rx="10" ry="12" fill="#c4b5fd" stroke="#1e293b" strokeWidth="2" />
            <ellipse cx="50" cy="38" rx="10" ry="12" fill="#c4b5fd" stroke="#1e293b" strokeWidth="2" />
            <path d="M24,18 Q20,10 15,12" fill="none" stroke="#fbbf24" strokeWidth="2.6" strokeLinecap="round" />
            <path d="M40,18 Q44,10 49,12" fill="none" stroke="#fbbf24" strokeWidth="2.6" strokeLinecap="round" />
            <circle cx="32" cy="34" r="16" fill="#f5f3ff" stroke="#1e293b" strokeWidth="2.2" />
            <circle cx="32" cy="52" r="5" fill="#fde047" stroke="#d97706" strokeWidth="1.8" />
          </>
        )}

        {ch.id === 'tango' && (
          <>
            {/* Compass Frog high eyes + crown */}
            <circle cx="22" cy="22" r="7.5" fill="#14b8a6" stroke="#1e293b" strokeWidth="2.2" />
            <circle cx="42" cy="22" r="7.5" fill="#14b8a6" stroke="#1e293b" strokeWidth="2.2" />
            <ellipse cx="32" cy="36" rx="18" ry="14" fill="#2dd4bf" stroke="#1e293b" strokeWidth="2.2" />
            <polygon points="27,16 29,9 32,13 35,9 37,16" fill="#fbbf24" stroke="#1e293b" strokeWidth="1.5" strokeLinejoin="round" />
            <path d="M24,39 Q32,45 40,39" fill="none" stroke="#0f172a" strokeWidth="2.2" strokeLinecap="round" />
          </>
        )}

        {ch.id === 'nori' && (
          <>
            {/* Cloud Cat ears + puffy cloud collar */}
            <polygon points="15,27 18,12 27,21" fill="#6366f1" stroke="#1e293b" strokeWidth="2" strokeLinejoin="round" />
            <polygon points="49,27 46,12 37,21" fill="#6366f1" stroke="#1e293b" strokeWidth="2" strokeLinejoin="round" />
            <circle cx="32" cy="34" r="16.5" fill="#eef2ff" stroke="#1e293b" strokeWidth="2.2" />
            <circle cx="21" cy="50" r="6" fill="#ffffff" stroke="#1e293b" strokeWidth="1.6" />
            <circle cx="32" cy="51" r="6.5" fill="#ffffff" stroke="#1e293b" strokeWidth="1.6" />
            <circle cx="43" cy="50" r="6" fill="#ffffff" stroke="#1e293b" strokeWidth="1.6" />
            <circle cx="32" cy="51" r="3.2" fill="#fbbf24" stroke="#92400e" strokeWidth="1.4" />
          </>
        )}

        {/* Shared cute vinyl-toy eyes & rosy cheeks */}
        {ch.id === 'tango' ? (
          <>
            <circle cx="22" cy="22" r="3.5" fill="#111827" />
            <circle cx="23.2" cy="20.8" r="1.3" fill="#ffffff" />
            <circle cx="42" cy="22" r="3.5" fill="#111827" />
            <circle cx="43.2" cy="20.8" r="1.3" fill="#ffffff" />
            <ellipse cx="20" cy="36" rx="3.5" ry="2" fill="#fb7185" opacity="0.7" />
            <ellipse cx="44" cy="36" rx="3.5" ry="2" fill="#fb7185" opacity="0.7" />
          </>
        ) : (
          <>
            <circle cx="25" cy="33" r="3.3" fill="#111827" />
            <circle cx="26.1" cy="31.8" r="1.2" fill="#ffffff" />
            <circle cx="39" cy="33" r="3.3" fill="#111827" />
            <circle cx="40.1" cy="31.8" r="1.2" fill="#ffffff" />
            <ellipse cx="20" cy="38" rx="3.3" ry="2" fill="#fb7185" opacity="0.65" />
            <ellipse cx="44" cy="38" rx="3.3" ry="2" fill="#fb7185" opacity="0.65" />
          </>
        )}
      </svg>
    </div>
  );
}
