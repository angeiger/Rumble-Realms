/** The picture a unit shows: exact hits, no lockstep, calm turning, standing still, breaking off. */
import {
  createBattle,
  spawnUnit,
  stepTick,
  type BattleEvent,
  type BattleState,
  type UnitState,
} from '@rumble-realms/engine';
import { beforeEach, describe, expect, it } from 'vitest';
import {
  ATTACK_SHARE,
  ATTACK_TICKS,
  Anim,
  STAGE_BATTLE,
  STAGE_DRAFT,
  STAGE_INTRO,
  advanceAnim,
  aimAt,
  animInput,
  attackPace,
  deathFrame,
  nextHitTime,
  progressTo,
  readDirection,
  resetAnim,
  usualInterval,
  type AnimInput,
} from './animation.ts';
import {
  CLIP_ATTACK,
  CLIP_IDLE,
  CLIP_SPECIAL,
  CLIP_WALK,
  VIEW_BACK,
  VIEW_FRONT,
  type UnitArt,
} from './artManifest.ts';

function art(over: Partial<UnitArt> = {}): UnitArt {
  return {
    raw: {} as UnitArt['raw'],
    counts: [6, 8, 8, 10, 8],
    loops: [true, true, false, false, false],
    hit: 4,
    stride: 0.5,
    headTop: 80,
    ...over,
  };
}
const ART = art();

let a: Anim;
let i: AnimInput;

beforeEach(() => {
  a = new Anim();
  resetAnim(a, 2, true, STAGE_BATTLE, 6);
  i = animInput();
  i.interval = 20;
});

/** One frame `ticks` later; the changes stay for the following frames. */
function step(ticks: number, change: Partial<AnimInput> = {}, unit = ART): void {
  Object.assign(i, change);
  i.ticks = ticks;
  i.time += ticks;
  i.now += ticks * 50;
  i.ms = ticks * 50;
  advanceAnim(a, unit, i);
}

/**
 * Runs a battle like the renderer does, `perTick` frames per tick, and calls `each` after every
 * frame with the events since the last one.
 */
function play(
  b: BattleState,
  u: UnitState,
  frames: number,
  perTick: number,
  each: (time: number, events: BattleEvent[]) => void,
): void {
  const input = animInput();
  let last = 0;
  for (let f = 1; f <= frames; f++) {
    const events: BattleEvent[] = [];
    while (b.tick < Math.floor(f / perTick)) stepTick(b, events);
    if (b.result !== null || u.hp <= 0) return;
    const time = b.tick + (f % perTick) / perTick;
    const target = b.units.find((o) => o.id === u.targetId);
    if (events.some((e) => 'unit' in e && e.unit === u.id && e.type !== 'damage')) a.hit = true;
    Object.assign(input, { time, ticks: time - last, now: time * 50, ms: (time - last) * 50 });
    input.moving = u.moveCost > 0;
    input.interval = a.hit ? u.nextAttackTick - b.tick + 1 : usualInterval(u);
    input.nextHit = b.started ? nextHitTime(u, target, b.tick) : -1;
    readDirection(u, target, 0, input);
    last = time;
    advanceAnim(a, ART, input);
    each(time, events);
  }
}

