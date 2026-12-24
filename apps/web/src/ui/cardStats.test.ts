import { describe, expect, it } from 'vitest';
import { CARDS } from '@rumble-realms/engine';
import { setLocale } from '../i18n/index.ts';
import {
  formatNumber,
  getCardStats,
  intervalSeconds,
  scaleStat,
  speedFieldsPerSecond,
} from './cardStats.ts';
import { intervalText, rangeText } from './CardView.tsx';

describe('card stats', () => {
  it('converts ticks and move speed', () => {
    expect(intervalSeconds(24)).toBe(1.2);
    expect(intervalSeconds(50)).toBe(2.5);
    expect(speedFieldsPerSecond(40)).toBe(0.8);
    expect(speedFieldsPerSecond(90)).toBe(1.8);
  });

  it('scales by level like SPEC 6.3 (+10 % per level)', () => {
    expect(scaleStat(600, 1)).toBe(600);
    expect(scaleStat(600, 5)).toBe(840);
    expect(scaleStat(30, 3)).toBe(36);
  });

  it('reads the level 1 table of SPEC 5.2', () => {
    const healAmount = (CARDS.healer.attack as { amount: number }).amount;
    const knight = getCardStats('knight', 1);
    expect(knight).toMatchObject({
      hp: CARDS.knight.hp,
      effect: 60,
      interval: 1.2,
      rangeKind: 'melee',
    });
    const archer = getCardStats('archer', 1);
    expect(archer).toMatchObject({ count: 3, range: 5, rangeKind: 'ranged', target: 'groundAir' });
    expect(getCardStats('healer', 1)).toMatchObject({ effectKind: 'heal', effect: healAmount });
    expect(getCardStats('tnt', 1)).toMatchObject({ interval: null, rangeKind: 'fuse' });
  });

  it('walking TNT: the fuse starts at 2 fields, not on contact (D-050)', () => {
    expect(getCardStats('tnt', 1)).toMatchObject({ rangeKind: 'fuse', range: 2 });
    setLocale('de');
    expect(rangeText(getCardStats('tnt', 1))).toBe('Lunte 2');
  });

  it('berserker: attack interval from 1,4 s down to 0,6 s (rage)', () => {
    setLocale('de');
    const berserker = getCardStats('berserker', 1);
    expect(berserker).toMatchObject({ interval: 1.4, intervalFastest: 0.6 });
    expect(intervalText(berserker)).toBe('1,4 → 0,6');
    expect(getCardStats('knight', 1).intervalFastest).toBeNull();
    expect(intervalText(getCardStats('knight', 1))).toBe('1,2');
  });

  it('reads the artillery beetle: whole-field range, 6 s interval', () => {
    const beetle = CARDS.beetle.attack as { damage: number; intervalTicks: number };
    expect(getCardStats('beetle', 1)).toMatchObject({
      effect: beetle.damage,
      interval: beetle.intervalTicks / 20,
      rangeKind: 'field',
      target: 'ground',
    });
  });

  it('applies the level', () => {
    expect(getCardStats('knight', 3).hp).toBe(Math.floor((CARDS.knight.hp * 12) / 10));
  });

  it('formats numbers with a decimal comma in German', () => {
    setLocale('de');
    expect(formatNumber(1.2)).toBe('1,2');
    expect(formatNumber(0.8)).toBe('0,8');
    expect(formatNumber(2)).toBe('2');
    setLocale('en');
    expect(formatNumber(1.2)).toBe('1.2');
    setLocale('de');
  });
});
