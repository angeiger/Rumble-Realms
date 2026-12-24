/** Views and effects on a real battle, without Pixi: pools, limits and economy mode. */
import {
  GRID_COLS,
  createBattle,
  spawnUnit,
  stepTick,
  type BattleEvent,
} from '@rumble-realms/engine';
import { Graphics } from 'pixi.js';
import { beforeEach, describe, expect, it } from 'vitest';
import { UNIT_DRAWINGS } from './atlas.ts';
import { EDGE } from './effectArt.ts';
import { Effects } from './effects.ts';
import { FAKE_FONT, fakeAtlas } from './fakeAtlas.ts';
import { computeLayout } from './layout.ts';
import { QUALITY_LEVELS, type QualitySettings } from './quality.ts';
import { Group, QuadList, type Sprite } from './quads.ts';
import { UnitViews } from './unitViews.ts';

const FRAME = 1000 / 60;
const LOWEST = QUALITY_LEVELS.at(-1) as QualitySettings;

function build() {
  const root = new Group();
  const [zones, floor, units, fx, numbers] = Array.from({ length: 5 }, () => new Group()) as [
    Group,
    Group,
    Group,
    Group,
    Group,
  ];
  root.addChild(zones, floor, units, fx, numbers);
  const atlas = fakeAtlas();
  const effects = new Effects({ zones, fx, numbers }, atlas, FAKE_FONT);
  const views = new UnitViews({ floor, units }, atlas, effects);
  const layout = computeLayout(412, 915);
  effects.setLayout(layout);
  views.setLayout(layout);
  return {
    root,
    zones,
    floor,
    units,
    fx,
    numbers,
    atlas,
    effects,
    views,
    layout,
    list: new QuadList(),
  };
}

let s: ReturnType<typeof build>;
const battle = () => createBattle([1, 2, 3, 4]);
const shown = (g: Group): number => g.children.filter((c) => c.visible).length;

beforeEach(() => {
  s = build();
});

describe('UnitViews', () => {
  it('shows every unit, sorted from back to front with flyers on top', () => {
    const b = battle();
    spawnUnit(b, 0, 'bat', 1, 3, 20);
    spawnUnit(b, 0, 'knight', 1, 3, 2);
    spawnUnit(b, 1, 'knight', 1, 3, 20);
    for (let i = 0; i < 60; i++) s.views.update(b, 0, s.layout, 0, FRAME, i * FRAME);
    s.list.flatten(s.root);
    expect(s.views.count).toBe(3);
    // Field row 20 is at the top of the screen (behind), the bat flies above both.
    const order = s.units.children.map((c) => c.zIndex);
    expect(order).toEqual([...order].sort((a, c) => a - c));
    expect(s.units.children.at(-1)).toBe(s.views.get(1)?.root);
  });

  it('reuses the views of dead units', () => {
    const b = battle();
    const u = spawnUnit(b, 0, 'knight', 1, 3, 2);
    s.views.update(b, 0, s.layout, 0, FRAME, 0);
    const view = s.views.get(u.id);
    b.units.length = 0;
    b.occ.fill(0);
    for (let i = 0; i < 60; i++) s.views.update(b, 0, s.layout, 0, FRAME, i * FRAME);
    expect(s.views.count).toBe(0);
    expect(s.units.children).toHaveLength(0);
    expect(s.floor.children).toHaveLength(0);
    const next = spawnUnit(b, 1, 'archer', 1, 5, 5);
    s.views.update(b, 0, s.layout, 0, FRAME, 2000);
    expect(s.views.get(next.id)).toBe(view);
  });

  it('leaves out the ground shadows of flyers in economy mode', () => {
    const b = battle();
    const u = spawnUnit(b, 0, 'bat', 1, 3, 2);
    s.views.update(b, 0, s.layout, 0, FRAME, 0);
    expect(s.views.get(u.id)?.shadow.visible).toBe(true);
    s.views.shadows = false;
    s.views.update(b, 0, s.layout, 0, FRAME, FRAME);
    expect(s.views.get(u.id)?.shadow.visible).toBe(false);
  });

  it('creates no new sprites while a big battle goes on without new units', () => {
    const b = battle();
    for (let x = 0; x < GRID_COLS; x++) {
      for (let y = 0; y < 4; y++) {
        spawnUnit(b, 0, 'archer', 5, x, y);
        spawnUnit(b, 1, 'archer', 5, x, 23 - y);
      }
    }
    const events: BattleEvent[] = [];
    s.views.update(b, 0, s.layout, 0, FRAME, 0);
    s.list.flatten(s.root);
    const quads = s.list.quads;
    for (let i = 1; i < 300; i++) {
      if (i % 3 === 0) stepTick(b, events);
      s.views.update(b, 0, s.layout, (i % 3) / 3, FRAME, i * FRAME);
      s.effects.update(b, s.views, (i % 3) / 3, FRAME, i * FRAME);
      s.list.flatten(s.root);
    }
    expect(s.list.quads).toBe(quads);
    expect(s.views.count).toBeLessThanOrEqual(96);
  });
});