describe('attack', () => {
  for (const [card, perTick] of [
    ['knight', 3],
    ['archer', 3],
    ['skeleton', 3],
    ['berserker', 4],
    ['archer', 1],
  ] as const) {
    it(`${card}: the picture of the hit comes with the event (${perTick} frames per tick)`, () => {
      const b = createBattle([1, 2, 3, 4]);
      const u = spawnUnit(b, 0, card, 1, 5, card === 'archer' ? 7 : 11);
      spawnUnit(b, 1, 'golem', 9, 5, 12);
      let hits = 0;
      let windups = 0;
      play(b, u, 100 * perTick, perTick, (_, events) => {
        const hit = events.some(
          (e) => (e.type === 'attack' || e.type === 'shot') && e.unit === u.id,
        );
        if (hit) {
          hits++;
          expect([a.clip, a.frame]).toEqual([CLIP_ATTACK, ART.hit]);
          if (windups > 0) windups = 0;
          else expect(hits).toBe(1); // only the first one may come without a warning
        } else if (a.clip === CLIP_ATTACK && a.frame < ART.hit) {
          windups++;
        }
      });
      expect(hits).toBeGreaterThan(2);
    });
  }

  it('takes 700 ms, but at most 80 % of the interval', () => {
    expect(attackPace(100, 8) * 8).toBe(ATTACK_TICKS);
    expect(attackPace(12, 8) * 8).toBeCloseTo(ATTACK_SHARE * 12);
    expect(attackPace(0, 8) * 8).toBe(ATTACK_TICKS);
  });

  it('shows the whole clip in order and stands in between', () => {
    const seen: number[] = [];
    for (let t = 0; t < 40; t++) {
      if (t === 20) a.hit = true;
      step(0.5, { nextHit: t < 20 ? 10.5 : 30.5, interval: 20 });
      seen.push(a.clip === CLIP_ATTACK ? a.frame : -1);
    }
    const pictures = seen.filter((f, n) => f >= 0 && f !== seen[n - 1]);
    expect(pictures.slice(0, 8)).toEqual([0, 1, 2, 3, 4, 5, 6, 7]);
    expect(seen).toContain(-1);
  });

  it('goes back softly if the attack does not come', () => {
    while (a.frame < 3) step(0.5, { nextHit: 12 });
    const seen = [a.frame];
    while (a.clip === CLIP_ATTACK) {
      step(0.5, { nextHit: -1 });
      seen.push(a.frame);
      expect(seen.length).toBeLessThan(40);
    }
    seen.pop(); // the first picture of standing
    for (let n = 1; n < seen.length; n++) {
      const back = (seen[n - 1] as number) - (seen[n] as number);
      expect(back === 0 || back === 1).toBe(true);
    }
    expect(seen.at(-1)).toBe(0);
  });

  it('starts at the hit if there was no warning', () => {
    step(1);
    a.hit = true;
    step(0.3);
    expect([a.clip, a.frame]).toEqual([CLIP_ATTACK, ART.hit]);
  });

  it('is broken off by walking', () => {
    a.hit = true;
    step(0.3);
    step(0.3, { moving: true, way: 0.01 });
    expect(a.clip).toBe(CLIP_WALK);
    step(3, { moving: false, way: 0 });
    expect(a.clip).toBe(CLIP_IDLE);
  });

  it('copes with a figure that has no attack', () => {
    const tnt = art({ counts: [6, 8, 0, 8, 6] });
    a.hit = true;
    step(1, { nextHit: 3 }, tnt);
    expect(a.clip).toBe(CLIP_IDLE);
  });
});

describe('nextHitTime', () => {
  const pair = (card: 'knight' | 'beetle' | 'healer' | 'archer', dist: number) => {
    const b = createBattle([1, 2, 3, 4]);
    const u = spawnUnit(b, 0, card, 1, 5, 5);
    const o = spawnUnit(b, 1, 'golem', 1, 5, 5 + dist);
    u.targetId = o.id;
    u.mode = 'attack';
    return { u, o };
  };

  it('is one tick after the tick of the attack', () => {
    const { u, o } = pair('knight', 1);
    u.nextAttackTick = 30;
    expect(nextHitTime(u, o, 20)).toBe(31);
    expect(nextHitTime(u, o, 35)).toBe(36);
    u.stunUntil = 50;
    expect(nextHitTime(u, o, 35)).toBe(51);
  });

  it('knows no attack while walking, out of reach, without a target or on a dead one', () => {
    const { u, o } = pair('knight', 1);
    expect(nextHitTime(u, undefined, 0)).toBe(-1);
    expect(nextHitTime({ ...u, moveCost: 1000 }, o, 0)).toBe(-1);
    expect(nextHitTime({ ...u, mode: 'follow' }, o, 0)).toBe(-1);
    expect(nextHitTime(u, { ...o, hp: 0 }, 0)).toBe(-1);
    expect(nextHitTime(u, { ...o, y: 9 }, 0)).toBe(-1);
  });

  it('respects the least distance of artillery', () => {
    const near = pair('beetle', 1);
    expect(nextHitTime(near.u, near.o, 0)).toBe(-1);
    const far = pair('beetle', 9);
    expect(nextHitTime(far.u, far.o, 0)).toBeGreaterThan(0);
  });

  it('does not heal whoever is well', () => {
    const { u, o } = pair('healer', 2);
    u.mode = 'heal';
    expect(nextHitTime(u, o, 0)).toBe(-1);
    expect(nextHitTime(u, { ...o, hp: 1 }, 0)).toBe(1);
  });

  it('sees a target coming that is stepping into reach', () => {
    const { u, o } = pair('knight', 2);
    const coming = { ...o, ty: 6, moveCost: 1000, moveProgress: 900, speed: 25 };
    expect(nextHitTime(u, coming, 10)).toBe(15);
  });
});

