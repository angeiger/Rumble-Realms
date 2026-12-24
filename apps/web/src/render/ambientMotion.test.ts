import { describe, expect, it } from 'vitest';
import { ambientPose, chance, LIFE, PENNANT_STEPS, type AmbientPose } from './ambientMotion.ts';
import { plateOf, type LifeKind, type LifeSpot } from './artManifest.ts';

const KINDS = Object.keys(LIFE) as LifeKind[];
const COLS = 20;
const ROWS = 34;

function poseAt(spot: LifeSpot, n: number, i: number, now: number): AmbientPose {
  const out = { x: 0, y: 0, w: 0, h: 0, rotation: 0, alpha: 0, tint: 0, step: 0 };
  ambientPose(out, spot, n, i, now, COLS, ROWS);
  return out;
}

describe('ambientPose', () => {
  it.each(KINDS)('%s: always gives a picture that can be drawn', (kind) => {
    for (let n = 0; n < 4; n++) {
      for (let i = 0; i < LIFE[kind].count; i++) {
        for (let now = 0; now < 40_000; now += 137) {
          const p = poseAt([kind, 6, 12, 1], n, i, now);
          for (const v of Object.values(p) as number[]) expect(Number.isFinite(v)).toBe(true);
          expect(p.alpha).toBeGreaterThanOrEqual(0);
          expect(p.alpha).toBeLessThanOrEqual(1);
          expect(p.w).toBeGreaterThanOrEqual(0);
          expect(p.h).toBeGreaterThanOrEqual(0);
          expect(p.step).toBeGreaterThanOrEqual(0);
          expect(p.step).toBeLessThan(PENNANT_STEPS);
        }
      }
    }
  });

  it.each(KINDS.filter((k) => k !== 'snow'))('%s: stays near its place', (kind) => {
    for (let i = 0; i < LIFE[kind].count; i++) {
      for (let now = 0; now < 40_000; now += 211) {
        const p = poseAt([kind, 6, 12, 1], 1, i, now);
        expect(Math.abs(p.x - 6)).toBeLessThan(1.5);
        expect(Math.abs(p.y - 12)).toBeLessThan(2.6);
      }
    }
  });

  it('lets the snow fall over the whole plate', () => {
    let left = 99;
    let right = -99;
    for (let i = 0; i < LIFE.snow.count; i++) {
      for (let now = 0; now < 60_000; now += 499) {
        const p = poseAt(['snow', 6, 12, 1], 0, i, now);
        left = Math.min(left, p.x);
        right = Math.max(right, p.x);
        expect(p.y).toBeGreaterThanOrEqual(-(ROWS - 24) / 2);
        expect(p.y).toBeLessThanOrEqual(24 + (ROWS - 24) / 2);
      }
    }
    expect(left).toBeLessThan(-3);
    expect(right).toBeGreaterThan(15);
  });

  it('gives the same picture for the same moment', () => {
    expect(poseAt(['smoke', 1, 2, 1], 3, 1, 1234)).toEqual(poseAt(['smoke', 1, 2, 1], 3, 1, 1234));
    expect(chance(3, 4)).toBe(chance(3, 4));
    expect(chance(3, 4)).not.toBe(chance(4, 3));
  });
});

describe('places in the plates', () => {
  it('are known kinds and lie on the plate', () => {
    for (const kind of ['meadow', 'swamp', 'mines', 'frost', 'lair'] as const) {
      for (const [name, x, y, size] of plateOf(kind)?.life ?? []) {
        expect(KINDS).toContain(name);
        expect(Math.abs(x - 6)).toBeLessThanOrEqual(COLS / 2);
        expect(y).toBeGreaterThan(-8);
        expect(y).toBeLessThan(29);
        expect(size).toBeGreaterThan(0);
      }
    }
  });
});
