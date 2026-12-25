import { CARD_IDS } from '@rumble-realms/engine';
import { describe, expect, it } from 'vitest';
import {
  BLAST_HASTE,
  BLAST_MS,
  easeOut,
  effectPace,
  fadeAt,
  flightProgress,
  frameAt,
  numberSize,
  shotStyle,
  slashSize,
  stepDust,
} from './effectMotion.ts';
import { FRAMES } from './effectArt.ts';

describe('course of an effect', () => {
  it('goes in fast and out slowly', () => {
    expect(easeOut(0)).toBe(0);
    expect(easeOut(1)).toBe(1);
    expect(easeOut(0.3)).toBeGreaterThan(0.6);
    expect(easeOut(7)).toBe(1);
  });

  it('shows every picture once, in order, up to the last one', () => {
    for (const n of new Set(Object.values(FRAMES))) {
      const seen: number[] = [];
      for (let t = 0; t <= 1; t += 0.001) {
        const f = frameAt(t, n);
        if (seen.at(-1) !== f) seen.push(f);
      }
      expect(seen).toEqual(Array.from({ length: n }, (_, i) => i));
      expect(frameAt(1, n)).toBe(n - 1);
    }
  });

  it('hides the figures behind a ball of fire for at most 80 ms', () => {
    // Picture 3 is the first one that is open in the middle.
    let ms = 0;
    while (frameAt(ms / BLAST_MS, FRAMES.blast, BLAST_HASTE) < 3) ms++;
    expect(ms).toBeLessThanOrEqual(80);
  });

  it('fades only after it has been seen', () => {
    expect(fadeAt(0.5, 0.6)).toBe(1);
    expect(fadeAt(0.8, 0.6)).toBeCloseTo(0.5, 12);
    expect(fadeAt(1, 0.6)).toBe(0);
  });
});

describe('flightProgress', () => {
  it('starts when the launch is shown and arrives with the hit', () => {
    // Events of tick 10 are shown while the battle is at tick 11, those of tick 16 at 17.
    expect(flightProgress(11, 10, 16)).toBe(0);
    expect(flightProgress(14, 10, 16)).toBe(0.5);
    expect(flightProgress(16.99, 10, 16)).toBeLessThan(1);
    expect(flightProgress(17, 10, 16)).toBe(1);
  });
});

describe('effectPace', () => {
  it('follows the speed of the battle', () => {
    expect(effectPace(1, 50)).toBe(1);
    expect(effectPace(2, 50)).toBe(2);
  });
  it('goes on while the battle rests, and does not jump after a pause', () => {
    expect(effectPace(0, 16)).toBe(1);
    expect(effectPace(-80, 16)).toBe(1);
    expect(effectPace(500, 16)).toBe(2);
    expect(effectPace(1, 0)).toBe(1);
  });
});

describe('sizes', () => {
  it('gives heavy weapons a wide trace, light ones a small one, biters none', () => {
    for (const heavy of ['knight', 'berserker', 'golem'] as const) {
      for (const light of ['skeleton', 'zombie', 'summoned_skeleton'] as const) {
        expect(slashSize(heavy)).toBeGreaterThan(1.3 * slashSize(light));
        expect(slashSize(light)).toBeGreaterThan(0);
      }
    }
    for (const none of ['bat', 'shroomling', 'archer', 'healer'] as const) {
      expect(slashSize(none)).toBe(0);
    }
  });

  it('raises dust only below heavy walkers', () => {
    expect(stepDust('golem', 1, false)).toBeGreaterThan(stepDust('knight', 1, false));
    expect(stepDust('archer', 1, false)).toBe(0);
    expect(stepDust('shroomling', 1, false)).toBe(0);
    expect(stepDust('shroomling', 1.6, false)).toBeGreaterThan(0);
    expect(stepDust('golem', 1, true)).toBe(0);
  });

  it('makes big numbers bigger, within limits', () => {
    expect(numberSize(1)).toBe(0.86);
    expect(numberSize(200)).toBeGreaterThan(numberSize(40));
    expect(numberSize(1e6)).toBe(1.4);
  });
});

describe('shotStyle', () => {
  it('gives every shooter its own projectile', () => {
    const styles = (
      ['archer', 'musketeer', 'pyromancer', 'necromancer', 'frost_shaman'] as const
    ).map(shotStyle);
    expect(new Set(styles).size).toBe(5);
    expect(shotStyle('whelp')).toBe('fireball');
    for (const card of CARD_IDS) expect(shotStyle(card)).toBeTruthy();
  });
});
