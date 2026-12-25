/**
 * Pure rules of how the battle effects move (docs/GRAFIK.md 8): in fast, out more slowly. No Pixi,
 * no DOM; what runs per frame allocates nothing.
 */
import type { CardId } from '@rumble-realms/engine';
import type { FigureId } from './figures.ts';
import { clamp } from './motion.ts';

const TICK_MS = 50;

/** 0 -> 1, fast at first. */
export function easeOut(t: number): number {
  const u = 1 - clamp(t, 0, 1);
  return 1 - u * u * u;
}

/** Usual haste of an animation, and that of a ball of fire, which hides what is behind it. */
export const HASTE = 0.8;
export const BLAST_HASTE = 0.5;
/** Length of a big explosion; its first three pictures, the solid ones, last 80 ms of it. */
export const BLAST_MS = 430;

/**
 * Picture of an animation of `n` pictures at `t` (0..1): the first ones are shorter, the more so
 * the smaller `haste` is (1 = all the same).
 */
export function frameAt(t: number, n: number, haste = HASTE): number {
  return Math.min(n - 1, Math.floor(Math.pow(clamp(t, 0, 1), haste) * n));
}

/** Opacity at `t` (0..1): full until `hold`, then down to nothing. */
export function fadeAt(t: number, hold: number): number {
  if (t <= hold) return 1;
  return clamp((1 - t) / (1 - hold), 0, 1);
}

/**
 * How much of its way a projectile has flown. The events of the tick that starts at time t are
 * shown from t + 1 on, the launch as well as the hit; so it starts at 0 when it appears and
 * arrives (1) in the very frame of the hit.
 */
export function flightProgress(time: number, launchTick: number, impactTick: number): number {
  return (time - 1 - launchTick) / (impactTick - launchTick);
}

/**
 * How fast the effects run compared with real time: at double speed twice as many of them start,
 * so each has to be over in half the time. While the battle rests they go on at normal speed.
 */
export function effectPace(ticks: number, ms: number): number {
  if (!(ms > 0)) return 1;
  return clamp((ticks * TICK_MS) / ms, 1, 2);
}

/** Size of the trace of a blow in cells; 0 for those who bite, bump, shoot or heal. */
const SLASHES: Partial<Record<FigureId, number>> = {
  knight: 1.35,
  berserker: 1.5,
  golem: 1.55,
  assassin: 1.05,
  mini_golem: 0.95,
  skeleton: 0.85,
  zombie: 0.85,
  summoned_skeleton: 0.75,
};

export function slashSize(figure: FigureId): number {
  return SLASHES[figure] ?? 0;
}

/** Dust per step of heavy figures: size of the cloud in cells; 0 for light ones. */
const STEPS: Partial<Record<FigureId, number>> = {
  golem: 0.62,
  beetle: 0.42,
  knight: 0.34,
  berserker: 0.36,
  mini_golem: 0.32,
};
/** From this size on every walker is heavy (giant mushroom). */
const HEAVY_SIZE = 1.5;

export function stepDust(figure: FigureId, size: number, air: boolean): number {
  if (air) return 0;
  const base = STEPS[figure] ?? (size >= HEAVY_SIZE ? 0.36 : 0);
  return base * Math.sqrt(size);
}

export type ShotStyle = 'arrow' | 'bullet' | 'fireball' | 'skull' | 'ice' | 'petal';

/** What a unit of `card` shoots. */
export function shotStyle(card: CardId): ShotStyle {
  switch (card) {
    case 'archer':
      return 'arrow';
    case 'pyromancer':
    case 'whelp':
      return 'fireball';
    case 'necromancer':
      return 'skull';
    case 'frost_shaman':
      return 'ice';
    case 'healer':
      return 'petal';
    default:
      return 'bullet';
  }
}

/** Size factor of a floating number: big hits stand out, small ones stay small. */
export function numberSize(amount: number): number {
  return clamp(0.86 + 0.14 * Math.log2(Math.max(1, amount) / 20), 0.86, 1.4);
}
