/**
 * Decoration of the arena backdrops 2 to 5 (SPEC 7.5 and 11): the swamp, the mines, the
 * frozen peaks and the dragon lair. Three layers per theme, all drawn once into one
 * `Graphics` by `drawBackdrop`:
 *  - `drawEdgeDecor`: props around the field, on the canvas outside of it,
 *  - `drawFieldDetail`: a few very faint marks on the tiles (never in the centre lane),
 *  - `drawLane`: the centre lane that separates the two halves.
 *
 * Everything is placed by a seeded generator, so a backdrop looks the same on every start.
 * Figures stand on top of the field, so nothing here is brighter or louder than they are.
 */
import { GRID_COLS, GRID_ROWS, HALF_ROWS } from '@rumble-realms/engine';
import type { Graphics } from 'pixi.js';
import type { ArenaTheme, ArenaThemeKind } from './arenaThemes.ts';
import type { FieldLayout } from './layout.ts';
import { PALETTE } from './palette.ts';

/** Small deterministic random generator: the decoration is the same on every start. */
export function mulberry32(seed: number): () => number {
  let a = seed;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

type Rnd = () => number;
/** One prop: `x`, `y` is the foot of the prop, `c` the cell size. */
type Prop = (g: Graphics, x: number, y: number, c: number, rnd: Rnd) => void;

const OUT = PALETTE.outline;

const lw = (c: number, k = 0.06): number => Math.max(1, c * k);
const pick = <T>(items: readonly T[], rnd: Rnd): T => items[Math.floor(rnd() * items.length)] as T;

/** A line with a dark outline: the comic look for branches, rails and stalks. */
function thickLine(
  g: Graphics,
  x1: number,
  y1: number,
  x2: number,
  y2: number,
  width: number,
  color: number,
  outline = OUT,
): void {
  const edge = Math.max(1, width * 0.3);
  g.moveTo(x1, y1)
    .lineTo(x2, y2)
    .stroke({ color: outline, width: width + edge * 2, cap: 'round' });
  g.moveTo(x1, y1).lineTo(x2, y2).stroke({ color, width, cap: 'round' });
}

function shadow(g: Graphics, x: number, y: number, rx: number, ry: number): void {
  g.ellipse(x, y, rx, ry).fill({ color: 0x000000, alpha: 0.28 });
}

// ---------------------------------------------------------------------------------------
// Placement
// ---------------------------------------------------------------------------------------

interface Spot {
  x: number;
  y: number;
  /** Farther away from the field: drawn first and smaller props. */
  far: boolean;
}

/** Positions around the field (left, right, top, bottom), sorted from top to bottom. */
function edgeSpots(layout: FieldLayout, rnd: Rnd): Spot[] {
  const { cell, left, top, width, height } = layout;
  const spots: Spot[] = [];
  const rows = Math.ceil(height / (cell * 0.8)) + 4;
  for (let i = -2; i < rows; i++) {
    const y = top + i * cell * 0.8 + rnd() * cell * 0.2;
    spots.push({ x: left - cell * (0.3 + rnd() * 0.4), y, far: false });
    spots.push({ x: left + width + cell * (0.3 + rnd() * 0.4), y, far: false });
    if (i % 2 === 0) {
      spots.push({ x: left - cell * (1.0 + rnd() * 0.6), y: y + cell * 0.4, far: true });
      spots.push({ x: left + width + cell * (1.0 + rnd() * 0.6), y: y + cell * 0.4, far: true });
    }
  }
  const cols = Math.ceil(width / (cell * 0.9)) + 1;
  for (let i = 0; i < cols; i++) {
    const x = left + i * cell * 0.9 + rnd() * cell * 0.2;
    spots.push({ x, y: top - cell * (0.2 + rnd() * 0.3), far: false });
    spots.push({ x: x + cell * 0.45, y: top - cell * (0.9 + rnd() * 0.4), far: true });
    spots.push({ x, y: top + height + cell * (0.55 + rnd() * 0.3), far: false });
    spots.push({ x: x + cell * 0.45, y: top + height + cell * (1.3 + rnd() * 0.4), far: true });
  }
  return spots.sort((a, b) => a.y - b.y);
}

/** Whether screen row `row` belongs to the two centre rows, where the lane runs. */
const isLaneRow = (row: number): boolean => row === HALF_ROWS - 1 || row === HALF_ROWS;

/** Random position inside the field, never in the centre lane. Returns null if rejected. */
function fieldSpot(
  layout: FieldLayout,
  rnd: Rnd,
): { x: number; y: number; row: number; col: number } | null {
  const { cell, left, top } = layout;
  const col = Math.floor(rnd() * GRID_COLS);
  const row = Math.floor(rnd() * GRID_ROWS);
  const fx = 0.1 + rnd() * 0.8;
  const fy = 0.15 + rnd() * 0.75;
  if (isLaneRow(row)) return null;
  return { x: left + (col + fx) * cell, y: top + (row + fy) * cell, row, col };
}

// ---------------------------------------------------------------------------------------
// Props: swamp
// ---------------------------------------------------------------------------------------

const deadTree: Prop = (g, x, y, c, rnd) => {
  const h = c * (1.2 + rnd() * 0.6);
  const w = c * 0.17;
  const lean = (rnd() - 0.5) * c * 0.3;
  shadow(g, x, y + c * 0.04, c * 0.32, c * 0.1);
  for (const s of [-1, 1]) {
    const by = y - h * (0.45 + rnd() * 0.3);
    const bx = x + lean * 0.6;
    thickLine(
      g,
      bx,
      by,
      bx + s * c * (0.35 + rnd() * 0.25),
      by - c * (0.3 + rnd() * 0.3),
      c * 0.1,
      0x5a4636,
    );
  }
  g.poly([x - w, y, x - w * 0.45 + lean, y - h, x + w * 0.45 + lean, y - h, x + w, y])
    .fill(0x5a4636)
    .stroke({ color: OUT, width: lw(c), join: 'round' });
  g.ellipse(x - w * 0.2, y - h * 0.4, w * 0.22, h * 0.14).fill({ color: 0x3a2b20, alpha: 0.8 });
};

const reeds: Prop = (g, x, y, c, rnd) => {
  const n = 4 + Math.floor(rnd() * 3);
  shadow(g, x, y + c * 0.03, c * 0.28, c * 0.08);
  for (let i = 0; i < n; i++) {
    const sx = x + (i - (n - 1) / 2) * c * 0.11;
    const h = c * (0.6 + rnd() * 0.5);
    const tx = sx + (rnd() - 0.5) * c * 0.25;
    thickLine(g, sx, y, tx, y - h, c * 0.05, 0x8aa34a);
    if (i % 2 === 0) {
      g.ellipse(tx, y - h, c * 0.06, c * 0.13)
        .fill(0x7a4a28)
        .stroke({ color: OUT, width: lw(c, 0.04) });
    }
  }
};

const skull: Prop = (g, x, y, c) => {
  const r = c * 0.2;
  shadow(g, x, y + c * 0.02, r * 1.2, r * 0.4);
  g.circle(x, y - r * 0.9, r)
    .fill(PALETTE.bone)
    .stroke({ color: OUT, width: lw(c) });
  g.roundRect(x - r * 0.55, y - r * 0.25, r * 1.1, r * 0.7, r * 0.2)
    .fill(PALETTE.bone)
    .stroke({ color: OUT, width: lw(c) });
  g.circle(x - r * 0.38, y - r * 0.95, r * 0.26).fill(OUT);
  g.circle(x + r * 0.38, y - r * 0.95, r * 0.26).fill(OUT);
  g.rect(x - r * 0.3, y - r * 0.02, r * 0.6, r * 0.04).fill(OUT);
};

const boneHeap: Prop = (g, x, y, c, rnd) => {
  shadow(g, x, y + c * 0.04, c * 0.42, c * 0.12);
  // Crossed bones, then a skull on top.
  const s = rnd() < 0.5 ? 1 : -1;
  for (const d of [-1, 1]) {
    const x1 = x - d * c * 0.32;
    const x2 = x + d * c * 0.32;
    thickLine(g, x1, y - c * 0.02, x2, y - c * 0.2 * s - c * 0.05, c * 0.1, PALETTE.bone);
    g.circle(x1, y - c * 0.02, c * 0.09).fill(PALETTE.bone);
    g.circle(x2, y - c * 0.2 * s - c * 0.05, c * 0.09).fill(PALETTE.bone);
  }
  skull(g, x, y - c * 0.1, c * 0.9, rnd);
};

const ribs: Prop = (g, x, y, c) => {
  shadow(g, x, y + c * 0.03, c * 0.4, c * 0.1);
  thickLine(g, x, y, x, y - c * 0.9, c * 0.1, PALETTE.bone);
  for (let i = 0; i < 4; i++) {
    const ry = y - c * (0.2 + i * 0.2);
    const reach = c * (0.46 - i * 0.05);
    for (const d of [-1, 1]) {
      g.moveTo(x, ry)
        .quadraticCurveTo(x + d * reach, ry - c * 0.22, x + d * reach * 0.8, ry + c * 0.14)
        .stroke({ color: OUT, width: c * 0.13, cap: 'round' });
      g.moveTo(x, ry)
        .quadraticCurveTo(x + d * reach, ry - c * 0.22, x + d * reach * 0.8, ry + c * 0.14)
        .stroke({ color: PALETTE.bone, width: c * 0.07, cap: 'round' });
    }
  }
};

const pond: Prop = (g, x, y, c, rnd) => {
  const rx = c * (0.5 + rnd() * 0.3);
  const ry = rx * 0.5;
  g.ellipse(x, y, rx, ry)
    .fill(0x2b5a4e)
    .stroke({ color: OUT, width: lw(c) });
  g.ellipse(x - rx * 0.15, y - ry * 0.2, rx * 0.62, ry * 0.5).fill({ color: 0x3f8a72, alpha: 0.8 });
  g.ellipse(x - rx * 0.3, y - ry * 0.35, rx * 0.22, ry * 0.14).fill({
    color: 0xbff0d0,
    alpha: 0.7,
  });
  // A lily pad.
  g.circle(x + rx * 0.35, y + ry * 0.1, c * 0.1).fill(0x6fb040);
};

const SWAMP_NEAR: readonly Prop[] = [deadTree, reeds, reeds, boneHeap, pond, skull, ribs];
const SWAMP_FAR: readonly Prop[] = [deadTree, deadTree, reeds, pond];

// ---------------------------------------------------------------------------------------
// Props: mines
// ---------------------------------------------------------------------------------------

const rock: Prop = (g, x, y, c, rnd) => {
  const r = c * (0.35 + rnd() * 0.25);
  const pts: number[] = [];
  const n = 7;
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2;
    const k = 0.78 + rnd() * 0.3;
    pts.push(x + Math.cos(a) * r * k, y - r * 0.55 + Math.sin(a) * r * 0.7 * k);
  }
  shadow(g, x, y + c * 0.02, r * 1.05, r * 0.28);
  g.poly(pts)
    .fill(pick([0x6d6073, 0x7a6a62, 0x5f5668], rnd))
    .stroke({ color: OUT, width: lw(c), join: 'round' });
  g.ellipse(x - r * 0.25, y - r * 0.85, r * 0.4, r * 0.2).fill({ color: 0xffffff, alpha: 0.2 });
};

