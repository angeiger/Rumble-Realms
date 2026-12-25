/** Small inline icons in the comic style (dark outline, flat colours). */
import type { ReactElement } from 'react';

const STROKE = '#14172e';

interface IconProps {
  size?: number;
}

export function HeartShape({ size = 20, fill }: IconProps & { fill: string }): ReactElement {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden="true">
      <path
        d="M12 21.2C5 15.6 2.2 12.2 2.2 8.4 2.2 5.3 4.5 3.2 7.2 3.2c2 0 3.8 1.1 4.8 2.9 1-1.8 2.8-2.9 4.8-2.9 2.7 0 5 2.1 5 5.2 0 3.8-2.8 7.2-9.8 12.8Z"
        fill={fill}
        stroke={STROKE}
        strokeWidth="2.4"
        strokeLinejoin="round"
      />
    </svg>
  );
}

export function HpIcon({ size = 14 }: IconProps): ReactElement {
  return <HeartShape size={size} fill="#ff5a5a" />;
}

export function DamageIcon({ size = 14 }: IconProps): ReactElement {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden="true">
      <path
        d="M13 2 4 13h6l-2 9 11-13h-6.5L13 2Z"
        fill="#ffc83a"
        stroke={STROKE}
        strokeWidth="2.2"
        strokeLinejoin="round"
      />
    </svg>
  );
}

export function HealIcon({ size = 14 }: IconProps): ReactElement {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden="true">
      <path
        d="M9 3h6v6h6v6h-6v6H9v-6H3V9h6V3Z"
        fill="#3fc46a"
        stroke={STROKE}
        strokeWidth="2.2"
        strokeLinejoin="round"
      />
    </svg>
  );
}

export function RangeIcon({ size = 14 }: IconProps): ReactElement {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden="true">
      <circle cx="12" cy="12" r="8.5" fill="#8fb8ff" stroke={STROKE} strokeWidth="2.2" />
      <circle cx="12" cy="12" r="3" fill="#fff6d6" stroke={STROKE} strokeWidth="2" />
    </svg>
  );
}

export function ClockIcon({ size = 14 }: IconProps): ReactElement {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden="true">
      <circle cx="12" cy="12" r="9" fill="#fff6d6" stroke={STROKE} strokeWidth="2.2" />
      <path
        d="M12 6.5V12l3.5 2"
        fill="none"
        stroke={STROKE}
        strokeWidth="2.4"
        strokeLinecap="round"
      />
    </svg>
  );
}

export function SpeedIcon({ size = 14 }: IconProps): ReactElement {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden="true">
      <path
        d="M3 12h12M10 6l7 6-7 6"
        fill="none"
        stroke={STROKE}
        strokeWidth="6"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <path
        d="M3 12h12M10 6l7 6-7 6"
        fill="none"
        stroke="#fff6d6"
        strokeWidth="2.6"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

export function CloseIcon({ size = 16 }: IconProps): ReactElement {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden="true">
      <path
        d="M5 5l14 14M19 5 5 19"
        stroke="currentColor"
        strokeWidth="4.5"
        strokeLinecap="round"
      />
    </svg>
  );
}

export function CheckIcon({ size = 16 }: IconProps): ReactElement {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden="true">
      <path
        d="M4.5 12.5l5 5.5L19.5 6.5"
        fill="none"
        stroke="currentColor"
        strokeWidth="4.5"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

export function InfoIcon({ size = 16 }: IconProps): ReactElement {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden="true">
      <circle cx="12" cy="12" r="10" fill="#fff6d6" stroke={STROKE} strokeWidth="2.4" />
      <circle cx="12" cy="7.2" r="1.9" fill={STROKE} />
      <path d="M12 11v6.5" stroke={STROKE} strokeWidth="3" strokeLinecap="round" />
    </svg>
  );
}

export function SwordsIcon({ size = 26 }: IconProps): ReactElement {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden="true">
      <path
        d="M4 3h5l11 11-2.5 2.5L6.5 5.5 4 3Zm16 0h-5L9 9l2.5 2.5L20 3ZM5 19l3 3 3-3-3-3-3 3Zm8.5-3.5 3 3 3-3-3-3-3 3Z"
        fill="currentColor"
        stroke={STROKE}
        strokeWidth="1.8"
        strokeLinejoin="round"
      />
    </svg>
  );
}

export function CardsIcon({ size = 26 }: IconProps): ReactElement {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden="true">
      <rect
        x="2.5"
        y="5"
        width="11"
        height="15"
        rx="2.4"
        transform="rotate(-10 8 12)"
        fill="currentColor"
        stroke={STROKE}
        strokeWidth="1.8"
      />
      <rect
        x="10"
        y="4"
        width="11"
        height="15"
        rx="2.4"
        transform="rotate(8 15.5 11.5)"
        fill="currentColor"
        stroke={STROKE}
        strokeWidth="1.8"
      />
    </svg>
  );
}

/** Profile tab: head and shoulders. */
export function ProfileIcon({ size = 26 }: IconProps): ReactElement {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden="true">
      <circle cx="12" cy="8" r="4.6" fill="currentColor" stroke={STROKE} strokeWidth="1.8" />
      <path
        d="M3.5 21c0-4.6 3.6-7.4 8.5-7.4s8.5 2.8 8.5 7.4Z"
        fill="currentColor"
        stroke={STROKE}
        strokeWidth="1.8"
        strokeLinejoin="round"
      />
    </svg>
  );
}

