/**
 * Which picture a unit shows (docs/GRAFIK.md 6). Pure rules without Pixi: the state of the battle
 * goes in, clip, view, side and picture come out. Runs per unit and frame, so it allocates
 * nothing: state and input are plain objects that the caller keeps.
 *
 * Time is battle time in ticks (tick plus the part of the next one), so everything except
 * standing runs twice as fast at double speed. An event of the tick that starts at time t is
 * shown from t + 1 on; that is when the picture of the hit has to be there.
 */
import {
  CARDS,
  MELEE_RANGE,
  distSq,
  rangeSq,
  type PlayerIndex,
  type UnitState,
} from '@rumble-realms/engine';
import {
  CLIP_ATTACK,
  CLIP_IDLE,
  CLIP_SPECIAL,
  CLIP_WALK,
  VIEW_BACK,
  VIEW_FRONT,
  type ClipId,
  type UnitArt,
  type ViewId,
} from './artManifest.ts';
import { clamp } from './motion.ts';

/** Natural length of an attack: 700 ms. */
export const ATTACK_TICKS = 14;
/** An attack takes at most this share of the time between two attacks. */
export const ATTACK_SHARE = 0.8;
/** One round of standing, in real time: walkers breathe, flyers beat their wings. */
export const IDLE_MS = 1600;
export const IDLE_AIR_MS = 560;
/** Between two steps a unit stands still for one tick; it goes on walking for this long. */
const WALK_HOLD = 1.5;
/** Ticks per picture of a looping special clip while the unit stands. */
const SPECIAL_LOOP_TICKS = 2;
/** Time constant of turning, in ticks. */
const TURN_TICKS = 4;
/** The direction must point this far to the other side (share of its length) to turn round. */
export const TURN_MIN = 0.3;
const AIM_MIN = 0.15;
/** Share of the direction of the present step in the direction a walking unit looks to. */
const STEP_WEIGHT = 0.5;
/** Before the battle the units turn to the enemy one after the other, within this time. */
const TURN_ROUND_MS = 350;

export const STAGE_DRAFT = 0;
export const STAGE_INTRO = 1;
export const STAGE_BATTLE = 2;
export type Stage = 0 | 1 | 2;

const NONE = 0;
const WINDUP = 1;
const STRIKE = 2;

/** Animation state of one unit. */
export class Anim {
  // What to show.
  clip: ClipId = CLIP_IDLE;
  view: ViewId = VIEW_FRONT;
  /** 1: looks to the right (as drawn), -1: mirrored. */
  side: 1 | -1 = 1;
  frame = 0;

  /** Share of a loop (0..1) by which this unit is ahead of the others. */
  offset = 0;
  /** View towards the enemy. */
  home: ViewId = VIEW_FRONT;
  turned = false;
  waited = 0;
  /** Smoothed direction on the screen. */
  dirX = 0;
  dirY = 0;
  /** Way walked, in rounds of the clip `walk`. */
  way = 0;
  lastMove = -Infinity;
  attack = NONE;
  /** Position in the clip `attack`, in pictures. */
  pos = 0;
  /** Ticks between the last attack and the next one; 0 = not known yet. */
  interval = 0;
  /** The attack happened in this frame. */
  hit = false;
}

/** What the caller knows about the unit in this frame. */
export interface AnimInput {
  stage: Stage;
  /** Battle time and the battle time since the last frame, in ticks. */
  time: number;
  ticks: number;
  /** Real time and the real time since the last frame, in ms. */
  now: number;
  ms: number;
  air: boolean;
  moving: boolean;
  /** Way since the last frame in fields, for a figure of normal size. */
  way: number;
  /** Direction to look to, on the screen (right, down); 0, 0 = no wish. */
  lookX: number;
  lookY: number;
  /** Direction to the target of the attack. */
  aimX: number;
  aimY: number;
  /** Time at which the next attack will be seen; -1 = none expected. */
  nextHit: number;
  /** Ticks until the attack after an attack in this frame, else the usual interval of the card. */
  interval: number;
  /** Frozen or stunned: the picture stands still. */
  held: boolean;
  /** Reduced motion. */
  calm: boolean;
  /** Progress 0..1 of the special clip; -1 = not wanted. */
  special: number;
  /** The special clip also interrupts attacks and walking. */
  specialFirst: boolean;
}

export function animInput(): AnimInput {
  return {
    stage: STAGE_BATTLE,
    time: 0,
    ticks: 0,
    now: 0,
    ms: 0,
    air: false,
    moving: false,
    way: 0,
    lookX: 0,
    lookY: 0,
    aimX: 0,
    aimY: 0,
    nextHit: -1,
    interval: 0,
    held: false,
    calm: false,
    special: -1,
    specialFirst: false,
  };
}

/**
 * State of a unit that has just appeared. `col` is its column on the screen (0..11): units at the
 * edge look towards the middle, the others to alternating sides.
 */