describe('walking', () => {
  it('follows the way, not the time', () => {
    step(1, { moving: true, way: 0 });
    const first = a.frame;
    step(50);
    expect([a.clip, a.frame]).toEqual([CLIP_WALK, first]);
    step(1, { way: ART.stride / 8 });
    expect(a.frame).toBe((first + 1) % 8);
  });

  it('goes on over the border of a cell, where a unit stands for a tick', () => {
    step(1, { moving: true, way: 0.05 });
    const way = a.way;
    step(1, { moving: false, way: 0 });
    expect(a.clip).toBe(CLIP_WALK);
    expect(a.way).toBe(way);
    step(1, { moving: true, way: 0.05 });
    expect(a.way).toBeCloseTo(way + 0.05 / ART.stride);
  });

  it('is not in step with the neighbours', () => {
    const frames = new Set<number>();
    for (let id = 1; id <= 8; id++) {
      resetAnim(a, id, true, STAGE_BATTLE, 6);
      step(1, { moving: true, way: 0.05 });
      frames.add(a.frame);
    }
    expect(frames.size).toBeGreaterThanOrEqual(5);
  });
});

describe('direction', () => {
  it('looks to the player in the draft and turns to the enemy before the battle', () => {
    for (const own of [true, false]) {
      resetAnim(a, 5, own, STAGE_DRAFT, 6);
      step(1, { stage: STAGE_DRAFT });
      expect(a.view).toBe(VIEW_FRONT);
      for (let n = 0; n < 10; n++) step(1, { stage: STAGE_INTRO });
      expect(a.view).toBe(own ? VIEW_BACK : VIEW_FRONT);
    }
  });

  it('has turned at the first frame of the battle at the latest', () => {
    resetAnim(a, 5, true, STAGE_DRAFT, 6);
    step(1, { stage: STAGE_DRAFT });
    step(0.1, { stage: STAGE_BATTLE });
    expect(a.view).toBe(VIEW_BACK);
  });

  it('looks towards the middle from the edges', () => {
    resetAnim(a, 1, true, STAGE_DRAFT, 0);
    expect(a.side).toBe(1);
    resetAnim(a, 1, true, STAGE_DRAFT, 11);
    expect(a.side).toBe(-1);
  });

  it('keeps its side on a straight way up and down', () => {
    for (const side of [1, -1] as const) {
      a.side = side;
      for (let n = 0; n < 20; n++) step(1, { lookX: 0, lookY: -1 });
      expect([a.side, a.view]).toEqual([side, VIEW_BACK]);
    }
  });

  it('does not flicker on a zigzag towards the target, but follows a detour', () => {
    let turns = 0;
    let side = a.side;
    const place = { x: 5, y: 5, tx: 6, ty: 6, moveCost: 1414 };
    for (let n = 0; n < 200; n++) {
      place.tx = Math.floor(n / 20) % 2 === 0 ? 6 : 4;
      readDirection(place, { x: 5, y: 15 }, 0, i);
      step(1, { moving: true, way: 0.05 });
      if (a.side !== side) turns++;
      side = a.side;
    }
    expect(turns).toBe(0);
    for (const x of [4, 6]) {
      for (let n = 0; n < 20; n++) {
        readDirection({ ...place, tx: x, ty: 5 }, { x: 5, y: 15 }, 0, i);
        step(1);
      }
      expect(a.side).toBe(x === 6 ? 1 : -1);
    }
  });

  it('sees the field like the local player', () => {
    const from = { x: 5, y: 5, tx: 5, ty: 5, moveCost: 0 };
    readDirection(from, { x: 7, y: 9 }, 0, i);
    expect([i.aimX, i.aimY]).toEqual([2, -4]);
    readDirection(from, { x: 7, y: 9 }, 1, i);
    expect([i.aimX, i.aimY]).toEqual([-2, 4]);
  });

  it('turns at once for an attack', () => {
    aimAt(a, 1, 1);
    expect([a.side, a.view]).toEqual([1, VIEW_FRONT]);
    aimAt(a, -1, 0);
    expect([a.side, a.view]).toEqual([-1, VIEW_FRONT]);
  });
});