const crystals: Prop = (g, x, y, c, rnd) => {
  const color = pick([0x4fe0c8, 0xb26bff, 0xff7ab8], rnd);
  shadow(g, x, y + c * 0.02, c * 0.38, c * 0.1);
  const n = 3;
  for (let i = 0; i < n; i++) {
    const dx = (i - 1) * c * 0.2;
    const h = c * (0.55 + (i === 1 ? 0.35 : rnd() * 0.15));
    const w = c * 0.13;
    const tilt = (i - 1) * c * 0.08;
    g.poly([
      x + dx - w,
      y,
      x + dx - w + tilt * 0.3,
      y - h * 0.7,
      x + dx + tilt,
      y - h,
      x + dx + w + tilt * 0.3,
      y - h * 0.7,
      x + dx + w,
      y,
    ])
      .fill(color)
      .stroke({ color: OUT, width: lw(c), join: 'round' });
    g.poly([
      x + dx - w * 0.5,
      y - c * 0.05,
      x + dx - w * 0.4,
      y - h * 0.65,
      x + dx + tilt * 0.6,
      y - h * 0.9,
      x + dx - w * 0.05,
      y - h * 0.6,
    ]).fill({ color: 0xffffff, alpha: 0.35 });
  }
  g.circle(x, y - c * 0.5, c * 0.5).fill({ color, alpha: 0.12 });
};

