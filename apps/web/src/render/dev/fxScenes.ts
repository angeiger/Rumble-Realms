/**
 * One small staged scene per battle effect for the harness /?harness=fx&sheet=... : a few figures
 * around the place where the effect happens, and the events that start it. Nothing is simulated;
 * a scene only places units and emits the events the engine would emit.
 */
import {
  CARDS,
  createBattle,
  spawnUnit,
  type BattleEvent,
  type BattleState,
  type CardId,
  type UnitState,
} from '@rumble-realms/engine';

export interface FxScene {
  name: string;
  /** Centre of the cut-out in field cells, and its size in cells. */
  x: number;
  y: number;
  size: number;
  /** Times of the pictures in ms of battle time after the event. */
  times: readonly number[];
  /** Places the units; returns the function that emits the events of a tick after the start. */
  stage: (b: BattleState) => (tick: number, events: BattleEvent[]) => void;
  /** Starts the smoke of the beginning of a round instead of an event. */
  intro?: boolean;
}

const FAST = [0, 34, 84, 150, 234, 350, 500];
const MID = [17, 84, 167, 300, 500, 750, 1050];
const X = 6;
const Y = 9;

function put(b: BattleState, owner: 0 | 1, card: CardId, x: number, y: number): UnitState {
  const u = spawnUnit(b, owner, card, 1, x, y, undefined, CARDS[card].layer);
  return u;
}

/** A group of enemies around (x, y), to judge how well figures stay visible. */
function crowd(b: BattleState, x = X, y = Y + 1): void {
  put(b, 1, 'knight', x, y);
  put(b, 1, 'skeleton', x - 1, y - 1);
  put(b, 1, 'archer', x + 1, y + 1);
  put(b, 0, 'knight', x + 1, y - 1);
}

/** The event `make` once, in the first tick. */
function once(make: () => BattleEvent | BattleEvent[]): (tick: number, e: BattleEvent[]) => void {
  return (tick, events) => {
    if (tick !== 0) return;
    const made = make();
    if (Array.isArray(made)) events.push(...made);
    else events.push(made);
  };
}

/** A shot of `card` at a target `far` cells away, with everything that happens on arrival. */
function shot(card: CardId, far: number, arrive: (u: UnitState, t: UnitState) => BattleEvent[]) {
  return (b: BattleState) => {
    const u = put(b, 0, card, X - 1, Y - 1);
    const t = put(b, 1, 'knight', X + 1, Y - 1 + far);
    const attack = CARDS[card].attack;
    const speed = attack.kind === 'ranged' ? attack.projectileSpeed : 600;
    const flight = Math.max(1, Math.round((Math.hypot(2, far) * 1000) / speed));
    return (tick: number, events: BattleEvent[]) => {
      if (tick === 0) {
        b.projectiles.push({
          id: 1,
          owner: 0,
          sourceId: u.id,
          targetId: t.id,
          card,
          up: 0,
          level: 1,
          fromX: u.x,
          fromY: u.y,
          x: t.x,
          y: t.y,
          damage: 10,
          launchTick: b.tick,
          impactTick: b.tick + flight,
        });
        events.push({
          type: 'shot',
          id: 1,
          unit: u.id,
          target: t.id,
          impactTick: b.tick + flight,
        });
      } else if (tick === flight) {
        b.projectiles.length = 0;
        events.push(...arrive(u, t), { type: 'damage', unit: t.id, amount: 24 });
      }
    };
  };
}

function melee(card: CardId, dx: number, dy: number, set?: (u: UnitState) => void) {
  return (b: BattleState) => {
    const u = put(b, 0, card, X, Y);
    set?.(u);
    const t = put(b, 1, 'archer', X + dx, Y + dy);
    return once(() => [
      { type: 'attack', unit: u.id, target: t.id },
      { type: 'damage', unit: t.id, amount: CARDS[card].attack.kind === 'melee' ? 60 : 10 },
    ]);
  };
}

function summon(card: CardId, set: (u: UnitState) => void) {
  return (b: BattleState) => {
    put(b, 0, 'knight', X - 2, Y);
    put(b, 1, 'archer', X + 2, Y + 1);
    return (tick: number, events: BattleEvent[]) => {
      if (tick !== 0) return;
      const u = put(b, 0, card, X, Y);
      set(u);
      events.push({ type: 'summon', unit: u.id, summoner: 0, card, x: X, y: Y });
    };
  };
}

function impact(kind: 'shell' | 'splash' | 'quake' | 'nova' | 'meteor', radius: number) {
  return (b: BattleState) => {
    crowd(b, X, Y);
    return once(() => ({ type: 'impact', kind, unit: 0, x: X, y: Y, radius }));
  };
}

function zone(kind: 'acid' | 'spores', radius: number) {
  return (b: BattleState) => {
    crowd(b, X, Y);
    return once(() => ({ type: 'zone', kind, id: 7, x: X, y: Y, radius, endTick: b.tick + 40 }));
  };
}

