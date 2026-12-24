/**
 * What moves around the field: smoke from the chimneys, fireflies, snow ... Pure functions of the
 * time without Pixi and without a state: the same moment always gives the same picture. The
 * places come from the plate itself (`life` in arenas.json, written by tools/art).
 *
 * Lengths are cells, times are milliseconds. Nothing here knows the battle.
 */
import type { LifeKind, LifeSpot } from './artManifest.ts';

export type AmbientPicture =
  'smoke' | 'pennant' | 'butterfly' | 'bubble' | 'mist' | 'glow' | 'twinkle' | 'flake' | 'aurora';

/** Place of one picture; one object is used again for all of them. */
export interface AmbientPose {
  x: number;
  y: number;
  /** Displayed width and height. */
  w: number;
  h: number;
  rotation: number;
  alpha: number;
  tint: number;
  /** Step of the animation, for pictures that have several. */
  step: number;
}

interface Kind {
  picture: AmbientPicture;
  /** Pictures per place. */
  count: number;
  /** Only adds light. */
  light: boolean;
  /** Also shown (at rest) with reduced motion. */
  still: boolean;
}

export const PENNANT_STEPS = 6;

export const LIFE: Readonly<Record<LifeKind, Kind>> = {
  smoke: { picture: 'smoke', count: 4, light: false, still: false },
  pennant: { picture: 'pennant', count: 1, light: false, still: true },
  butterfly: { picture: 'butterfly', count: 1, light: false, still: false },
  bubbles: { picture: 'bubble', count: 3, light: false, still: false },
  firefly: { picture: 'glow', count: 1, light: true, still: true },
  mist: { picture: 'mist', count: 1, light: false, still: true },
  lantern: { picture: 'glow', count: 1, light: true, still: true },
  rune: { picture: 'glow', count: 1, light: true, still: true },
  twinkle: { picture: 'twinkle', count: 1, light: true, still: false },
  snow: { picture: 'flake', count: 44, light: false, still: false },
  aurora: { picture: 'aurora', count: 1, light: true, still: true },
  lava: { picture: 'glow', count: 1, light: true, still: true },
  embers: { picture: 'glow', count: 4, light: true, still: false },
};

const TAU = Math.PI * 2;
const WINGS = [0xffe27a, 0xfff6e0, 0xf7a8c8, 0xc9e88a] as const;

/** A fixed random number in 0..1 for two whole numbers. */
export function chance(a: number, b: number): number {
  let h = Math.imul(a + 1, 0x9e3779b1) ^ Math.imul(b + 1, 0x85ebca6b);
  h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d);
  h = Math.imul(h ^ (h >>> 12), 0x297a2d39);
  return ((h ^ (h >>> 15)) >>> 0) / 4294967296;
}

function fract(v: number): number {
  return v - Math.floor(v);
}

/** Two slow waves that never quite repeat, about -1..1. */
function sway(now: number, period: number, seed: number): number {
  return (
    0.62 * Math.sin((now / period + seed) * TAU) +
    0.38 * Math.sin((now / period) * 14.7 + seed * 40)
  );
}

/**
 * Fills `out` with picture `i` of place number `n` at the time `now`.
 * `rows` and `cols` is the size of the plate, over which the snow falls.
 */