const lantern: Prop = (g, x, y, c) => {
  shadow(g, x, y + c * 0.02, c * 0.2, c * 0.06);
  g.circle(x, y - c * 0.95, c * 0.95).fill({ color: 0xffc24a, alpha: 0.13 });
  g.circle(x, y - c * 0.95, c * 0.55).fill({ color: 0xffd877, alpha: 0.16 });
  thickLine(g, x, y, x, y - c * 1.1, c * 0.09, PALETTE.wood);
  g.roundRect(x - c * 0.13, y - c * 1.2, c * 0.26, c * 0.3, c * 0.06)
    .fill(0xffd34a)
    .stroke({ color: OUT, width: lw(c) });
  g.rect(x - c * 0.16, y - c * 1.24, c * 0.32, c * 0.06).fill(OUT);
};

const beam: Prop = (g, x, y, c) => {
  shadow(g, x, y + c * 0.02, c * 0.5, c * 0.1);
  for (const d of [-1, 1]) {
    g.rect(x + d * c * 0.38 - c * 0.08, y - c * 1.3, c * 0.16, c * 1.3)
      .fill(PALETTE.wood)
      .stroke({ color: OUT, width: lw(c) });
  }
  g.rect(x - c * 0.55, y - c * 1.4, c * 1.1, c * 0.18)
    .fill(PALETTE.woodDark)
    .stroke({ color: OUT, width: lw(c) });
  g.rect(x - c * 0.4, y - c * 1.22, c * 0.8, c * 0.1).fill({ color: 0x000000, alpha: 0.25 });
};

