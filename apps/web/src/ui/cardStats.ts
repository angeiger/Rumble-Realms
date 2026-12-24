/** Card values for display (SPEC 5.2, 6.3): conversion from engine units, German number format. */
import {
  CARDS,
  scaleByLevel,
  TICKS_PER_SECOND,
  type CardDef,
  type CardId,
  type Role,
} from '@rumble-realms/engine';
import { getLocale } from '../i18n/index.ts';

/** A level 1 value scaled to `level`, exactly as the engine does it (SPEC 6.3). */
export const scaleStat = scaleByLevel;

/** Number with at most `digits` decimals and a decimal comma (de) or point (en). */
export function formatNumber(value: number, digits = 1): string {
  const locale = getLocale() === 'de' ? 'de-DE' : 'en-US';
  return new Intl.NumberFormat(locale, { maximumFractionDigits: digits }).format(value);
}

export function intervalSeconds(intervalTicks: number): number {
  return intervalTicks / TICKS_PER_SECOND;
}

/** Fields per second from milli-fields per tick (1,0 field/s = 50). */
export function speedFieldsPerSecond(moveSpeed: number): number {
  return moveSpeed / 50;
}

export type EffectKind = 'damage' | 'heal';
/** `fuse`: the bomb lights its fuse when an enemy is within `range` fields (D-050). */
export type RangeKind = 'melee' | 'fuse' | 'ranged' | 'field';
export type TargetKind = 'ground' | 'groundAir' | 'allies';

export interface CardStats {
  count: number;
  role: Role;
  hp: number;
  effectKind: EffectKind;
  effect: number;
  /** Seconds between attacks; null for one-time attacks. */
  interval: number | null;
  /** Seconds between attacks at the lowest HP, for units that attack faster when hurt (rage). */
  intervalFastest: number | null;
  rangeKind: RangeKind;
  /** Fields; for `ranged` and `fuse`. 0 for `field` (whole field). */
  range: number;
  /** Fields per second. */
  speed: number;
  target: TargetKind;
}

export function getCardStats(card: CardId, level: number): CardStats {
  const def: CardDef = CARDS[card];
  const a = def.attack;
  const base = {
    count: def.count,
    role: def.role,
    hp: scaleStat(def.hp, level),
    speed: speedFieldsPerSecond(def.moveSpeed),
    intervalFastest: null as number | null,
  };
  switch (a.kind) {
    case 'melee':
      return {
        ...base,
        effectKind: 'damage',
        effect: scaleStat(a.damage, level),
        interval: intervalSeconds(a.intervalTicks),
        intervalFastest:
          def.rage === undefined
            ? null
            : intervalSeconds(a.intervalTicks - def.rage.intervalReductionTicks),
        rangeKind: 'melee',
        range: 1,
        target: def.targets.air ? 'groundAir' : 'ground',
      };
    case 'ranged':
      return {
        ...base,
        effectKind: 'damage',
        effect: scaleStat(a.damage, level),
        interval: intervalSeconds(a.intervalTicks),
        rangeKind: 'ranged',
        range: a.range,
        target: def.targets.air ? 'groundAir' : 'ground',
      };
    case 'heal':
      return {
        ...base,
        effectKind: 'heal',
        effect: scaleStat(a.amount, level),
        interval: intervalSeconds(a.intervalTicks),
        rangeKind: 'ranged',
        range: a.range,
        target: 'allies',
      };
    case 'artillery':
      return {
        ...base,
        effectKind: 'damage',
        effect: scaleStat(a.damage, level),
        interval: intervalSeconds(a.intervalTicks),
        rangeKind: 'field',
        range: 0,
        target: 'ground',
      };
    case 'explode':
      return {
        ...base,
        effectKind: 'damage',
        effect: scaleStat(a.damage, level),
        interval: null,
        rangeKind: 'fuse',
        range: a.triggerRange,
        target: 'ground',
      };
  }
}
