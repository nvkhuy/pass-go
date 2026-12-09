interface IconProps {
  className?: string;
}

export function DiceIcon({ className = 'h-5 w-5' }: IconProps) {
  return (
    <svg viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
      <rect x="3" y="3" width="18" height="18" rx="4.5" fill="currentColor" opacity="0.22" />
      <rect x="3" y="3" width="18" height="18" rx="4.5" stroke="currentColor" strokeWidth="2.2" />
      <circle cx="8.5" cy="8.5" r="1.5" fill="currentColor" />
      <circle cx="15.5" cy="8.5" r="1.5" fill="currentColor" />
      <circle cx="12" cy="12" r="1.6" fill="currentColor" />
      <circle cx="8.5" cy="15.5" r="1.5" fill="currentColor" />
      <circle cx="15.5" cy="15.5" r="1.5" fill="currentColor" />
    </svg>
  );
}

export function CoinIcon({ className = 'h-4 w-4' }: IconProps) {
  return (
    <svg viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
      <circle cx="12" cy="12" r="9.5" fill="#fbbf24" stroke="#b45309" strokeWidth="2" />
      <circle cx="12" cy="12" r="6.5" fill="#fde047" />
      <path
        d="M12 7.5v9M14.3 9.7c0-1-1-1.7-2.3-1.7s-2.3.7-2.3 1.7c0 2.3 4.6 1.5 4.6 3.8 0 1-1 1.8-2.3 1.8s-2.3-.8-2.3-1.8"
        stroke="#92400e"
        strokeWidth="1.9"
        strokeLinecap="round"
      />
    </svg>
  );
}

export function HouseIcon({ className = 'h-4 w-4' }: IconProps) {
  return (
    <svg viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
      <path d="M4 11.5L12 4.5l8 7V20a1 1 0 01-1 1H5a1 1 0 01-1-1v-8.5z" fill="#16a34a" stroke="#14532d" strokeWidth="1.8" strokeLinejoin="round" />
      <path d="M2.5 11.5L12 3.5l9.5 8" stroke="#14532d" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
      <rect x="9.5" y="13.5" width="5" height="7" rx="1" fill="#fef3c7" />
    </svg>
  );
}

export function HotelIcon({ className = 'h-4 w-4' }: IconProps) {
  return (
    <svg viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
      <rect x="4" y="6" width="16" height="15" rx="2" fill="#e63946" stroke="#7f1d1d" strokeWidth="1.8" />
      <rect x="7" y="3" width="10" height="3.5" rx="1" fill="#fbbf24" stroke="#7f1d1d" strokeWidth="1.5" />
      <rect x="7.5" y="9.5" width="3" height="2.8" rx="0.6" fill="#fef08a" />
      <rect x="13.5" y="9.5" width="3" height="2.8" rx="0.6" fill="#fef08a" />
      <rect x="10" y="15" width="4" height="6" rx="0.8" fill="#fef3c7" />
    </svg>
  );
}

export function GavelIcon({ className = 'h-4 w-4' }: IconProps) {
  return (
    <svg viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
      <path d="M14 4l6 6-2.8 2.8-6-6L14 4z" fill="currentColor" opacity="0.3" stroke="currentColor" strokeWidth="2" strokeLinejoin="round" />
      <path d="M12.5 11.5L5 19" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" />
      <path d="M4 20h10" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" />
    </svg>
  );
}

export function TradeIcon({ className = 'h-4 w-4' }: IconProps) {
  return (
    <svg viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
      <path d="M7 8h11m0 0l-3.5-3.5M18 8l-3.5 3.5" stroke="currentColor" strokeWidth="2.3" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M17 16H6m0 0l3.5-3.5M6 16l3.5 3.5" stroke="currentColor" strokeWidth="2.3" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

export function CameraIcon({ className = 'h-4 w-4' }: IconProps) {
  return (
    <svg viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
      <rect x="3" y="6.5" width="18" height="12.5" rx="3" stroke="currentColor" strokeWidth="2.1" />
      <circle cx="12" cy="12.8" r="3.2" stroke="currentColor" strokeWidth="2.1" />
      <path d="M8.5 6.5l1.2-2h4.6l1.2 2" stroke="currentColor" strokeWidth="2" strokeLinejoin="round" />
    </svg>
  );
}

export function BoltIcon({ className = 'h-4 w-4' }: IconProps) {
  return (
    <svg viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
      <path d="M13 2L4.5 13.5H12L11 22l8.5-11.5H12L13 2z" fill="currentColor" />
    </svg>
  );
}

export function SkipIcon({ className = 'h-4 w-4' }: IconProps) {
  return (
    <svg viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
      <path d="M4 6l8 6-8 6V6zm9 0l8 6-8 6V6z" fill="currentColor" />
    </svg>
  );
}

export function ChatIcon({ className = 'h-4 w-4' }: IconProps) {
  return (
    <svg viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
      <path
        d="M5 5h14a2 2 0 012 2v8a2 2 0 01-2 2H9.5L5 20.5V17H5a2 2 0 01-2-2V7a2 2 0 012-2z"
        stroke="currentColor"
        strokeWidth="2.1"
        strokeLinejoin="round"
      />
      <circle cx="9" cy="11" r="1.2" fill="currentColor" />
      <circle cx="12" cy="11" r="1.2" fill="currentColor" />
      <circle cx="15" cy="11" r="1.2" fill="currentColor" />
    </svg>
  );
}

export function SettingsIcon({ className = 'h-4 w-4' }: IconProps) {
  return (
    <svg viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
      <circle cx="12" cy="12" r="3.2" stroke="currentColor" strokeWidth="2.2" />
      <path
        d="M12 3.5v2.2m0 12.6v2.2M3.5 12h2.2m12.6 0h2.2M6 6l1.6 1.6m8.8 8.8L18 18m0-12l-1.6 1.6m-8.8 8.8L6 18"
        stroke="currentColor"
        strokeWidth="2.2"
        strokeLinecap="round"
      />
    </svg>
  );
}

export function TrophyIcon({ className = 'h-6 w-6' }: IconProps) {
  return (
    <svg viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
      <path d="M7 4h10v6a5 5 0 01-10 0V4z" fill="#fbbf24" stroke="#92400e" strokeWidth="1.9" />
      <path d="M7 6H4.5a2 2 0 000 4H7m10-4h2.5a2 2 0 010 4H17" stroke="#92400e" strokeWidth="1.9" strokeLinecap="round" />
      <path d="M12 15v4m-3.5 1h7" stroke="#92400e" strokeWidth="2.2" strokeLinecap="round" />
    </svg>
  );
}

export function TicketIcon({ className = 'h-4 w-4' }: IconProps) {
  return (
    <svg viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
      <path
        d="M4 7a2 2 0 012-2h12a2 2 0 012 2v2.5a2.5 2.5 0 000 5V17a2 2 0 01-2 2H6a2 2 0 01-2-2v-2.5a2.5 2.5 0 000-5V7z"
        fill="currentColor"
        opacity="0.22"
        stroke="currentColor"
        strokeWidth="2"
      />
      <path d="M9.5 12h5" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
    </svg>
  );
}
