import { describe, expect, it } from 'vitest';
import { ARENAS, GRID_COLS, GRID_ROWS } from '@rumble-realms/engine';
import { ARENA_THEMES, arenaTheme } from './arenaThemes.ts';
import { drawBackdrop } from './backdrop.ts';
import { computeLayout } from './layout.ts';
import { PALETTE } from './palette.ts';

/** Relative luminance (sRGB) of a 0xRRGGBB colour. */
function luminance(color: number): number {
  const ch = (shift: number): number => {
    const v = ((color >> shift) & 0xff) / 255;
    return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * ch(16) + 0.7152 * ch(8) + 0.0722 * ch(0);
}

/** Distance of two colours in RGB space (0 to about 441). */
function distance(a: number, b: number): number {
  return Math.hypot(
    ((a >> 16) & 0xff) - ((b >> 16) & 0xff),
    ((a >> 8) & 0xff) - ((b >> 8) & 0xff),
    (a & 0xff) - (b & 0xff),
  );
}

describe('arenaTheme', () => {
  it('has exactly one theme per arena, in order', () => {
    expect(ARENA_THEMES.map((t) => t.arena)).toEqual(ARENAS.map((a) => a.id));
    for (const a of ARENAS) expect(arenaTheme(a.id).arena).toBe(a.id);
  });

  it('gives every arena its own look', () => {
    expect(new Set(ARENA_THEMES.map((t) => t.kind)).size).toBe(ARENAS.length);
    expect(new Set(ARENA_THEMES.map((t) => t.canvas)).size).toBe(ARENAS.length);
    expect(new Set(ARENA_THEMES.map((t) => t.own[0])).size).toBe(ARENAS.length);
  });

  it('keeps the meadow for arena 1', () => {
    const t = arenaTheme(1);
    expect(t.kind).toBe('meadow');
    expect(t.canvas).toBe(0x28592e);
    expect(t.own).toEqual([0x77c35c, 0x6dba54]);
  });

  it('falls back to the nearest arena for bad numbers', () => {
    expect(arenaTheme(0).arena).toBe(1);
    expect(arenaTheme(-3).arena).toBe(1);
    expect(arenaTheme(Number.NaN).arena).toBe(1);
    expect(arenaTheme(Number.POSITIVE_INFINITY).arena).toBe(1);
    expect(arenaTheme(2.9).arena).toBe(2);
    expect(arenaTheme(6).arena).toBe(ARENAS.length);
    expect(arenaTheme(999).arena).toBe(ARENAS.length);
  });

  it('tells the two halves and the two shades apart', () => {
    for (const t of ARENA_THEMES) {
      expect(t.own).not.toEqual(t.enemy);
      expect(t.own[0]).not.toBe(t.own[1]);
      expect(t.enemy[0]).not.toBe(t.enemy[1]);
      expect(Math.abs(luminance(t.own[0]) - luminance(t.enemy[0]))).toBeGreaterThan(0.01);
    }
  });

  it('keeps the team colours readable on every ground', () => {
    for (const t of ARENA_THEMES) {
      for (const ground of [...t.own, ...t.enemy]) {
        expect(distance(PALETTE.teamOwn.main, ground)).toBeGreaterThan(90);
        expect(distance(PALETTE.teamEnemy.main, ground)).toBeGreaterThan(90);
      }
    }
  });
});

/** Stand-in for a Pixi `Graphics` that records every call. */
function recorder(): { g: never; calls: string[] } {
  const calls: string[] = [];
  const g: object = new Proxy(
    {},
    {
      get: (_target, name) => {
        return (...args: unknown[]) => {
          calls.push(`${String(name)}(${JSON.stringify(args)})`);
          return g;
        };
      },
    },
  );
  return { g: g as never, calls };
}

describe('drawBackdrop', () => {
  const layout = computeLayout(412, 915);

  it('draws the same picture every time, for every arena and view direction', () => {
    for (const a of ARENAS) {
      for (const me of [0, 1] as const) {
        const first = recorder();
        const second = recorder();
        drawBackdrop(first.g, layout, me, a.id);
        drawBackdrop(second.g, layout, me, a.id);
        expect(first.calls.length).toBeGreaterThan(GRID_COLS * GRID_ROWS);
        expect(second.calls).toEqual(first.calls);
      }
    }
  });

  it('draws a different backdrop per arena', () => {
    const pictures = ARENAS.map((a) => {
      const r = recorder();
      drawBackdrop(r.g, layout, 0, a.id);
      return r.calls.join('\n');
    });
    expect(new Set(pictures).size).toBe(ARENAS.length);
  });

  it('uses the meadow without an arena', () => {
    const plain = recorder();
    const one = recorder();
    drawBackdrop(plain.g, layout, 0);
    drawBackdrop(one.g, layout, 0, 1);
    expect(plain.calls).toEqual(one.calls);
  });

  it('puts the own half at the bottom for both viewing directions', () => {
    /** Colour of the tile at screen row `row`, column 0: the fill after its rect. */
    const tileColor = (calls: string[], row: number): number => {
      const rect = `rect(${JSON.stringify([
        layout.left,
        layout.top + row * layout.cell,
        layout.cell + 0.5,
        layout.cell + 0.5,
      ])})`;
      const at = calls.indexOf(rect);
      expect(at).toBeGreaterThanOrEqual(0);
      const fill = /^fill\(\[(\d+)\]\)$/.exec(calls[at + 1] ?? '');
      return Number(fill?.[1]);
    };
    for (const a of ARENAS) {
      const theme = arenaTheme(a.id);
      // The own half is at the bottom for both players (player 1 sees the field turned).
      for (const me of [0, 1] as const) {
        const r = recorder();
        drawBackdrop(r.g, layout, me, a.id);
        expect(tileColor(r.calls, GRID_ROWS - 1)).toBe(theme.own[(GRID_ROWS - 1) % 2]);
        expect(tileColor(r.calls, 0)).toBe(theme.enemy[0]);
      }
    }
  });

  it('draws nothing for a field without size', () => {
    const r = recorder();
    drawBackdrop(r.g, { cell: 0, left: 0, top: 0, width: 0, height: 0 }, 0, 3);
    expect(r.calls).toEqual([]);
  });
});
