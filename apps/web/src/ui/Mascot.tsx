import type { ReactElement } from 'react';

const LINE = '#14172e';

/**
 * Grummel, the mascot: a small friendly thundercloud (the "rumble" of Rumble Realms) with a
 * bucket for a helmet.
 */
export function Mascot({ size = 72 }: { size?: number }): ReactElement {
  return (
    <svg
      className="mascot"
      width={size}
      height={size}
      viewBox="2 4 96 98"
      aria-hidden="true"
      data-testid="mascot"
    >
      <g stroke={LINE} strokeWidth="4" strokeLinejoin="round" strokeLinecap="round">
        {/* Lightning below the cloud */}
        <path d="M36 74 25 88h9l-5 12 19-17h-9l9-9Z" fill="#ffc83a" strokeWidth="3" />
        <path d="M66 74 56 87h8l-4 11 17-16h-8l7-8Z" fill="#ffc83a" strokeWidth="3" />
        {/* Cloud */}
        <path
          d="M24 78C10 78 5 69 7 61c1-7 7-11 12-11-1-13 9-21 20-20 7-9 26-9 33 2 12 0 18 9 16 19 6 3 8 9 6 15-2 8-9 12-17 12Z"
          fill="#8fa8ff"
        />
        <path d="M22 71c-6-1-8-6-6-10" fill="none" stroke="#c9d5ff" strokeWidth="5" />
        {/* Bucket helmet */}
        <path d="M31 35 36 11c9-5 24-4 32 1l4 23c-12 6-30 6-41 0Z" fill="#c5ccdb" />
        <path d="M29 34c12 7 32 7 45 0" fill="none" strokeWidth="6" />
        <path d="M43 15l-3 13" fill="none" stroke="#fff" strokeWidth="4" />
        {/* Face */}
        <ellipse cx="40" cy="52" rx="7" ry="8.5" fill="#fff" strokeWidth="3" />
        <ellipse cx="62" cy="52" rx="7" ry="8.5" fill="#fff" strokeWidth="3" />
        <path d="M43 64c4 7 13 7 17 0Z" fill="#7a1f3a" strokeWidth="3" />
      </g>
      <circle cx="42" cy="53" r="3.6" fill={LINE} />
      <circle cx="64" cy="53" r="3.6" fill={LINE} />
      <circle cx="29" cy="62" r="4" fill="#ff9bb0" />
      <circle cx="73" cy="62" r="4" fill="#ff9bb0" />
    </svg>
  );
}
