import { afterEach, describe, expect, it } from 'vitest';
import de from './de.json';
import en from './en.json';
import { setLocale } from './index.ts';
import { tn } from './plural.ts';

afterEach(() => setLocale('de'));

describe('tn (singular forms)', () => {
  it('uses the singular text for exactly 1, otherwise the plural', () => {
    expect(tn('detail.missingCopies', 1, { n: 1 })).toBe('Dir fehlt noch 1 Kopie.');
    expect(tn('detail.missingCopies', 3, { n: 3 })).toBe('Dir fehlen noch 3 Kopien.');
    expect(tn('detail.missingCopies', 0, { n: 0 })).toBe('Dir fehlen noch 0 Kopien.');
    setLocale('en');
    expect(tn('battle.livesOf', 1, { name: 'Ann', lives: 1 })).toBe('Ann: 1 life');
    expect(tn('battle.livesOf', 3, { name: 'Ann', lives: 3 })).toBe('Ann: 3 lives');
    expect(tn('detail.jokersHave', 1, { n: 1 })).toBe('You have 1 joker');
    expect(tn('pack.jokers', 1, { n: 1 })).toBe('+1 joker');
  });

  it('every singular key exists in both languages', () => {
    const ones = Object.keys(de).filter((k) => k.endsWith('One'));
    expect(ones.length).toBeGreaterThan(5);
    for (const key of ones) expect(en).toHaveProperty(key);
    for (const key of Object.keys(en).filter((k) => k.endsWith('One')))
      expect(de).toHaveProperty(key);
  });
});
