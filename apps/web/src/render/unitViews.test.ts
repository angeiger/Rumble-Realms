/** Rendered figures in the views: picture, side, size, weapon tip, death, reduced motion. */
import { createBattle, spawnUnit, stepTick, type BattleEvent } from '@rumble-realms/engine';
import { beforeEach, describe, expect, it } from 'vitest';
import {
  CLIP_ATTACK,
  CLIP_DEATH,
  CLIP_NAMES,
  UNIT_MANIFEST,
  VIEW_BACK,
  VIEW_FRONT,
  rawFrames,
  unitArt,
  type ClipId,
  type RawUnit,
} from './artManifest.ts';
import type { AtlasTexture, SpriteFrame, UnitSheet } from './atlas.ts';
import { Effects } from './effects.ts';
import { FAKE_FONT, fakeAtlas } from './fakeAtlas.ts';
import { computeLayout } from './layout.ts';
import { Group } from './quads.ts';
import { UnitViews } from './unitViews.ts';

const FRAME = 1000 / 60;

function sheetOf(id: 'knight' | 'archer' | 'bat'): UnitSheet {
  const art = unitArt(UNIT_MANIFEST[id] as RawUnit);
  return {
    art,
    frames: CLIP_NAMES.map((_, clip) =>
      ([VIEW_FRONT, VIEW_BACK] as const).map((view) =>
        rawFrames(art.raw, clip as ClipId, view).map(
          ([, , w, h, left, top, headX, headY, tipX, tipY]): SpriteFrame => {
            const orig = { width: w, height: h };
            const texture = { orig, additive: { orig, additive: null } } as unknown as AtlasTexture;
            return { texture, anchorX: -left / w, anchorY: -top / h, headX, headY, tipX, tipY };
          },
        ),
      ),
    ),
  };
}

function build() {
  const sheets = new Map(['knight', 'archer', 'bat'].map((id) => [id, sheetOf(id as 'knight')]));
  const [floor, units, zones, fx, numbers] = Array.from({ length: 5 }, () => new Group()) as [
    Group,
    Group,
    Group,
    Group,
    Group,
  ];
  const atlas = Object.assign(fakeAtlas(), { unit: (id: string) => sheets.get(id) ?? null });
  const effects = new Effects({ zones, fx, numbers }, atlas, FAKE_FONT);
  const views = new UnitViews({ floor, units }, atlas, effects);
  const layout = computeLayout(412, 915);
  effects.setLayout(layout);
  views.setLayout(layout);
  return { views, layout, sheets };
}

let s: ReturnType<typeof build>;
let b: ReturnType<typeof createBattle>;
let now: number;

beforeEach(() => {
  s = build();
  b = createBattle([1, 2, 3, 4]);
  now = 0;
});

/** `n` rendered frames without a tick. */
function frames(n: number, alpha = 0, dt = FRAME): void {
  for (let i = 0; i < n; i++) s.views.update(b, 0, s.layout, alpha, dt, (now += dt));
}

/** One tick with three frames; the events go to the views as in the renderer. */
function tick(each?: (events: BattleEvent[]) => void): void {
  const events: BattleEvent[] = [];
  stepTick(b, events);
  for (const e of events)
    if (e.type === 'attack' || e.type === 'shot') s.views.attack(e.unit, e.target);
  for (let i = 0; i < 3; i++) {
    s.views.update(b, 0, s.layout, i / 3, FRAME, (now += FRAME));
    if (i === 0) each?.(events);
  }
}

