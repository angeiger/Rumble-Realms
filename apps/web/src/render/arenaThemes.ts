/**
 * Colours and selection of the battlefield backdrops, one per arena (SPEC 7.5 and 11).
 * Pure data, no Pixi: the drawing lives in `backdrop.ts` and `backdropDecor.ts`.
 *
 * Ground colours keep enough contrast to the team colours (blue and orange-red), to the
 * effect colours (acid, spores, fire, ice) and to each other: the own half and the enemy
 * half always differ in tint, and so do the two checkerboard shades.
 */
import { ARENAS } from '@rumble-realms/engine';

export type ArenaThemeKind = 'meadow' | 'swamp' | 'mines' | 'frost' | 'lair';

export interface ArenaTheme {
  /** Arena number, 1-based (`ARENAS[i].id`). */
  arena: number;
  kind: ArenaThemeKind;
  /** Colour of the canvas outside the field. */
  canvas: number;
  /** Frame around the field. */
  border: number;
  /** Checkerboard shades of the own half and of the enemy half. */
  own: readonly [number, number];
  enemy: readonly [number, number];
  /** Centre lane: edge, fill and speckle colour. */
  laneEdge: number;
  lane: number;
  laneSpeck: number;
}

export const ARENA_THEMES: readonly ArenaTheme[] = [
  {
    arena: 1,
    kind: 'meadow',
    canvas: 0x28592e,
    border: 0x1d4024,
    own: [0x77c35c, 0x6dba54],
    enemy: [0x6db056, 0x64a64f],
    laneEdge: 0xa57c42,
    lane: 0xd9b873,
    laneSpeck: 0xa57c42,
  },
  {
    arena: 2,
    kind: 'swamp',
    canvas: 0x1d2a26,
    border: 0x141f1c,
    own: [0x7b8a62, 0x72815a],
    enemy: [0x667556, 0x5e6c4f],
    laneEdge: 0x3f2a18,
    lane: 0x8a6034,
    laneSpeck: 0x4d3118,
  },
  {
    arena: 3,
    kind: 'mines',
    canvas: 0x2a2433,
    border: 0x1a1621,
    own: [0x9a92a8, 0x908899],
    enemy: [0x7d7589, 0x746c80],
    laneEdge: 0x3c3445,
    lane: 0x5b5366,
    laneSpeck: 0x2f2938,
  },
  {
    arena: 4,
    kind: 'frost',
    canvas: 0x24405c,
    border: 0x16293d,
    own: [0xb3c9de, 0xaac2d8],
    enemy: [0x93aac4, 0x8aa2bd],
    laneEdge: 0x3d7ea6,
    lane: 0x6cb0d4,
    laneSpeck: 0xdff4ff,
  },
  {
    arena: 5,
    kind: 'lair',
    canvas: 0x1d1620,
    border: 0x110c14,
    own: [0x625a70, 0x5a5268],
    enemy: [0x724d4a, 0x694542],
    laneEdge: 0x2b1a1c,
    lane: 0x3a2a30,
    laneSpeck: 0xd4401c,
  },
];

/**
 * The theme of an arena. Unknown, fractional or non-finite numbers fall back to the nearest
 * known arena (below 1 to the first, above the last to the last, garbage to the first), so
 * the renderer never fails on a bad value.
 */
export function arenaTheme(arena: number): ArenaTheme {
  const first = ARENA_THEMES[0] as ArenaTheme;
  if (!Number.isFinite(arena)) return first;
  const index = Math.min(Math.max(Math.trunc(arena), 1), ARENAS.length) - 1;
  return ARENA_THEMES[index] ?? first;
}
