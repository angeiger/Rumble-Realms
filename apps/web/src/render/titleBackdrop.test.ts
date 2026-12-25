import { describe, expect, it } from 'vitest';
import { ARENA_MANIFEST } from './artManifest.ts';
import { computeLayout } from './layout.ts';
import { plateFit } from './titleBackdrop.ts';

describe('plateFit', () => {
  const plate = ARENA_MANIFEST.meadow;

  it.each([
    [360, 560],
    [412, 760],
    [1600, 800],
  ])('shows the field on the title screen (%i x %i) where a battle would show it', (w, h) => {
    if (plate === undefined) throw new Error('no plate');
    const numbers = plateFit(plate, w, h)
      .match(/-?[\d.]+(?=px)/g)
      ?.map(Number) as number[];
    const [left, top, width, height] = numbers as [number, number, number, number];
    const layout = computeLayout(w, h);
    expect(width / plate.cols).toBeCloseTo(layout.cell, 1);
    expect(height / plate.rows).toBeCloseTo(layout.cell, 1);
    expect(left + 4 * layout.cell).toBeCloseTo(layout.left, 0);
    expect(top + 5 * layout.cell).toBeCloseTo(layout.top, 0);
  });
});