describe('a rendered figure', () => {
  it('is only mirrored and scaled, never tilted', () => {
    const u = spawnUnit(b, 0, 'knight', 1, 1, 2);
    const w = spawnUnit(b, 0, 'knight', 1, 10, 2);
    spawnUnit(b, 1, 'knight', 1, 5, 20);
    s.views.drafting = true;
    frames(60);
    const left = s.views.get(u.id);
    const right = s.views.get(w.id);
    expect([left?.anim.view, right?.anim.view]).toEqual([VIEW_FRONT, VIEW_FRONT]);
    expect(left?.body.scale.x).toBeGreaterThan(0);
    expect(right?.body.scale.x).toBeLessThan(0);
    s.views.drafting = false;
    for (let i = 0; i < 40; i++) {
      tick();
      expect(left?.body.rotation).toBe(0);
      expect(left?.body.position.x).toBe(0);
      expect(Math.abs(left?.body.scale.x ?? 0)).toBeCloseTo(left?.body.scale.y ?? 1, 6);
    }
    expect(left?.anim.view).toBe(VIEW_BACK);
  });

  it('shows the hit exactly in the frame of the attack, and shoots from the tip', () => {
    const u = spawnUnit(b, 0, 'archer', 1, 5, 9);
    spawnUnit(b, 1, 'golem', 1, 6, 13);
    frames(60); // as in the game, where the units have been standing there since the draft
    let shots = 0;
    for (let i = 0; i < 80; i++) {
      tick((events) => {
        const v = s.views.get(u.id);
        if (v === undefined || !events.some((e) => e.type === 'shot' && e.unit === u.id)) return;
        shots++;
        const sheet = s.sheets.get('archer');
        const hit = sheet?.art.hit ?? -1;
        const tip = sheet?.frames[CLIP_ATTACK]?.[VIEW_BACK]?.[hit] as SpriteFrame;
        expect(v.frame?.texture).toBe(tip.texture);
        const at = { x: 0, y: 0 };
        expect(s.views.muzzle(u.id, at)).toBe(true);
        expect(at.x).toBeCloseTo(v.sx + tip.tipX * v.body.scale.x, 6);
        expect(at.y).toBeCloseTo(v.sy + tip.tipY * v.body.scale.y, 6);
      });
    }
    expect(shots).toBeGreaterThan(2);
  });

  it('dies in 600 ms of battle time: the clip, then it fades', () => {
    for (const speed of [1, 2]) {
      const u = spawnUnit(b, 0, 'knight', 1, 5, 2);
      b.started = true;
      frames(40);
      const view = s.views.get(u.id);
      b.units.length = 0;
      b.occ.fill(0);
      const start = b.tick;
      const seen = new Set<unknown>();
      let ms = 0;
      while (s.views.get(u.id) !== undefined) {
        ms += FRAME;
        const time = start + (ms * speed) / 50;
        b.tick = Math.floor(time);
        frames(1, time - b.tick);
        if (s.views.get(u.id) !== undefined) seen.add(view?.frame);
        expect(ms).toBeLessThan(700);
      }
      expect(seen).toEqual(new Set(s.sheets.get('knight')?.frames[CLIP_DEATH]?.[VIEW_FRONT]));
      expect(ms * speed).toBeGreaterThan(560);
      expect(ms * speed).toBeLessThanOrEqual(600 + 3 * FRAME);
    }
  });

  it('stands on a shadow, the crown on its head', () => {
    const u = spawnUnit(b, 0, 'knight', 1, 5, 2);
    u.champion = true;
    frames(60);
    const v = s.views.get(u.id);
    expect(v?.shadow.visible).toBe(true);
    expect(v?.crown.position.y).toBeLessThan(-0.5 * (v?.topPx ?? 0));
    s.views.shadows = false;
    frames(1);
    expect(v?.shadow.visible).toBe(false);
  });

  it('flashes when hit, but not with reduced motion', () => {
    const u = spawnUnit(b, 0, 'knight', 1, 5, 2);
    frames(60);
    s.views.damage(u.id, 10, now);
    frames(1);
    expect(s.views.get(u.id)?.flash.visible).toBe(true);
    s.views.calm = true;
    s.views.damage(u.id, 10, now);
    frames(1);
    expect(s.views.get(u.id)?.flash.visible).toBe(false);
  });
});

it('fetches a figure nobody expected, and shows the drawing until it is there', () => {
  const wanted: unknown[] = [];
  let sheet: UnitSheet | null = null;
  const plain = fakeAtlas();
  const atlas = Object.assign(plain, {
    unit: () => sheet,
    want: (keys: unknown[]) => wanted.push(...keys),
  });
  const layers = { floor: new Group(), units: new Group() };
  const views = new UnitViews(layers, atlas, {
    number: () => undefined,
    fuseSpark: () => undefined,
    step: () => undefined,
  });
  views.setLayout(s.layout);
  const u = spawnUnit(b, 1, 'bat', 1, 5, 2);
  views.update(b, 0, s.layout, 0, FRAME, 0);
  expect(wanted).toContainEqual({ figure: 'bat', team: 'enemy' });
  expect(views.get(u.id)?.fig.texture).toBe(atlas.standIn('enemy').texture);
  sheet = sheetOf('bat');
  atlas.generation++;
  views.update(b, 0, s.layout, 0, FRAME, FRAME);
  expect(views.get(u.id)?.sheet).toBe(sheet);
  expect(views.get(u.id)?.fig.texture).toBe(views.get(u.id)?.frame?.texture);
});