describe('standing still', () => {
  it('holds the picture while frozen, and an attack goes on afterwards', () => {
    a.hit = true;
    step(0.1);
    step(2);
    const { clip, frame } = a;
    expect(clip).toBe(CLIP_ATTACK);
    for (let n = 0; n < 10; n++) step(3, { held: true });
    expect([a.clip, a.frame]).toEqual([clip, frame]);
    step(2, { held: false });
    expect([a.clip, a.frame]).toEqual([CLIP_ATTACK, frame + 1]);
  });

  it('breathes in real time, flyers faster, and not at all with reduced motion', () => {
    const count = (change: Partial<AnimInput>): number => {
      let changes = 0;
      let last = a.frame;
      for (let n = 0; n < 200; n++) {
        step(0.2, change);
        if (a.frame !== last) changes++;
        last = a.frame;
      }
      return changes;
    };
    const ground = count({ air: false });
    expect(count({ air: true })).toBeGreaterThan(ground * 1.5);
    step(1, { calm: true });
    expect(count({ calm: true })).toBe(0);
    expect(a.frame).toBe(0);
  });
});

describe('special', () => {
  it('runs through once and interrupts what comes first', () => {
    step(1, { special: 0, specialFirst: true, moving: true });
    expect([a.clip, a.frame]).toEqual([CLIP_SPECIAL, 0]);
    step(1, { special: 1 });
    expect(a.frame).toBe(9);
  });

  it('waits for the end of an attack otherwise', () => {
    a.hit = true;
    step(0.1, { special: 0.2 });
    expect(a.clip).toBe(CLIP_ATTACK);
    step(20);
    expect(a.clip).toBe(CLIP_SPECIAL);
  });

  it('as a loop it is a way of walking', () => {
    const tnt = art({ counts: [6, 8, 0, 8, 6], loops: [true, true, false, true, false] });
    step(1, { special: 0.1, specialFirst: true, moving: true, way: 0 }, tnt);
    const { frame } = a;
    step(10, {}, tnt);
    expect([a.clip, a.frame]).toEqual([CLIP_SPECIAL, frame]);
    step(1, { way: tnt.stride / 8 }, tnt);
    expect(a.frame).toBe((frame + 1) % 8);
  });

  it('progressTo ends at the given time', () => {
    expect(progressTo(20, 10, 5)).toBe(-1);
    expect(progressTo(20, 10, 15)).toBe(0.5);
    expect(progressTo(20, 10, 25)).toBe(1);
  });
});

it('the last picture of dying stays', () => {
  expect([0, 0.5, 0.99, 1, 2].map((t) => deathFrame(t, 8))).toEqual([0, 4, 7, 7, 7]);
});
