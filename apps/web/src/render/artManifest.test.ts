/** The two manifests of the rendered pictures against the files, and the limits of GRAFIK.md 9. */
/// <reference types="node" />
import { readdirSync, statSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { ARENA_THEMES } from './arenaThemes.ts';
import {
  ARENA_MANIFEST,
  CLIP_NAMES,
  UNIT_MANIFEST,
  allArtUrls,
  artOf,
  frameBox,
  unitArt,
  type RawFrame,
  type RawUnit,
} from './artManifest.ts';
import { FIGURE_IDS } from './figures.ts';

const PUBLIC = fileURLToPath(new URL('../../public/', import.meta.url));
const size = (path: string): number => statSync(PUBLIC + path).size;
const units = Object.entries(UNIT_MANIFEST) as [string, RawUnit][];
const KB = 1024;

describe('figures', () => {
  it('are known to the game', () => {
    for (const [id] of units) expect(FIGURE_IDS).toContain(id);
  });

  it.each(units)('%s: files exist and are small enough', (id, unit) => {
    for (const key of ['own', 'enemy', 'ownCard', 'enemyCard'] as const) {
      expect(unit.files[key]).toMatch(/\.[0-9a-f]{8}\.webp$/);
      expect(size(`assets/units/${id}/${unit.files[key]}`)).toBeLessThanOrEqual(200 * KB);
    }
  });

  it.each(units)('%s: the pictures lie on the sheet', (_, unit) => {
    const [width, height] = unit.size;
    for (const name of Object.keys(unit.clips)) expect(CLIP_NAMES).toContain(name);
    for (const clip of Object.values(unit.clips)) {
      for (const frames of [clip.front, clip.back ?? []]) {
        for (const f of frames as RawFrame[]) {
          expect(f).toHaveLength(10);
          expect(f.every(Number.isInteger)).toBe(true);
          const [x, y, w, h] = f;
          expect(Math.min(x, y)).toBeGreaterThanOrEqual(0);
          expect(Math.min(w, h)).toBeGreaterThan(0);
          expect(x + w).toBeLessThanOrEqual(width);
          expect(y + h).toBeLessThanOrEqual(height);
        }
      }
    }
  });

  it.each(units)('%s: has the clips the game needs', (_, unit) => {
    const { idle, walk, attack, death } = unit.clips;
    expect(idle?.loop).toBe(true);
    expect(walk?.loop).toBe(true);
    expect(death?.front.length).toBeGreaterThan(0);
    // Both views have the same number of pictures: a unit may turn in the middle of a clip.
    for (const clip of Object.values(unit.clips)) {
      if (clip.back !== undefined) expect(clip.back).toHaveLength(clip.front.length);
    }
    if (attack !== undefined) {
      expect(unit.hit).toBeGreaterThan(0);
      expect(unit.hit).toBeLessThan(attack.front.length);
    }
    expect(unit.stride).toBeGreaterThan(0.1);
  });

  it('sheets with fewer pixels show the figure in the same size', () => {
    const raw = (px: number | undefined, k: number): RawUnit => ({
      files: { own: '', enemy: '', ownCard: '', enemyCard: '' },
      size: [200 * k, 200 * k],
      ...(px === undefined ? {} : { px }),
      hit: 1,
      stride: 1,
      clips: { idle: { front: [[2, 2, 60 * k, 100 * k, -30 * k, -95 * k, 0, -80 * k, 5 * k, 0]] } },
    });
    const full = raw(undefined, 1);
    const small = raw(75, 0.75);
    const box = (u: RawUnit) => frameBox(u, u.clips.idle?.front[0] as RawFrame);
    const [a, b] = [box(full), box(small)];
    for (const key of Object.keys(a) as (keyof typeof a)[]) expect(b[key]).toBeCloseTo(a[key], 6);
    expect(unitArt(small).headTop).toBeCloseTo(unitArt(full).headTop, 6);
  });

  it.each(units)('%s: has enough pixels for a phone', (_, unit) => {
    expect(unit.px ?? 100).toBeGreaterThanOrEqual(75);
    expect(unit.px ?? 100).toBeLessThanOrEqual(100);
  });

  it('the bars sit above the head', () => {
    for (const [id] of units) expect(artOf(id as 'knight')?.headTop).toBeGreaterThan(20);
  });
});

describe('arenas', () => {
  it.each(Object.entries(ARENA_MANIFEST))('%s: files and grid', (kind, plate) => {
    expect(ARENA_THEMES.map((t) => t.kind)).toContain(kind);
    expect(size(`assets/arenas/${plate.title}`)).toBeLessThan(size(`assets/arenas/${plate.file}`));
    expect([plate.cols, plate.rows]).toEqual([20, 34]);
    expect(plate.canvas).toMatch(/^#[0-9a-f]{6}$/);
  });
});

describe('all files', () => {
  const present = readdirSync(`${PUBLIC}assets`, { recursive: true, withFileTypes: true })
    .filter((f) => f.isFile() && f.name !== '.gitkeep')
    .map((f) => `${f.parentPath}/${f.name}`.slice(PUBLIC.length - 1))
    // The music has a list and a test of its own (musicFiles.test.ts).
    .filter((path) => !path.startsWith('/assets/music/'));

  it('are listed, and nothing else lies there', () => {
    expect(present.sort()).toEqual(allArtUrls().sort());
  });

  it('stay below 8 MB', () => {
    const total = allArtUrls().reduce((sum, url) => sum + size(url.slice(1)), 0);
    expect(total).toBeLessThanOrEqual(8 * KB * KB);
  });
});
