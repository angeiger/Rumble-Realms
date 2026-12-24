/**
 * Special cards on offer (SPEC 4.3, 4.5). Chances are per slot, in basis points.
 * Each slot draws one number below SPECIAL_ROLL_RANGE. The chances below are laid end to end
 * in the order of SPECIAL_CHANCES: the roll decides the kind of the slot, a roll beyond the
 * last one leaves a normal card.
 */
import type { OfferKind } from '../types.ts';

export const DOUBLE_CHANCE_BPS = 1200; // 12 %
export const UPGRADE_CHANCE_BPS = 2000; // 20 %
export const ELITE_CHANCE_BPS = 600; // 6 %
export const DRUM_CHANCE_BPS = 400; // 4 %
export const REINFORCE_CHANCE_BPS = 400; // 4 %

/** Special kinds in the order their chances share the roll. */
export const SPECIAL_CHANCES: readonly (readonly [Exclude<OfferKind, 'spawn'>, number])[] = [
  ['double', DOUBLE_CHANCE_BPS],
  ['upgrade', UPGRADE_CHANCE_BPS],
  ['elite', ELITE_CHANCE_BPS],
  ['drum', DRUM_CHANCE_BPS],
  ['reinforce', REINFORCE_CHANCE_BPS],
];

/** At most this many special cards per offer (SPEC 4.3: start value 1). */
export const MAX_SPECIALS_PER_OFFER = 1;
/** Range of the per-slot special roll (= 100 % in basis points). */
export const SPECIAL_ROLL_RANGE = 10000;
/**
 * Range of the per-slot upgrade roll; the upgrade is roll modulo the number of selectable
 * upgrades. 6 is divisible by 1, 2 and 3, so every selectable upgrade is equally likely.
 */
export const UPGRADE_ROLL_RANGE = 6;

/** A double pack spawns this many times the units of the card. */
export const DOUBLE_FACTOR = 2;
/** Elite: factor on the hit points of the champion. */
export const CHAMPION_HP_BPS = 20000;
/** Elite: factor on the damage and healing of the champion. */
export const CHAMPION_POWER_BPS = 20000;
/** War drum: every drum of the round raises the attack rate of all own units by this share. */
export const DRUM_ATTACK_SPEED_BPS = 2000; // +20 %
/** Reinforcements: units added per own card that is already in the army. */
export const REINFORCE_UNITS = 1;
