import { describe, expect, it } from 'vitest';
import { packShelves, planAtlas, type Size } from './packing.ts';

const GAP = 4;

function sizes(n: number): Size[] {
  return Array.from({ length: n }, (_, i) => ({
    width: 20.5 + ((i * 37) % 90),
    height: 15 + ((i * 53) % 110) * 1.25,
  }));
}

describe('packShelves', () => {
  it('keeps the rectangles apart and inside the sheet', () => {
    const input = sizes(60);
    const sheet = packShelves(input, GAP, 4096);
    const boxes = input.map((s, i) => ({ ...s, ...(sheet.places[i] as { x: number; y: number }) }));
    for (const [i, a] of boxes.entries()) {
      expect(a.x).toBeGreaterThanOrEqual(GAP);
      expect(a.y).toBeGreaterThanOrEqual(GAP);
      expect(a.x + a.width).toBeLessThanOrEqual(sheet.width - GAP);
      expect(a.y + a.height).toBeLessThanOrEqual(sheet.height - GAP);
      expect(Number.isInteger(a.x) && Number.isInteger(a.y)).toBe(true);
      for (const b of boxes.slice(i + 1)) {
        const apart =
          a.x + a.width + GAP <= b.x ||
          b.x + b.width + GAP <= a.x ||
          a.y + a.height + GAP <= b.y ||
          b.y + b.height + GAP <= a.y;
        expect(apart).toBe(true);
      }
    }
  });

  it('stays within the greatest width and grows in height', () => {
    const sheet = packShelves(sizes(60), GAP, 256);
    expect(sheet.width).toBeLessThanOrEqual(256);
    expect(sheet.height).toBeGreaterThan(256);
  });

  it('is wide enough for the widest rectangle', () => {
    const sheet = packShelves([{ width: 300, height: 2 }], GAP, 4096);
    expect(sheet.width).toBeGreaterThanOrEqual(308);
  });

  it('copes with nothing at all', () => {
    expect(packShelves([], GAP, 4096).places).toEqual([]);
  });
});

describe('planAtlas', () => {
  const MAX = 4096;
  /** About what the small drawings need on a phone. */
  const parts = sizes(110);

  function check(sheets: Size[], scale = 1) {
    const plan = planAtlas(parts, sheets, scale, GAP, MAX);
    expect(Math.max(plan.width, plan.height)).toBeLessThanOrEqual(MAX);
    const boxes = [
      { x: 0, y: 0, width: plan.block.width, height: plan.block.height },
      ...plan.sheets.map((at, i) => ({
        ...at,
        width: (sheets[i] as Size).width * plan.sheetScale,
        height: (sheets[i] as Size).height * plan.sheetScale,
      })),
    ];
    for (const [i, a] of boxes.entries()) {
      expect(a.x + a.width).toBeLessThanOrEqual(plan.width);
      expect(a.y + a.height).toBeLessThanOrEqual(plan.height);
      for (const b of boxes.slice(i + 1)) {
        const apart =
          a.x + a.width <= b.x ||
          b.x + b.width <= a.x ||
          a.y + a.height <= b.y ||
          b.y + b.height <= a.y;
        expect(apart).toBe(true);
      }
    }
    return plan;
  }

  it('worst case: 12 figures in both colours, 62 pictures of 85 x 85 each, in full size', () => {
    // As tools/art/rr/sprites.py packs them: shelves, 2 pixels apart.
    const pictures = Array.from({ length: 62 }, () => ({ width: 85, height: 85 }));
    const side = Math.floor(Math.sqrt(62 * 87 * 87) * 1.08);
    const one = packShelves(pictures, 2, MAX, side);
    // Cell 41 px, figures 1.45 cells wide, resolution 2: 1.19 device pixels per sheet pixel, and
    // sheets are never enlarged.
    const plan = check(Array.from({ length: 24 }, () => one));
    expect(plan.sheetScale).toBe(1);
  });

  it('makes the figures smaller if they do not fit otherwise', () => {
    const plan = check(Array.from({ length: 40 }, () => ({ width: 835, height: 829 })));
    expect(plan.sheetScale).toBeLessThan(1);
    expect(plan.sheetScale).toBeGreaterThan(0.6);
  });

  it('is no bigger than needed for a usual match', () => {
    const plan = check(Array.from({ length: 9 }, () => ({ width: 750, height: 750 })));
    expect(plan.width * plan.height).toBeLessThan(9.5e6);
  });

  it('works without any sheet', () => {
    expect(check([]).sheets).toEqual([]);
  });
});