export function ambientPose(
  out: AmbientPose,
  spot: LifeSpot,
  n: number,
  i: number,
  now: number,
  cols: number,
  rows: number,
): void {
  const [kind, sx, sy, size] = spot;
  const seed = chance(n, i);
  out.x = sx;
  out.y = sy;
  out.rotation = 0;
  out.alpha = 1;
  out.tint = 0xffffff;
  out.step = 0;
  switch (kind) {
    case 'smoke': {
      const u = fract(now / 5600 + i / LIFE.smoke.count + chance(n, 9));
      out.x += 0.75 * u * u + 0.1 * Math.sin(u * 7 + n);
      out.y -= 2.3 * u * size;
      out.w = out.h = (0.26 + 0.85 * u) * size;
      out.rotation = (seed - 0.5) * 2 + u * 0.8;
      out.alpha = 0.72 * Math.min(1, u * 7) * (1 - u) ** 1.2;
      break;
    }
    case 'pennant':
      out.w = 0.95 * size;
      out.h = 1.05 * size;
      out.step = Math.floor(now / 130 + seed * PENNANT_STEPS) % PENNANT_STEPS;
      break;
    case 'butterfly': {
      const away = 0.95;
      out.x += away * sway(now, 9000, seed);
      out.y += 0.8 * away * sway(now, 7300, seed + 0.37) + 0.06 * Math.sin(now / 160);
      // It rests now and then with its wings closed halfway.
      const rest = Math.sin(now / 2900 + seed * 9) > 0.86;
      out.w = 0.44 * (rest ? 0.5 : 0.36 + 0.64 * Math.abs(Math.sin(now / 95 + seed * 5)));
      out.h = 0.4;
      out.rotation = 0.5 * Math.cos((now / 9000 + seed) * TAU);
      out.tint = WINGS[n % WINGS.length] as number;
      break;
    }
    case 'bubbles': {
      const time = now / (2500 + 900 * seed) + seed * 7;
      const round = Math.floor(time);
      const u = time - round;
      const grown = Math.min(1, u / 0.72);
      const burst = Math.max(0, (u - 0.72) / 0.1);
      out.x += 0.8 * (chance(round + 31 * i, n) - 0.5);
      out.y += 0.5 * (chance(round + 31 * i, n + 77) - 0.5);
      out.w = out.h = (0.12 + 0.2 * grown + 0.12 * Math.min(1, burst)) * (0.7 + 0.6 * seed);
      out.alpha = burst >= 1 ? 0 : 0.9 * Math.min(1, u * 9) * (1 - burst);
      break;
    }
    case 'firefly': {
      out.x += 0.9 * sway(now, 11000, seed);
      out.y += 0.8 * sway(now, 8700, seed + 0.61);
      const beat = 0.5 + 0.5 * Math.sin(now / 620 + seed * 20);
      out.w = out.h = 0.36 + 0.16 * beat;
      out.alpha = 0.25 + 0.7 * beat * beat;
      out.tint = 0xd8ff7a;
      break;
    }
    case 'mist':
      out.x += 0.45 * Math.sin(now / 7000 + seed * TAU);
      out.w = 3.4 * size;
      out.h = 1.3 * size;
      out.alpha = 0.26 + 0.09 * Math.sin(now / 4100 + seed * 9);
      break;
    case 'lantern':
    case 'rune': {
      const warm = kind === 'lantern';
      // Flames flicker, the rune breathes.
      const beat = warm
        ? 0.6 * sway(now, 900, seed) + 0.4 * Math.sin(now / 47 + seed * 30)
        : Math.sin(now / 1500);
      out.w = out.h = (1.7 + 0.1 * beat) * size;
      out.alpha = 0.42 + 0.1 * beat;
      out.tint = warm ? 0xffa844 : 0x7de6ff;
      break;
    }
    case 'twinkle': {
      const u = fract(now / 3600 + seed * 5) / 0.17;
      out.x += 0.25 * (chance(Math.floor(now / 3600 + seed * 5), n) - 0.5);
      out.w = out.h = u < 1 ? 0.62 * size * Math.sin(u * Math.PI) : 0;
      out.rotation = 0.5 * u;
      out.alpha = u < 1 ? 0.95 : 0;
      break;
    }
    case 'snow': {
      const near = chance(i, 3);
      const fall = now / (15000 - 6500 * near) + chance(i, 1);
      const lap = Math.floor(fall);
      out.y = (fall - lap) * rows - (rows - 24) / 2;
      out.x = fract(chance(i, lap + 11) + 0.1 * (fall - lap)) * cols - (cols - 12) / 2;
      out.x += 0.25 * Math.sin(now / 1300 + seed * 20);
      out.w = out.h = 0.1 + 0.13 * near;
      out.alpha = 0.5 + 0.35 * near;
      break;
    }
    case 'aurora':
      out.x += 0.5 * Math.sin(now / 6100 + n);
      out.w = 6.4 * size;
      out.h = (2.3 + 0.35 * Math.sin(now / 3300 + n * 2)) * size;
      out.rotation = 0.05 * Math.sin(now / 5200 + n);
      out.alpha = 0.3 + 0.1 * Math.sin(now / 2700 + n * 2.3);
      out.tint = n % 2 === 0 ? 0x6dffc4 : 0x9d8cff;
      break;
    case 'lava':
      out.w = 3.2;
      out.h = 1.15;
      out.alpha = 0.2 + 0.09 * sway(now, 3800, seed);
      out.tint = 0xff7a2a;
      break;
    case 'embers': {
      const time = now / (2300 + 1300 * seed) + seed * 9;
      const round = Math.floor(time);
      const u = time - round;
      out.x += 1.1 * (chance(round, n + 7 * i) - 0.5) + 0.22 * Math.sin(u * 8 + seed * 9);
      out.y -= 2.4 * u;
      out.w = out.h = 0.24 * (1 - 0.6 * u);
      out.alpha = Math.min(1, u * 8) * (1 - u);
      out.tint = 0xffa03c;
      break;
    }
  }
}