describe('champions', () => {
  const crown = () => s.atlas.crown().texture;
  const show = (b: ReturnType<typeof battle>, frames = 60) => {
    for (let i = 0; i < frames; i++) s.views.update(b, 0, s.layout, 0, FRAME, i * FRAME);
    s.list.flatten(s.root);
    return s.list.quads.map((q) => q.texture);
  };

  it('has the crown and a golden ring for both sides in the atlas', () => {
    for (const key of ['crown', 'championRing:own', 'championRing:enemy']) {
      const g = new Graphics();
      UNIT_DRAWINGS.get(key)?.(g);
      expect(g.getLocalBounds().width, key).toBeGreaterThan(20);
    }
  });

  it('draws the golden ring below and the crown above the figure', () => {
    const b = battle();
    const mine = spawnUnit(b, 0, 'knight', 1, 3, 2);
    const other = spawnUnit(b, 1, 'bat', 1, 3, 20);
    spawnUnit(b, 0, 'knight', 1, 8, 2);
    mine.champion = true;
    other.champion = true;
    const drawn = show(b);
    expect(drawn.filter((t) => t === crown())).toHaveLength(2);
    expect(drawn).toContain(s.atlas.ring('own', true).texture);
    expect(drawn).toContain(s.atlas.ring('own').texture);
    expect(drawn).toContain(s.atlas.ring('enemy', true).texture);
    // Each crown follows its own figure directly in depth: figure, crown, then the next unit.
    for (const [figure, team] of [
      ['knight', 'own'],
      ['bat', 'enemy'],
    ] as const) {
      const at = drawn.lastIndexOf(s.atlas.figure(figure, team).texture);
      expect(drawn.indexOf(crown(), at)).toBeGreaterThan(at);
    }
    expect(drawn.indexOf(s.atlas.ring('own', true).texture)).toBeLessThan(
      drawn.indexOf(s.atlas.figure('knight', 'own').texture),
    );
  });

  it('notices a unit that becomes a champion later', () => {
    const b = battle();
    const u = spawnUnit(b, 0, 'knight', 1, 3, 2);
    expect(show(b)).not.toContain(crown());
    u.champion = true;
    expect(show(b, 1)).toContain(crown());
  });

  it('hides the crown of a champion that lies on the ground', () => {
    const b = battle();
    const u = spawnUnit(b, 0, 'knight', 1, 3, 2);
    u.champion = true;
    show(b);
    const view = s.views.get(u.id);
    expect(view?.crown.visible).toBe(true);
    u.variant = 'zombie';
    u.stunUntil = u.invulnUntil = b.tick + 100;
    show(b);
    expect(view?.lie).toBeGreaterThan(0.5);
    expect(view?.crown.visible).toBe(false);
    expect(s.list.quads.map((q) => q.texture)).not.toContain(crown());
  });

  it('gives a reused view back its plain look', () => {
    const b = battle();
    const u = spawnUnit(b, 0, 'knight', 1, 3, 2);
    u.champion = true;
    show(b);
    const view = s.views.get(u.id);
    b.units.length = 0;
    b.occ.fill(0);
    show(b);
    const next = spawnUnit(b, 0, 'knight', 1, 5, 5);
    const drawn = show(b);
    expect(s.views.get(next.id)).toBe(view);
    expect(drawn).not.toContain(crown());
    expect(drawn).not.toContain(s.atlas.ring('own', true).texture);
  });
});