const oreCart: Prop = (g, x, y, c) => {
  shadow(g, x, y + c * 0.02, c * 0.5, c * 0.1);
  for (const d of [-1, 1]) g.circle(x + d * c * 0.27, y - c * 0.1, c * 0.1).fill(OUT);
  g.poly([
    x - c * 0.42,
    y - c * 0.62,
    x + c * 0.42,
    y - c * 0.62,
    x + c * 0.32,
    y - c * 0.14,
    x - c * 0.32,
    y - c * 0.14,
  ])
    .fill(0x7a5030)
    .stroke({ color: OUT, width: lw(c), join: 'round' });
  g.rect(x - c * 0.44, y - c * 0.66, c * 0.88, c * 0.1).fill(0x4a4f63);
  for (const [dx, dy] of [
    [-0.2, -0.74],
    [0.02, -0.8],
    [0.22, -0.72],
  ] as const) {
    g.circle(x + dx * c, y + dy * c, c * 0.1)
      .fill(PALETTE.gold)
      .stroke({ color: OUT, width: lw(c, 0.04) });
  }
};

const MINES_NEAR: readonly Prop[] = [rock, rock, crystals, lantern, beam, oreCart];
const MINES_FAR: readonly Prop[] = [rock, rock, rock, crystals];

// ---------------------------------------------------------------------------------------
// Props: frost
// ---------------------------------------------------------------------------------------

const pine: Prop = (g, x, y, c, rnd) => {
  const s = c * (0.85 + rnd() * 0.4);
  shadow(g, x, y + s * 0.03, s * 0.4, s * 0.1);
  g.rect(x - s * 0.06, y - s * 0.2, s * 0.12, s * 0.2)
    .fill(PALETTE.woodDark)
    .stroke({ color: OUT, width: lw(c, 0.04) });
  const tiers = [
    { w: 0.46, y0: -0.12, y1: -0.62 },
    { w: 0.37, y0: -0.45, y1: -0.98 },
    { w: 0.26, y0: -0.8, y1: -1.32 },
  ];
  for (const t of tiers) {
    g.poly([x - s * t.w, y + s * t.y0, x, y + s * t.y1, x + s * t.w, y + s * t.y0])
      .fill(0x2f7366)
      .stroke({ color: OUT, width: lw(c), join: 'round' });
    // Snow cap on the upper part of the tier.
    const k = 0.45;
    const cy = t.y1 + (t.y0 - t.y1) * k;
    const cw = t.w * (1 - k);
    g.poly([
      x - s * cw,
      y + s * cy,
      x,
      y + s * t.y1,
      x + s * cw,
      y + s * cy,
      x + s * cw * 0.4,
      y + s * (cy + 0.06),
      x - s * cw * 0.2,
      y + s * (cy - 0.01),
    ]).fill(0xf2f8ff);
  }
};

const drift: Prop = (g, x, y, c, rnd) => {
  const rx = c * (0.5 + rnd() * 0.35);
  g.ellipse(x, y, rx, rx * 0.4)
    .fill(0xeaf3fb)
    .stroke({ color: 0x6f90b3, width: lw(c) });
  g.ellipse(x + rx * 0.25, y + rx * 0.06, rx * 0.6, rx * 0.2).fill({ color: 0xbcd3e8, alpha: 0.7 });
};

