import { describe, expect, it } from 'vitest';
import { packShelves, type Size } from './packing.ts';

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
