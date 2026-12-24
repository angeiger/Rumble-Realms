import { describe, expect, it } from 'vitest';
import { QUALITY_LEVELS, QualityGovernor } from './quality.ts';

const LOWEST = QUALITY_LEVELS.length - 1;

/** Feeds `seconds` of frames of `ms` each (or of a function of the level); lists the changes. */
function run(q: QualityGovernor, seconds: number, ms: number | ((level: number) => number)) {
  const levels: number[] = [];
  let t = 0;
  while (t < seconds * 1000) {
    const dt = typeof ms === 'number' ? ms : ms(q.level);
    if (q.frame(dt)) levels.push(q.level);
    t += dt;
  }
  return levels;
}

describe('QUALITY_LEVELS', () => {
  it('get cheaper from level to level', () => {
    for (let i = 1; i < QUALITY_LEVELS.length; i++) {
      const a = QUALITY_LEVELS[i - 1]!;
      const b = QUALITY_LEVELS[i]!;
      expect(b.particles).toBeLessThan(a.particles);
      expect(b.maxParticles).toBeLessThan(a.maxParticles);
      expect(b.maxNumbers).toBeLessThan(a.maxNumbers);
      expect(b.maxResolution).toBeLessThanOrEqual(a.maxResolution);
    }
  });
});

describe('QualityGovernor', () => {
  it('keeps the full quality on a fast device', () => {
    const q = new QualityGovernor();
    expect(run(q, 120, 16.7)).toEqual([]);
    expect(run(q, 60, 8.3)).toEqual([]);
    expect(q.settings).toBe(QUALITY_LEVELS[0]);
  });

  it('ignores single hiccups and pauses', () => {
    const q = new QualityGovernor();
    for (let i = 0; i < 20; i++) {
      expect(run(q, 2, 16.7)).toEqual([]);
      expect(q.frame(150)).toBe(false);
      expect(q.frame(5000)).toBe(false);
      expect(q.frame(0)).toBe(false);
      expect(q.frame(Number.NaN)).toBe(false);
    }
    expect(q.level).toBe(0);
  });

  it('needs some seconds of slow frames before it reacts', () => {
    const q = new QualityGovernor();
    expect(run(q, 2, 30)).toEqual([]);
    expect(run(q, 2, 30)).toEqual([1]);
  });

  it('goes down only as far as needed', () => {
    const q = new QualityGovernor();
    expect(run(q, 15, (level) => [34, 26, 17, 12][level]!)).toEqual([1, 2]);
  });

  it('stays at the lowest level if that helps, but is still slow', () => {
    const q = new QualityGovernor();
    expect(run(q, 60, (level) => [60, 50, 40, 30][level]!)).toEqual([1, 2, 3]);
    expect(q.level).toBe(LOWEST);
  });

  it('returns to full quality for good if economy changes nothing (30 Hz limit)', () => {
    const q = new QualityGovernor();
    expect(run(q, 60, 33.3)).toEqual([1, 2, 3, 0]);
    expect(run(q, 60, 33.3)).toEqual([]);
    expect(q.level).toBe(0);
  });

  it('tries a better level again after a good while, ever more rarely', () => {
    const q = new QualityGovernor();
    // Full quality is always too slow, level 1 is fine.
    const changes: number[] = [];
    let t = 0;
    while (t < 400_000) {
      const dt = q.level === 0 ? 30 : 16.7;
      if (q.frame(dt)) changes.push(Math.round(t / 1000));
      t += dt;
    }
    expect(q.level).toBeLessThanOrEqual(1);
    // Down, up, down, up, ...: the good spells between get longer.
    const ups = changes.filter((_, i) => i % 2 === 1);
    const downs = changes.filter((_, i) => i % 2 === 0);
    const spells = ups.map((up, i) => up - downs[i]!);
    expect(spells.length).toBeGreaterThanOrEqual(3);
    for (let i = 1; i < spells.length; i++)
      expect(spells[i]!).toBeGreaterThan(spells[i - 1]! * 1.7);
  });
});
