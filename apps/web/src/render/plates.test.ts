import { GRID_COLS, GRID_ROWS } from '@rumble-realms/engine';
import { describe, expect, it } from 'vitest';
import { computeLayout } from './layout.ts';
import { hexColor, plateBox } from './plates.ts';

const PLATE = { cols: 20, rows: 34 };

describe('plateBox', () => {
  it.each([
    [360, 640],
    [412, 915],
    [430, 932],
    [1600, 900],
  ])('lays the grid of the plate onto the field on %i x %i', (width, height) => {
    const layout = computeLayout(width, height, { top: 60, bottom: 24 });
    const box = plateBox(PLATE, layout);
    const cell = box.width / PLATE.cols;
    expect(cell).toBeCloseTo(layout.cell, 9);
    expect(box.height / PLATE.rows).toBeCloseTo(layout.cell, 9);
    expect(box.left + 4 * cell).toBeCloseTo(layout.left, 9);
    expect(box.top + 5 * cell).toBeCloseTo(layout.top, 9);
    // The field is in the middle of the plate.
    expect(box.left + box.width / 2).toBeCloseTo(layout.left + (GRID_COLS / 2) * cell, 9);
    expect(box.top + box.height / 2).toBeCloseTo(layout.top + (GRID_ROWS / 2) * cell, 9);
  });
});

it('hexColor reads the colour of the manifest', () => {
  expect(hexColor('#2f6a35')).toBe(0x2f6a35);
});