export function resetAnim(a: Anim, id: number, own: boolean, stage: Stage, col: number): void {
  a.clip = CLIP_IDLE;
  a.frame = 0;
  a.offset = (id * 0.618033988749895) % 1;
  a.home = own ? VIEW_BACK : VIEW_FRONT;
  a.view = stage === STAGE_DRAFT ? VIEW_FRONT : a.home;
  a.turned = stage !== STAGE_DRAFT;
  a.waited = 0;
  a.side = col < 4 ? 1 : col > 7 ? -1 : id % 2 === 0 ? 1 : -1;
  a.dirX = 0;
  a.dirY = 0;
  a.way = 0;
  a.lastMove = -Infinity;
  a.attack = NONE;
  a.pos = 0;
  a.interval = 0;
  a.hit = false;
}

// ---- what is going to happen -----------------------------------------------------------

/** The fields that decide when a unit attacks. */
export type Fighter = Pick<
  UnitState,
  | 'card'
  | 'x'
  | 'y'
  | 'tx'
  | 'ty'
  | 'moveCost'
  | 'moveProgress'
  | 'hp'
  | 'maxHp'
  | 'mode'
  | 'targetId'
  | 'nextAttackTick'
  | 'stunUntil'
  | 'jumpTick'
  | 'range'
  | 'speed'
>;

/** Greatest squared distance at which `u` can attack its target (`reachSq` in the engine). */
function reach(u: Fighter): number {
  const attack = CARDS[u.card].attack;
  switch (attack.kind) {
    case 'ranged':
      return rangeSq(u.range);
    case 'artillery':
      return Infinity;
    case 'heal':
      return rangeSq(u.mode === 'heal' ? attack.range : MELEE_RANGE);
    case 'melee':
    case 'explode':
      return rangeSq(MELEE_RANGE);
  }
}

/**
 * Time at which the next attack of `u` on `target` will be seen, or -1 if none is in sight. Follows
 * `act` of the engine; `tick` is the tick that is simulated next. A target that is about to step
 * into reach counts as well.
 */
export function nextHitTime(u: Fighter, target: Fighter | undefined, tick: number): number {
  if (target === undefined || target.hp <= 0 || u.moveCost > 0 || u.jumpTick >= 0) return -1;
  if (u.targetId === 0 || u.mode === 'follow') return -1;
  if (u.mode === 'heal' && target.hp >= target.maxHp) return -1;
  const attack = CARDS[u.card].attack;
  if (attack.kind === 'explode') return -1;
  const max = reach(u);
  const min = attack.kind === 'artillery' ? attack.minRange * attack.minRange : 0;
  let at = Math.max(u.nextAttackTick, u.stunUntil, tick);
  let d = distSq(u.x, u.y, target.x, target.y);
  if (d > max && target.moveCost > 0) {
    d = distSq(u.x, u.y, target.tx, target.ty);
    const steps = Math.ceil((target.moveCost - target.moveProgress) / Math.max(1, target.speed));
    at = Math.max(at, tick + steps);
  }
  return d > max || d < min ? -1 : at + 1;
}

/** Usual ticks between two attacks of `u`, before the first one has been seen. */
export function usualInterval(u: Pick<UnitState, 'card'>): number {
  const attack = CARDS[u.card].attack;
  return attack.kind === 'explode' ? 0 : attack.intervalTicks;
}

/** Ticks per picture of an attack that is repeated every `interval` ticks. */
export function attackPace(interval: number, pictures: number): number {
  const length = interval > 0 ? Math.min(ATTACK_TICKS, ATTACK_SHARE * interval) : ATTACK_TICKS;
  return length / pictures;
}

/**
 * Progress 0..1 of a movement of `length` ticks that ends at time `end`; -1 before it starts, 1
 * afterwards.
 */
export function progressTo(end: number, length: number, time: number): number {
  const p = 1 - (end - time) / length;
  return p < 0 ? -1 : Math.min(1, p);
}

// ---- where to look ---------------------------------------------------------------------

/** Turns at once towards (`dx`, `dy`) on the screen; a straight line keeps the present side. */
export function aimAt(a: Anim, dx: number, dy: number, min = AIM_MIN): void {
  const len = Math.hypot(dx, dy);
  if (len < 1e-6) return;
  if (dx > min * len) a.side = 1;
  else if (dx < -min * len) a.side = -1;
  if (dy > min * len) a.view = VIEW_FRONT;
  else if (dy < -min * len) a.view = VIEW_BACK;
  a.dirX = dx / len;
  a.dirY = dy / len;
}

/** Turns gently: small and short changes of direction do not make the figure flicker. */
function turnTo(a: Anim, dx: number, dy: number, ticks: number): void {
  const len = Math.hypot(dx, dy);
  if (len < 1e-6) return;
  const k = a.dirX === 0 && a.dirY === 0 ? 1 : 1 - Math.exp(-ticks / TURN_TICKS);
  const x = a.dirX + (dx / len - a.dirX) * k;
  const y = a.dirY + (dy / len - a.dirY) * k;
  aimAt(a, x, y, TURN_MIN);
  a.dirX = x;
  a.dirY = y;
}

/**
 * Direction on the screen a unit looks to: towards its target, and a bit along its present step.
 * A zigzag towards the target thus does not turn it round, a real detour does. Writes `lookX`,
 * `lookY`, `aimX` and `aimY`.
 */