const none = () => [];
const small = { x: X, y: Y, size: 5 };
const flight = { x: X, y: Y + 1, size: 6 };

export const FX_SCENES: readonly FxScene[] = [
  {
    name: 'arrow',
    ...flight,
    times: [17, 100, 200, 300, 350, 420, 550],
    stage: shot('archer', 3, none),
  },
  {
    name: 'musket',
    ...flight,
    times: [17, 60, 100, 150, 220, 350, 550],
    stage: shot('musketeer', 3, none),
  },
  {
    name: 'fireball',
    ...flight,
    times: [17, 150, 270, 420, 470, 550, 700],
    stage: shot('pyromancer', 3, (u, t) => [
      { type: 'impact', kind: 'splash', unit: u.id, x: t.x, y: t.y, radius: 1000 },
    ]),
  },
  {
    name: 'skull',
    ...flight,
    times: [17, 150, 270, 370, 420, 500, 650],
    stage: shot('necromancer', 3, none),
  },
  {
    name: 'ice',
    ...flight,
    times: [17, 150, 270, 370, 420, 500, 650],
    stage: shot('frost_shaman', 3, none),
  },
  {
    name: 'lob',
    x: X,
    y: Y + 1,
    size: 7,
    times: [17, 250, 600, 1000, 1400, 1550, 1800],
    stage: (b) => {
      const u = put(b, 0, 'beetle', X - 2, Y - 1);
      put(b, 1, 'knight', X + 1, Y + 2);
      put(b, 1, 'skeleton', X + 2, Y + 2);
      return (tick, events) => {
        if (tick === 0)
          events.push({
            type: 'lob',
            id: 1,
            unit: u.id,
            x: X + 1,
            y: Y + 2,
            impactTick: b.tick + 30,
          });
        if (tick === 30)
          events.push({
            type: 'impact',
            kind: 'shell',
            unit: u.id,
            x: X + 1,
            y: Y + 2,
            radius: 1000,
          });
      };
    },
  },
  {
    name: 'heal',
    ...small,
    times: MID,
    stage: (b) => {
      const u = put(b, 0, 'healer', X - 1, Y - 1);
      const t = put(b, 0, 'knight', X + 1, Y + 1);
      return once(() => ({ type: 'heal', unit: u.id, target: t.id, amount: 50 }));
    },
  },
  {
    name: 'explosion',
    ...small,
    times: FAST,
    stage: (b) => {
      crowd(b, X, Y);
      return once(() => ({ type: 'explosion', unit: 0, x: X, y: Y, radius: 1500 }));
    },
  },
  {
    name: 'meteor',
    x: X,
    y: Y + 1,
    size: 7,
    times: [17, 100, 200, 260, 350, 500, 800],
    stage: impact('meteor', 1500),
  },
  { name: 'shell', ...small, times: FAST, stage: impact('shell', 1000) },
  { name: 'splash', ...small, times: FAST, stage: impact('splash', 1000) },
  { name: 'quake', ...small, times: MID, stage: impact('quake', 1500) },
  { name: 'nova', ...small, times: MID, stage: impact('nova', 2000) },
  {
    name: 'acid',
    ...small,
    times: [50, 150, 400, 800, 1300, 1800, 1950],
    stage: zone('acid', 1500),
  },
  {
    name: 'spores',
    ...small,
    times: [50, 150, 400, 800, 1300, 1800, 1950],
    stage: zone('spores', 1000),
  },
  {
    name: 'breath',
    x: X,
    y: Y + 1,
    size: 7,
    times: FAST,
    stage: (b) => {
      const u = put(b, 0, 'whelp', X, Y - 1);
      put(b, 1, 'knight', X, Y + 1);
      put(b, 1, 'archer', X - 1, Y + 2);
      return once(() => ({
        type: 'breath',
        unit: u.id,
        x: X,
        y: Y - 1,
        target: 0,
        tx: X,
        ty: Y + 1,
        range: 4,
      }));
    },
  },
  {
    name: 'summon-bones',
    ...small,
    times: MID,
    stage: summon('skeleton', (u) => (u.summonerId = 99)),
  },
  {
    name: 'summon-light',
    ...small,
    times: MID,
    stage: summon('knight', (u) => (u.variant = 'revived')),
  },
  {
    name: 'summon-ghost',
    ...small,
    times: MID,
    stage: summon('necromancer', (u) => (u.ghost = true)),
  },
  {
    name: 'summon-zombie',
    ...small,
    times: MID,
    stage: summon('skeleton', (u) => (u.variant = 'zombie')),
  },
  {
    name: 'summon-dust',
    ...small,
    times: MID,
    stage: summon('tnt', (u) => (u.variant = 'daughter')),
  },
  {
    name: 'jump',
    ...small,
    times: FAST,
    stage: (b) => {
      const u = put(b, 0, 'assassin', X + 1, Y + 1);
      put(b, 1, 'archer', X + 1, Y + 2);
      return once(() => ({
        type: 'jump',
        unit: u.id,
        fromX: X - 1,
        fromY: Y - 1,
        x: X + 1,
        y: Y + 1,
      }));
    },
  },
  {
    name: 'death',
    ...small,
    times: MID,
    stage: (b) => {
      const t = put(b, 1, 'knight', X, Y);
      put(b, 0, 'berserker', X, Y - 1);
      return (tick, events) => {
        if (tick !== 0) return;
        b.units.splice(b.units.indexOf(t), 1);
        events.push({ type: 'death', unit: t.id });
      };
    },
  },
  { name: 'slash-knight', ...small, size: 4, times: FAST, stage: melee('knight', 1, 1) },
  { name: 'slash-berserker', ...small, size: 4, times: FAST, stage: melee('berserker', 0, 1) },
  { name: 'slash-golem', ...small, size: 4, times: FAST, stage: melee('golem', -1, 0) },
  { name: 'slash-skeleton', ...small, size: 4, times: FAST, stage: melee('skeleton', 1, 0) },
  {
    name: 'slash-zombie',
    ...small,
    size: 4,
    times: FAST,
    stage: melee('skeleton', -1, 1, (u) => (u.variant = 'zombie')),
  },
  { name: 'slash-assassin', ...small, size: 4, times: FAST, stage: melee('assassin', 0, -1) },
  { name: 'hit-bat', ...small, size: 4, times: FAST, stage: melee('bat', 1, 1) },
  { name: 'hit-shroomling', ...small, size: 4, times: FAST, stage: melee('shroomling', 0, 1) },
  {
    name: 'walk-golem',
    ...small,
    size: 5,
    times: [100, 400, 700, 1000, 1300, 1600, 1900],
    stage: (b) => {
      const walkers = [put(b, 0, 'golem', X - 1, Y - 1), put(b, 1, 'knight', X + 1, Y + 2)];
      return () => {
        // Walks as the engine would: progress per tick, then on to the next cell.
        for (const u of walkers) {
          const dir = u.owner === 0 ? 1 : -1;
          if (u.moveCost === 0) {
            u.tx = u.x;
            u.ty = u.y + dir;
            u.moveCost = 1000;
            u.moveProgress = 0;
          }
          u.moveProgress += CARDS[u.card].moveSpeed;
          if (u.moveProgress >= u.moveCost) {
            u.x = u.tx;
            u.y = u.ty;
            u.ty += dir;
            u.moveProgress -= u.moveCost;
          }
        }
      };
    },
  },
  {
    name: 'status-1',
    x: X,
    y: Y,
    size: 7,
    times: [100, 300, 600, 900],
    stage: (b) => {
      const far = 1_000_000_000;
      put(b, 0, 'archer', X - 2, Y + 1).burnUntil = far;
      put(b, 1, 'knight', X, Y + 1).poisonUntil = far;
      put(b, 0, 'knight', X + 2, Y + 1).slowUntil = far;
      const f = put(b, 1, 'archer', X - 2, Y - 1);
      f.frozenUntil = f.stunUntil = far;
      put(b, 0, 'berserker', X, Y - 1).stunUntil = far;
      put(b, 1, 'knight', X + 2, Y - 1).shield = 100;
      return none;
    },
  },
  {
    name: 'status-2',
    x: X,
    y: Y,
    size: 7,
    times: [100, 300, 600, 900],
    stage: (b) => {
      const far = 1_000_000_000;
      put(b, 0, 'archer', X - 2, Y + 1).ignoreHits = 2;
      put(b, 1, 'berserker', X, Y + 1).invulnUntil = far;
      put(b, 0, 'knight', X + 2, Y + 1).dmgBonusUntil = far;
      const g = put(b, 0, 'shroomling', X - 2, Y - 1);
      g.giant = true;
      const a = put(b, 1, 'assassin', X, Y - 1);
      a.jumpTick = far;
      a.jumpX = X + 2;
      a.jumpY = Y - 1;
      const t = put(b, 1, 'tnt', X + 1, Y - 2);
      t.fuseTick = b.tick + 25;
      return none;
    },
  },
  {
    name: 'intro',
    x: 5.5,
    y: 11.5,
    size: 12,
    times: [17, 150, 300, 450, 650, 800, 900],
    intro: true,
    stage: (b) => {
      for (let x = 1; x < 12; x += 2) {
        put(b, 0, 'knight', x, 9);
        put(b, 1, 'archer', x, 14);
      }
      return none;
    },
  },
];

export function fxBattle(): BattleState {
  const b = createBattle([1, 2, 3, 4]);
  b.started = true;
  // Some battle time before, so that the figures have popped up and calmed down.
  b.tick = 100;
  return b;
}