const iceCrystal: Prop = (g, x, y, c, rnd) => {
  shadow(g, x, y + c * 0.02, c * 0.36, c * 0.09);
  for (const [dx, k] of [
    [-0.18, 0.7],
    [0.14, 1],
    [0.34, 0.6],
  ] as const) {
    const h = c * (0.7 + rnd() * 0.2) * k;
    const w = c * 0.12;
    const px = x + dx * c;
    g.poly([px - w, y, px - w, y - h * 0.75, px, y - h, px + w, y - h * 0.75, px + w, y])
      .fill(0x9fe6ff)
      .stroke({ color: 0x1d4f7a, width: lw(c), join: 'round' });
    g.poly([
      px - w * 0.5,
      y - c * 0.04,
      px - w * 0.5,
      y - h * 0.7,
      px - w * 0.05,
      y - h * 0.9,
      px - w * 0.05,
      y - c * 0.04,
    ]).fill({ color: 0xffffff, alpha: 0.5 });
  }
};

const snowman: Prop = (g, x, y, c) => {
  shadow(g, x, y + c * 0.02, c * 0.3, c * 0.08);
  g.circle(x, y - c * 0.22, c * 0.24)
    .fill(0xf4f9ff)
    .stroke({ color: 0x4a6a8c, width: lw(c) });
  g.circle(x, y - c * 0.58, c * 0.18)
    .fill(0xf4f9ff)
    .stroke({ color: 0x4a6a8c, width: lw(c) });
  g.poly([x, y - c * 0.58, x + c * 0.2, y - c * 0.54, x, y - c * 0.52]).fill(PALETTE.fire);
  g.circle(x - c * 0.06, y - c * 0.62, c * 0.025).fill(OUT);
  g.circle(x + c * 0.06, y - c * 0.62, c * 0.025).fill(OUT);
  g.rect(x - c * 0.14, y - c * 0.8, c * 0.28, c * 0.1).fill(PALETTE.teamEnemy.dark);
  g.rect(x - c * 0.1, y - c * 0.94, c * 0.2, c * 0.16).fill(PALETTE.grayDark);
};

const FROST_NEAR: readonly Prop[] = [pine, pine, pine, drift, iceCrystal, snowman];
const FROST_FAR: readonly Prop[] = [pine, pine, drift];

// ---------------------------------------------------------------------------------------
// Props: dragon lair
// ---------------------------------------------------------------------------------------

const lavaPool: Prop = (g, x, y, c, rnd) => {
  const rx = c * (0.55 + rnd() * 0.3);
  const ry = rx * 0.5;
  g.ellipse(x, y, rx * 1.9, ry * 1.9).fill({ color: 0xff5a1c, alpha: 0.12 });
  g.ellipse(x, y, rx, ry)
    .fill(0xc9301a)
    .stroke({ color: OUT, width: lw(c, 0.09) });
  g.ellipse(x, y, rx * 0.78, ry * 0.72).fill(0xff7a1c);
  g.ellipse(x - rx * 0.1, y - ry * 0.1, rx * 0.4, ry * 0.36).fill(0xffd23a);
};

const basalt: Prop = (g, x, y, c, rnd) => {
  shadow(g, x, y + c * 0.03, c * 0.5, c * 0.12);
  for (const [dx, k] of [
    [-0.28, 0.75],
    [0.04, 1.1],
    [0.34, 0.6],
  ] as const) {
    const h = c * (0.7 + rnd() * 0.35) * k;
    const w = c * 0.15;
    const px = x + dx * c;
    g.poly([px - w, y, px - w, y - h, px - w * 0.2, y - h - w * 0.5, px + w, y - h, px + w, y])
      .fill(0x4b4358)
      .stroke({ color: OUT, width: lw(c), join: 'round' });
    g.poly([
      px - w,
      y - h,
      px - w * 0.2,
      y - h - w * 0.5,
      px + w,
      y - h,
      px + w * 0.2,
      y - h + w * 0.5,
    ]).fill(0x6d6480);
    g.rect(px + w * 0.3, y - h * 0.9, w * 0.3, h * 0.8).fill({ color: 0x000000, alpha: 0.25 });
  }
};