export function readDirection(
  u: Pick<UnitState, 'x' | 'y' | 'tx' | 'ty' | 'moveCost'>,
  target: Pick<UnitState, 'x' | 'y'> | undefined,
  me: PlayerIndex,
  out: AnimInput,
): void {
  // Player 0 sees row 0 at the bottom, player 1 sees the field turned round (`viewRow`).
  const sign = me === 0 ? 1 : -1;
  let x = 0;
  let y = 0;
  if (target !== undefined) {
    x = sign * (target.x - u.x);
    y = -sign * (target.y - u.y);
  }
  out.aimX = x;
  out.aimY = y;
  const len = Math.hypot(x, y);
  if (len > 0) {
    x /= len;
    y /= len;
  }
  if (u.moveCost > 0) {
    const sx = sign * (u.tx - u.x);
    const sy = -sign * (u.ty - u.y);
    const step = Math.hypot(sx, sy);
    const w = target === undefined ? 1 : STEP_WEIGHT;
    if (step > 0) {
      x += (sx / step) * w;
      y += (sy / step) * w;
    }
  }
  out.lookX = x;
  out.lookY = y;
}

// ---- the picture -----------------------------------------------------------------------

function show(a: Anim, clip: ClipId, frame: number): void {
  a.clip = clip;
  a.frame = frame;
}

function loop(share: number, count: number): number {
  const s = share - Math.floor(share);
  return Math.min(count - 1, Math.floor(s * count));
}

/** The attack clip: wind up so that the hit comes in time, go back if it does not come. */
function advanceAttack(a: Anim, art: UnitArt, i: AnimInput): void {
  const count = art.counts[CLIP_ATTACK] as number;
  if (count === 0) return;
  if (a.hit) {
    a.hit = false;
    a.attack = STRIKE;
    a.pos = art.hit;
    a.interval = i.interval;
    return;
  }
  if (i.held) return;
  if (i.moving) {
    a.attack = NONE;
    return;
  }
  const pace = attackPace(a.interval > 0 ? a.interval : i.interval, count);
  if (a.attack === STRIKE) {
    a.pos += i.ticks / pace;
    if (a.pos < count) return;
    a.attack = NONE;
  }
  const wanted = i.nextHit < 0 ? -1 : art.hit - (i.nextHit - i.time) / pace;
  let pos = wanted;
  if (a.attack === WINDUP) pos = Math.max(wanted, a.pos - i.ticks / pace);
  if (pos < 0) {
    a.attack = NONE;
    return;
  }
  if (a.attack === NONE) aimAt(a, i.aimX, i.aimY);
  a.attack = WINDUP;
  a.pos = Math.min(pos, art.hit - 1e-3);
}

/** Brings `a` to this frame. */
export function advanceAnim(a: Anim, art: UnitArt, i: AnimInput): void {
  const { counts } = art;
  const walks = counts[CLIP_WALK] as number;
  if (i.stage === STAGE_DRAFT) {
    a.view = VIEW_FRONT;
  } else if (!a.turned) {
    a.waited += i.ms;
    if (i.stage === STAGE_BATTLE || i.calm || a.waited >= a.offset * TURN_ROUND_MS) {
      a.turned = true;
      a.view = a.home;
    }
  }
  if (i.stage === STAGE_BATTLE) {
    advanceAttack(a, art, i);
    if (a.attack !== NONE && a.pos >= art.hit) {
      // Held or not, the hit itself is always shown.
      show(a, CLIP_ATTACK, Math.floor(a.pos));
      if (i.held || !i.specialFirst) return;
    }
    if (i.held) return;
    a.way += i.way / art.stride;
    if (i.moving) a.lastMove = i.time;
    if (a.attack === NONE) turnTo(a, i.lookX, i.lookY, i.ticks);
    const specials = counts[CLIP_SPECIAL] as number;
    if (specials > 0 && i.special >= 0) {
      if (i.specialFirst || (a.attack === NONE && !i.moving)) {
        let frame = Math.min(specials - 1, Math.floor(i.special * specials));
        // A looping special clip is a way of walking (TNT with a burning fuse) or of waiting.
        if (art.loops[CLIP_SPECIAL] === true) {
          const share = i.moving ? a.way : i.time / (SPECIAL_LOOP_TICKS * specials);
          frame = loop(share + a.offset, specials);
        }
        show(a, CLIP_SPECIAL, frame);
        return;
      }
    }
    if (a.attack !== NONE) {
      show(a, CLIP_ATTACK, Math.floor(a.pos));
      return;
    }
    if (walks > 0 && (i.moving || i.time - a.lastMove <= WALK_HOLD)) {
      show(a, CLIP_WALK, loop(a.way + a.offset, walks));
      return;
    }
  }
  const round = i.air ? IDLE_AIR_MS : IDLE_MS;
  show(a, CLIP_IDLE, i.calm ? 0 : loop(i.now / round + a.offset, counts[CLIP_IDLE] as number));
}

/** Picture of the clip `death` at `t` (0..1). */
export function deathFrame(t: number, pictures: number): number {
  return Math.min(pictures - 1, Math.floor(clamp(t, 0, 1) * pictures));
}