/** Friends tab: two heads and shoulders. */
export function FriendsIcon({ size = 26 }: IconProps): ReactElement {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden="true">
      <circle cx="16.5" cy="8.6" r="3.4" fill="currentColor" stroke={STROKE} strokeWidth="1.8" />
      <path
        d="M10.5 20.5c0-3.6 2.6-5.8 6-5.8s6 2.2 6 5.8Z"
        fill="currentColor"
        stroke={STROKE}
        strokeWidth="1.8"
        strokeLinejoin="round"
      />
      <circle cx="8" cy="7.6" r="3.9" fill="currentColor" stroke={STROKE} strokeWidth="1.8" />
      <path
        d="M1.5 21c0-4.2 2.9-6.7 6.5-6.7s6.5 2.5 6.5 6.7Z"
        fill="currentColor"
        stroke={STROKE}
        strokeWidth="1.8"
        strokeLinejoin="round"
      />
    </svg>
  );
}

/** Elo: a small trophy. */
export function TrophyIcon({ size = 18 }: IconProps): ReactElement {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden="true">
      <path
        d="M7 3h10v6a5 5 0 0 1-10 0V3Z"
        fill="#ffc83a"
        stroke={STROKE}
        strokeWidth="2.2"
        strokeLinejoin="round"
      />
      <path
        d="M7 5H3.5c0 3 1.4 4.6 3.6 5M17 5h3.5c0 3-1.4 4.6-3.6 5"
        fill="none"
        stroke={STROKE}
        strokeWidth="2.2"
        strokeLinecap="round"
      />
      <path d="M12 14v4M8 21h8" stroke={STROKE} strokeWidth="2.6" strokeLinecap="round" />
    </svg>
  );
}

/** Gold: a coin. */
export function CoinIcon({ size = 18 }: IconProps): ReactElement {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden="true">
      <circle cx="12" cy="12" r="9" fill="#ffc83a" stroke={STROKE} strokeWidth="2.2" />
      <circle cx="12" cy="12" r="5" fill="none" stroke="#c27a00" strokeWidth="2" />
    </svg>
  );
}

/** Jokers: a purple star card. */
export function JokerIcon({ size = 18 }: IconProps): ReactElement {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden="true">
      <rect
        x="4.5"
        y="2.5"
        width="15"
        height="19"
        rx="3"
        fill="#b27bff"
        stroke={STROKE}
        strokeWidth="2.2"
      />
      <path
        d="m12 6.5 1.6 3.4 3.7.4-2.8 2.5.8 3.7-3.3-1.9-3.3 1.9.8-3.7-2.8-2.5 3.7-.4L12 6.5Z"
        fill="#fff6d6"
        stroke={STROKE}
        strokeWidth="1.2"
        strokeLinejoin="round"
      />
    </svg>
  );
}

/** Elite card and champion: a gold crown. */
export function CrownIcon({ size = 16 }: IconProps): ReactElement {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden="true">
      <path
        d="M3 8.5 7.6 12 12 4.5 16.4 12 21 8.5 19 19H5L3 8.5Z"
        fill="#ffc83a"
        stroke={STROKE}
        strokeWidth="2"
        strokeLinejoin="round"
      />
      <circle cx="12" cy="14.2" r="1.7" fill="#ff5a5a" stroke={STROKE} strokeWidth="1.2" />
    </svg>
  );
}

/** War drum: red barrel with a cream skin, two sticks and a few lacing zig-zags. */
export function DrumIcon({ size = 16 }: IconProps): ReactElement {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden="true">
      <path d="m4 2.5 7.5 6.2" stroke={STROKE} strokeWidth="2.6" strokeLinecap="round" />
      <path d="M20 2.5 12.5 8.7" stroke={STROKE} strokeWidth="2.6" strokeLinecap="round" />
      <path
        d="m4 2.5 7.5 6.2M20 2.5l-7.5 6.2"
        stroke="#ffc83a"
        strokeWidth="1.2"
        strokeLinecap="round"
      />
      <path
        d="M3.2 11v6.2c0 2 4.1 3.6 8.8 3.6s8.8-1.6 8.8-3.6V11H3.2Z"
        fill="#ff5a5a"
        stroke={STROKE}
        strokeWidth="2.2"
        strokeLinejoin="round"
      />
      <ellipse cx="12" cy="11" rx="8.8" ry="3.6" fill="#fff6d6" stroke={STROKE} strokeWidth="2.2" />
      <path
        d="m6.4 14.6 2.4 5 2.4-5 2.4 5 2.4-5"
        fill="none"
        stroke={STROKE}
        strokeWidth="1.5"
        strokeLinejoin="round"
        strokeLinecap="round"
      />
    </svg>
  );
}

/** Reinforcements: a banner on a pole with a plus sign. */
export function ReinforceIcon({ size = 16 }: IconProps): ReactElement {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden="true">
      <path d="M5 2.5v19" stroke={STROKE} strokeWidth="3.2" strokeLinecap="round" />
      <path d="M5 2.5v19" stroke="#c9a56b" strokeWidth="1.3" strokeLinecap="round" />
      <path
        d="M5.5 3.5h14.5l-2.6 4.6 2.6 4.6H5.5V3.5Z"
        fill="#3f8cff"
        stroke={STROKE}
        strokeWidth="2.2"
        strokeLinejoin="round"
      />
      <path
        d="M11.7 5.9h2.2v1.9h1.9V10h-1.9v1.9h-2.2V10H9.8V7.8h1.9V5.9Z"
        fill="#fff6d6"
        stroke={STROKE}
        strokeWidth="0.9"
        strokeLinejoin="round"
      />
    </svg>
  );
}