const coinPile: Prop = (g, x, y, c, rnd) => {
  const rx = c * (0.55 + rnd() * 0.25);
  g.circle(x, y - rx * 0.4, rx * 1.3).fill({ color: 0xffc83a, alpha: 0.1 });
  shadow(g, x, y + c * 0.03, rx * 1.05, rx * 0.25);
  g.poly([
    x - rx,
    y,
    x - rx * 0.55,
    y - rx * 0.55,
    x - rx * 0.15,
    y - rx * 0.85,
    x + rx * 0.2,
    y - rx * 0.8,
    x + rx * 0.6,
    y - rx * 0.5,
    x + rx,
    y,
  ])
    .fill(PALETTE.gold)
    .stroke({ color: OUT, width: lw(c), join: 'round' });
  for (let i = 0; i < 7; i++) {
    const cx = x + (rnd() - 0.5) * rx * 1.5;
    const cy = y - rx * (0.1 + rnd() * 0.5);
    g.ellipse(cx, cy, c * 0.09, c * 0.065)
      .fill(i % 3 === 0 ? 0xfff3a8 : 0xe3a21c)
      .stroke({ color: 0x8a5a0c, width: lw(c, 0.03) });
  }
  g.poly([
    x + rx * 0.1,
    y - rx * 0.78,
    x + rx * 0.22,
    y - rx * 0.98,
    x + rx * 0.34,
    y - rx * 0.78,
    x + rx * 0.22,
    y - rx * 0.66,
  ])
    .fill(pick([0xe23d3d, 0x3b78f0, 0x3fc46a], rnd))
    .stroke({ color: OUT, width: lw(c, 0.04), join: 'round' });
};

const stalagmite: Prop = (g, x, y, c, rnd) => {
  shadow(g, x, y + c * 0.02, c * 0.3, c * 0.08);
  for (const [dx, k] of [
    [-0.14, 0.7],
    [0.1, 1],
  ] as const) {
    const h = c * (0.8 + rnd() * 0.4) * k;
    g.poly([x + dx * c - c * 0.17, y, x + dx * c, y - h, x + dx * c + c * 0.17, y])
      .fill(0x3d3547)
      .stroke({ color: OUT, width: lw(c), join: 'round' });
  }
};

const LAIR_NEAR: readonly Prop[] = [lavaPool, basalt, coinPile, coinPile, ribs, stalagmite];
const LAIR_FAR: readonly Prop[] = [basalt, stalagmite, lavaPool, coinPile];

// ---------------------------------------------------------------------------------------
// Edge decoration
// ---------------------------------------------------------------------------------------

/** Soft, wide marks on the canvas that tie the props together (mist, drifts, glow). */
function drawAmbient(g: Graphics, layout: FieldLayout, kind: ArenaThemeKind, rnd: Rnd): void {
  const { cell, left, top, width, height } = layout;
  const blobs = Math.ceil(height / (cell * 2.5));
  for (let i = 0; i <= blobs; i++) {
    const y = top + (i / blobs) * height;
    for (const side of [-1, 1]) {
      const x = side < 0 ? left - cell * 0.4 : left + width + cell * 0.4;
      const r = cell * (1.3 + rnd() * 0.8);
      if (kind === 'swamp')
        g.ellipse(x, y, r * 1.5, r * 0.5).fill({ color: 0xcfe8d6, alpha: 0.07 });
      if (kind === 'mines') g.ellipse(x, y, r, r * 1.1).fill({ color: 0x4a3d56, alpha: 0.5 });
      if (kind === 'frost') g.ellipse(x, y, r * 1.3, r * 0.6).fill({ color: 0x3d6288, alpha: 0.7 });
      if (kind === 'lair') g.ellipse(x, y, r * 1.2, r).fill({ color: 0x5a1c14, alpha: 0.35 });
    }
  }
}

export function drawEdgeDecor(g: Graphics, layout: FieldLayout, kind: ArenaThemeKind): void {
  const { cell } = layout;
  const props: Record<Exclude<ArenaThemeKind, 'meadow'>, [readonly Prop[], readonly Prop[]]> = {
    swamp: [SWAMP_NEAR, SWAMP_FAR],
    mines: [MINES_NEAR, MINES_FAR],
    frost: [FROST_NEAR, FROST_FAR],
    lair: [LAIR_NEAR, LAIR_FAR],
  };
  if (kind === 'meadow') return;
  const [near, far] = props[kind];
  const seed = { swamp: 4242, mines: 1717, frost: 9090, lair: 6666 }[kind];
  const rnd = mulberry32(seed);
  drawAmbient(g, layout, kind, rnd);
  const spots = edgeSpots(layout, rnd);
  // Far props first, so the near ones overlap them.
  for (const pass of [true, false]) {
    for (const spot of spots) {
      if (spot.far !== pass) continue;
      const list = spot.far ? far : near;
      const scale = spot.far ? 0.8 : 1;
      pick(list, rnd)(g, spot.x, spot.y, cell * scale, rnd);
    }
  }
}