describe('Effects', () => {
  it('writes numbers with one sprite per character', () => {
    s.effects.number(100, 100, 175, 'hitEnemy');
    s.effects.number(300, 300, 42, 'heal');
    const [first, second] = s.numbers.children as [Group, Group];
    expect(first.children.map((c) => (c as Sprite).texture)).toEqual(
      [...'175'].map((c) => s.atlas.glyph(c)?.texture),
    );
    expect(second.children.map((c) => (c as Sprite).texture)).toEqual(
      [...'+42'].map((c) => s.atlas.glyph(c)?.texture),
    );
    expect(shown(s.numbers)).toBe(2);
  });

  it('hides the spare characters when a view shows a shorter number', () => {
    const b = battle();
    s.effects.number(100, 100, 1234, 'hitEnemy');
    for (let i = 0; i < 60; i++) s.effects.update(b, s.views, 0, FRAME, i * FRAME);
    expect(shown(s.numbers)).toBe(0);
    s.effects.number(100, 100, 7, 'hitEnemy');
    expect(shown(s.numbers.children[0] as Group)).toBe(1);
  });

  it('never exceeds the limits, however much happens at once', () => {
    const full = QUALITY_LEVELS[0] as QualitySettings;
    const total = s.fx.children.length;
    for (let i = 0; i < 200; i++) {
      s.effects.explosion(10 * i, 100, 40);
      s.effects.number(10 * i, 100, i + 1, 'hitOwn');
    }
    expect(shown(s.fx)).toBe(full.maxParticles);
    expect(shown(s.numbers)).toBe(full.maxNumbers);
    expect(s.fx.children).toHaveLength(total);
  });

  it('shows fewer particles in economy mode, but always the fire ball and the shock wave', () => {
    s.effects.explosion(100, 100, 40);
    const full = shown(s.fx);
    s.effects.clear();
    s.effects.setQuality(LOWEST);
    s.effects.explosion(100, 100, 40);
    const reduced = shown(s.fx);
    expect(reduced).toBeLessThan(full / 2);
    const pictures = (g: Group) =>
      g.children.filter((c) => c.visible).map((c) => (c as Sprite).texture);
    expect(pictures(s.fx)).toContain(s.atlas.fx.blast0);
    expect(pictures(s.zones)).toContain(s.atlas.fx.shock0);
    for (let i = 0; i < 100; i++) s.effects.number(10 * i, 100, 5, 'hitOwn');
    expect(shown(s.numbers)).toBe(LOWEST.maxNumbers);
  });

  it('does not shake the screen in economy mode', () => {
    const b = battle();
    s.effects.explosion(100, 100, 40);
    s.effects.update(b, s.views, 0, FRAME, 500);
    expect(Math.abs(s.effects.shakeX) + Math.abs(s.effects.shakeY)).toBeGreaterThan(0);
    s.effects.setQuality(LOWEST);
    s.effects.explosion(100, 100, 40);
    s.effects.update(b, s.views, 0, FRAME, 520);
    expect(Math.abs(s.effects.shakeX) + Math.abs(s.effects.shakeY)).toBe(0);
  });

  const seen = (g: Group) => g.children.filter((c) => c.visible) as Sprite[];
  const fly = (to: number) => s.effects.update({ ...battle(), tick: to }, s.views, 0, FRAME, 0);

  it('lets waves and marks end exactly at the radius of the engine', () => {
    s.effects.impact('nova', 200, 300, 80);
    // A tick per frame is the double pace: 400 ms, grown up and not yet over.
    for (let i = 0; i < 12; i++) fly(i + 1);
    const areas = seen(s.zones);
    expect(areas).toHaveLength(2);
    for (const a of areas) {
      expect((a.width * EDGE) / 2).toBeCloseTo(80, 6);
      expect((a.height * EDGE) / 2).toBeCloseTo(80, 6);
      expect([a.position.x, a.position.y]).toEqual([200, 300]);
    }
    s.effects.clear();
    s.effects.lob(1, 50, 50, 200, 300, 10, 40, 33);
    fly(20);
    const mark = seen(s.zones).find((a) => a.texture === s.atlas.fx.warn) as Sprite;
    expect((mark.width * EDGE) / 2).toBeCloseTo(33, 6);
    s.effects.clear();
    s.effects.zone(1, 'acid', 200, 300, 48, 1000);
    for (let i = 0; i < 40; i++) fly(i + 1);
    expect(((seen(s.zones)[0] as Sprite).width * EDGE) / 2).toBeCloseTo(48, 6);
  });

  it('lets a shot start at the weapon and arrive in the frame of the hit', () => {
    const b = battle();
    const target = spawnUnit(b, 1, 'knight', 1, 3, 12);
    s.views.update(b, 0, s.layout, 0, FRAME, 0);
    const v = s.views.get(target.id);
    // Shot in tick 10, hit in tick 16: shown at 11 and 17.
    s.effects.shot(1, 'archer', 40, 500, target.id, 10, 16, 0, 0);
    const arrow = () => seen(s.fx).find((c) => c.texture === s.atlas.fx.arrow);
    fly(11);
    expect([arrow()?.position.x, arrow()?.position.y]).toEqual([40, 500]);
    fly(16);
    expect(arrow()?.position.x).toBeGreaterThan(40);
    expect(seen(s.fx).map((c) => c.texture)).not.toContain(s.atlas.fx.star0);
    fly(17);
    expect(arrow()).toBeUndefined();
    const star = seen(s.fx).find((c) => c.texture === s.atlas.fx.star0) as Sprite;
    expect(star).toBeDefined();
    fly(17.1);
    expect(star.position.x).toBeCloseTo(v?.sx ?? 0, 6);
  });

  it('shows no hit when the target has died before', () => {
    s.effects.shot(1, 'musketeer', 40, 500, 77, 10, 12, 100, 100);
    s.effects.clear();
    s.effects.shot(2, 'archer', 40, 500, 77, 10, 12, 100, 100);
    fly(13);
    expect(seen(s.fx).map((c) => c.texture)).not.toContain(s.atlas.fx.star0);
  });

  it('is calmer with reduced motion: fewer particles and no white flash', () => {
    s.effects.explosion(100, 100, 40);
    const full = shown(s.fx);
    s.effects.clear();
    s.effects.calm = true;
    s.effects.explosion(100, 100, 40);
    expect(shown(s.fx)).toBeLessThan(full);
    s.effects.update(battle(), s.views, 0, 1, 0);
    expect(seen(s.fx).map((c) => c.texture)).not.toContain(s.atlas.fx.blast0);
  });

  it('runs twice as fast at double speed', () => {
    const framesUntilOver = (ticksPerFrame: number): number => {
      s.effects.clear();
      s.effects.dust(100, 100);
      let time = 0;
      s.effects.update(battle(), s.views, 0, 0, 0);
      for (let i = 1; i < 200; i++) {
        time += ticksPerFrame;
        s.effects.update(battle(), s.views, time, FRAME, 0);
        if (shown(s.zones) === 0) return i;
      }
      return Infinity;
    };
    const normal = framesUntilOver(FRAME / 50);
    expect(framesUntilOver((2 * FRAME) / 50)).toBeLessThanOrEqual(normal / 2 + 1);
  });
});
