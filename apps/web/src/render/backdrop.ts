/**
 * The plain field that stands in for the plate of an arena while it cannot be loaded: a frame, a
 * checkerboard with a tint per half and the centre lane, in the colours of `arenaThemes.ts`.
 */
import { GRID_COLS, GRID_ROWS, type PlayerIndex } from '@rumble-realms/engine';
import type { Graphics } from 'pixi.js';
import { arenaTheme } from './arenaThemes.ts';
import type { FieldLayout } from './layout.ts';
import { isOwnHalf } from './layout.ts';

/** Draws the field into `g` (which should be empty). Unknown arenas fall back to the nearest one. */
export function drawBackdrop(g: Graphics, layout: FieldLayout, me: PlayerIndex, arena = 1): void {
  const { cell, left, top, width, height } = layout;
  if (cell <= 0) return;
  const theme = arenaTheme(arena);

  const frame = cell * 0.22;
  g.roundRect(left - frame, top - frame, width + 2 * frame, height + 2 * frame, cell * 0.3).fill(
    theme.border,
  );

  // Checkerboard. Row 0 of the view is the top of the screen.
  for (let row = 0; row < GRID_ROWS; row++) {
    // Field row belonging to this screen row.
    const fy = me === 0 ? GRID_ROWS - 1 - row : row;
    const palette = isOwnHalf(me, fy) ? theme.own : theme.enemy;
    for (let col = 0; col < GRID_COLS; col++) {
      g.rect(left + col * cell, top + row * cell, cell + 0.5, cell + 0.5).fill(
        palette[(row + col) % 2] as number,
      );
    }
  }

  const lane = cell * 0.5;
  const mid = top + height / 2;
  g.rect(left, mid - lane / 2 - cell * 0.05, width, lane + cell * 0.1).fill(theme.laneEdge);
  g.rect(left, mid - lane / 2, width, lane).fill(theme.lane);
}