// ---------------------------------------------------------------------------------------
// Faint marks on the tiles
// ---------------------------------------------------------------------------------------

export function drawFieldDetail(g: Graphics, layout: FieldLayout, kind: ArenaThemeKind): void {
  const { cell } = layout;
  if (kind === 'meadow') return;
  const rnd = mulberry32({ swamp: 31, mines: 32, frost: 33, lair: 34 }[kind]);
  for (let i = 0; i < 80; i++) {
    const s = fieldSpot(layout, rnd);
    const k = rnd();
    if (s === null) continue;
    const { x, y } = s;
    if (kind === 'swamp') {
      if (k < 0.35) {
        g.ellipse(x, y, cell * 0.2, cell * 0.09).fill({ color: 0x2b5a4e, alpha: 0.4 });
        g.ellipse(x - cell * 0.05, y - cell * 0.02, cell * 0.09, cell * 0.035).fill({
          color: 0xbff0d0,
          alpha: 0.35,
        });
      } else if (k < 0.7) {
        for (const dx of [-0.1, 0, 0.1]) {
          g.moveTo(x + dx * cell, y)
            .lineTo(x + dx * cell * 1.5, y - cell * 0.17)
            .stroke({ color: 0x4d6a34, width: Math.max(1, cell * 0.04), cap: 'round', alpha: 0.6 });
        }
      } else {
        g.ellipse(x, y, cell * 0.07, cell * 0.035).fill({ color: PALETTE.bone, alpha: 0.5 });
      }
    } else if (kind === 'mines') {
      if (k < 0.45) {
        g.ellipse(x, y, cell * 0.1, cell * 0.07).fill({ color: 0x5b5366, alpha: 0.55 });
      } else if (k < 0.8) {
        g.moveTo(x - cell * 0.15, y)
          .lineTo(x - cell * 0.03, y - cell * 0.07)
          .lineTo(x + cell * 0.04, y + cell * 0.02)
          .lineTo(x + cell * 0.16, y - cell * 0.05)
          .stroke({ color: 0x3c3445, width: Math.max(1, cell * 0.035), cap: 'round', alpha: 0.45 });
      } else {
        g.poly([
          x,
          y - cell * 0.09,
          x + cell * 0.05,
          y,
          x,
          y + cell * 0.05,
          x - cell * 0.05,
          y,
        ]).fill({ color: 0x4fe0c8, alpha: 0.55 });
      }
    } else if (kind === 'frost') {
      if (k < 0.4) {
        g.ellipse(x, y, cell * 0.16, cell * 0.07).fill({ color: 0xf2f8ff, alpha: 0.45 });
      } else if (k < 0.75) {
        const r = cell * 0.07;
        g.moveTo(x - r, y)
          .lineTo(x + r, y)
          .moveTo(x, y - r)
          .lineTo(x, y + r)
          .stroke({ color: 0xffffff, width: Math.max(1, cell * 0.03), cap: 'round', alpha: 0.75 });
      } else {
        g.moveTo(x - cell * 0.14, y + cell * 0.02)
          .lineTo(x, y - cell * 0.04)
          .lineTo(x + cell * 0.13, y + cell * 0.03)
          .stroke({ color: 0x6f90b3, width: Math.max(1, cell * 0.03), cap: 'round', alpha: 0.5 });
      }
    } else if (k < 0.45) {
      // Claw scratches.
      for (const dx of [-0.07, 0, 0.07]) {
        g.moveTo(x + dx * cell, y - cell * 0.1)
          .lineTo(x + dx * cell + cell * 0.07, y + cell * 0.1)
          .stroke({ color: 0x241a28, width: Math.max(1, cell * 0.03), cap: 'round', alpha: 0.4 });
      }
    } else if (k < 0.8) {
      g.moveTo(x - cell * 0.14, y)
        .lineTo(x - cell * 0.02, y - cell * 0.06)
        .lineTo(x + cell * 0.05, y + cell * 0.03)
        .lineTo(x + cell * 0.15, y - cell * 0.03)
        .stroke({ color: 0x2b1a1c, width: Math.max(1, cell * 0.04), cap: 'round', alpha: 0.5 });
    } else {
      g.circle(x, y, cell * 0.03).fill({ color: 0xb03018, alpha: 0.5 });
    }
  }
}

// ---------------------------------------------------------------------------------------
// Centre lane
// ---------------------------------------------------------------------------------------

/** Zigzag line from `x0` to `x1` around `y` (cracks in ice and stone). */
function crack(g: Graphics, x0: number, x1: number, y: number, amp: number, steps: number): void {
  g.moveTo(x0, y);
  for (let i = 1; i <= steps; i++) {
    g.lineTo(
      x0 + ((x1 - x0) * i) / steps,
      y + (i % 2 === 0 ? -1 : 1) * amp * (i % 3 === 0 ? 0.4 : 1),
    );
  }
}

export function drawLane(g: Graphics, layout: FieldLayout, theme: ArenaTheme): void {
  const { cell, left, top, width, height } = layout;
  const mid = top + height / 2;
  const laneH = theme.kind === 'frost' ? cell * 0.6 : cell * 0.5;
  const y0 = mid - laneH / 2;

  if (theme.kind === 'lair') {
    // Heat glow around the bridge.
    g.rect(left, mid - cell * 0.55, width, cell * 1.1).fill({ color: 0xd2361a, alpha: 0.18 });
  }
  g.rect(left, y0 - cell * 0.05, width, laneH + cell * 0.1).fill(theme.laneEdge);
  g.rect(left, y0, width, laneH).fill(theme.lane);

  switch (theme.kind) {
    case 'swamp': {
      // Boardwalk: gaps between the planks and a nail in each plank.
      const plank = cell * 0.5;
      for (let x = left + plank; x < left + width - 1; x += plank) {
        g.rect(x - cell * 0.015, y0, cell * 0.03, laneH).fill({
          color: theme.laneSpeck,
          alpha: 0.9,
        });
      }
      for (let x = left + plank / 2; x < left + width; x += plank) {
        g.circle(x, y0 + laneH * 0.28, cell * 0.025).fill({ color: theme.laneSpeck, alpha: 0.8 });
        g.circle(x, y0 + laneH * 0.72, cell * 0.025).fill({ color: theme.laneSpeck, alpha: 0.8 });
      }
      break;
    }
    case 'mines': {
      // Mine cart track: sleepers, then two rails.
      for (let x = left + cell * 0.2; x < left + width; x += cell * 0.4) {
        g.rect(x - cell * 0.05, y0 - cell * 0.03, cell * 0.1, laneH + cell * 0.06)
          .fill(PALETTE.woodDark)
          .stroke({ color: OUT, width: Math.max(1, cell * 0.02) });
      }
      for (const dy of [0.28, 0.72]) {
        const ry = y0 + laneH * dy;
        g.moveTo(left, ry)
          .lineTo(left + width, ry)
          .stroke({ color: OUT, width: cell * 0.09 });
        g.moveTo(left, ry)
          .lineTo(left + width, ry)
          .stroke({ color: 0xaab3c6, width: cell * 0.045 });
      }
      break;
    }
    case 'frost': {
      // Frozen river: a light shine and cracks.
      g.rect(left, y0 + laneH * 0.12, width, laneH * 0.2).fill({ color: 0xffffff, alpha: 0.28 });
      const rnd = mulberry32(5);
      for (let x = left; x < left + width - cell; x += cell * (1.4 + rnd())) {
        crack(
          g,
          x,
          x + cell * (0.8 + rnd() * 0.6),
          y0 + laneH * (0.4 + rnd() * 0.3),
          cell * 0.07,
          4,
        );
        g.stroke({
          color: theme.laneSpeck,
          width: Math.max(1, cell * 0.03),
          cap: 'round',
          alpha: 0.9,
        });
      }
      break;
    }
    case 'lair': {
      // Obsidian bridge with glowing cracks.
      const rnd = mulberry32(8);
      for (let x = left; x < left + width - cell; x += cell * (0.9 + rnd() * 0.8)) {
        crack(
          g,
          x,
          x + cell * (0.6 + rnd() * 0.6),
          y0 + laneH * (0.25 + rnd() * 0.5),
          cell * 0.08,
          4,
        );
        g.stroke({
          color: theme.laneSpeck,
          width: Math.max(1, cell * 0.04),
          cap: 'round',
          alpha: 0.85,
        });
      }
      break;
    }
    case 'meadow': {
      break;
    }
  }
}
