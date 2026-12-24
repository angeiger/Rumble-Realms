/**
 * The special cards of M6 (SPEC 4.5): elite, war drum and reinforcements, in offers, in the army
 * and in the battle, together with the upgrades they meet.
 */
import { describe, expect, it } from 'vitest';
import { simulateToEnd } from './battle/sim.ts';
import { makeChampion } from './battle/state.ts';
import { applySlow, applyStun, drumInterval } from './battle/status.ts';
import { attackTicks, dummy, eventsOf, field, put, run } from './battle/testing.ts';
import { BPS } from './data/balance.ts';
import { CARDS } from './data/cards.ts';
import {
  DRUM_CHANCE_BPS,
  ELITE_CHANCE_BPS,
  REINFORCE_CHANCE_BPS,
  SPECIAL_CHANCES,
  SPECIAL_ROLL_RANGE,
} from './data/specials.ts';
import { ALL_UPGRADES_MASK } from './data/upgrades.ts';
import { hashState } from './hash.ts';
import { scaleByLevel } from './math.ts';
import { applyPick, createMatch, currentPlayer, endRound, getOffer, startBattle } from './match.ts';
import { playMatch, randomPicker, replayMatch } from './play.ts';
import { seedRng } from './rng.ts';
import type {
  BattleState,
  CardId,
  MatchConfig,
  MatchState,
  OfferKind,
  OfferSlot,
  PlayerIndex,
  UnitState,
  Winner,
} from './types.ts';
import { upgradeRef } from './upgrades.ts';

const DECK: CardId[] = ['shroomling', 'knight', 'skeleton', 'healer'];

function config(seed: number, deck: CardId[] = DECK, level = 1): MatchConfig {
  const levels = Object.fromEntries(deck.map((card) => [card, level]));
  const upgrades = Object.fromEntries(deck.map((card) => [card, ALL_UPGRADES_MASK]));
  return {
    seed,
    players: [
      { deck, levels, upgrades },
      { deck, levels, upgrades },
    ],
  };
}

/** Plays `slot` for the player whose pick is due, whatever the real offer is. */
function play(s: MatchState, slot: OfferSlot): void {
  s.draft.offer = { player: currentPlayer(s), slots: [slot] };
  applyPick(s, 0);
}

/** The opponent of `me` plays a knight if it is on turn. */
function passTo(s: MatchState, me: PlayerIndex): void {
  while (s.phase === 'draft' && currentPlayer(s) !== me) play(s, { kind: 'spawn', card: 'knight' });
}

/** Fills the draft with knights, ends the battle with `winner` and starts the next round. */
function nextRound(s: MatchState, winner: Winner): void {
  while (s.phase === 'draft') play(s, { kind: 'spawn', card: 'knight' });
  s.battle.result = { winner, reason: 'elimination', ticks: 1, hp: [0, 0] };
  endRound(s);
}

function unitsOf(s: MatchState, owner: PlayerIndex, card: CardId): UnitState[] {
  return s.battle.units.filter((u) => u.owner === owner && u.card === card);
}

/** A champion of player 0 with the upgrades `mask`. */
function champion(
  b: BattleState,
  card: CardId,
  x: number,
  y: number,
  mask = 0,
  level = 1,
): UnitState {
  b.upgrades[0][card] = mask;
  const u = put(b, 0, card, x, y, { level });
  makeChampion(u);
  return u;
}

/** A player 1 unit that never acts and never dies. */
function target(b: BattleState, card: CardId, x: number, y: number): UnitState {
  const u = dummy(b, 1, card, x, y);
  applyStun(u, 100_000, 0);
  return u;
}

const bit = (id: string): number => upgradeRef(id).bit;

/** Units that appeared in the battle after `u` (summoned or left by it). */
function spawnedBy(b: BattleState, u: UnitState): UnitState[] {
  return b.units.filter((o) => o.summonerId === u.id);
}

describe('offers with the special cards of M6', () => {
  it('lay the chances end to end without filling the whole roll', () => {
    const sum = SPECIAL_CHANCES.reduce((n, [, chance]) => n + chance, 0);
    expect(sum).toBeLessThan(SPECIAL_ROLL_RANGE);
    const kinds = SPECIAL_CHANCES.map(([kind]) => kind);
    expect(new Set(kinds).size).toBe(kinds.length);
  });

  it('offer them with their chances, war drum and reinforcements only with an own army', () => {
    const n = 4000;
    const first: Record<OfferKind, number> = {
      spawn: 0,
      double: 0,
      upgrade: 0,
      elite: 0,
      drum: 0,
      reinforce: 0,
    };
    for (let seed = 0; seed < n; seed++) {
      const s = createMatch(config(seed));
      const p = currentPlayer(s);
      // First pick of both players: no army yet.
      for (let i = 0; i < 2; i++) {
        for (const slot of getOffer(s).slots)
          expect(['drum', 'reinforce']).not.toContain(slot.kind);
        applyPick(s, 0);
        // An upgrade as the first pick leaves the army empty.
        if (s.lastPick?.kind === 'upgrade') break;
      }
      if (currentPlayer(s) !== p || s.army.length < 2) continue;
      const slots = getOffer(s).slots;
      expect(slots.filter((x) => x.kind !== 'spawn').length).toBeLessThanOrEqual(1);
      first[(slots[0] as OfferSlot).kind]++;
    }
    const total = Object.values(first).reduce((a, b) => a + b, 0);
    expect(total).toBeGreaterThan(2000);
    for (const [kind, chance] of [
      ['elite', ELITE_CHANCE_BPS],
      ['drum', DRUM_CHANCE_BPS],
      ['reinforce', REINFORCE_CHANCE_BPS],
    ] as const) {
      expect(first[kind] / total, kind).toBeGreaterThan((chance / BPS) * 0.6);
      expect(first[kind] / total, kind).toBeLessThan((chance / BPS) * 1.4);
    }
  });

  it('use the same number of draws whether the army is empty or not', () => {
    for (let seed = 0; seed < 200; seed++) {
      const a = createMatch(config(seed));
      const b = createMatch(config(seed));
      play(a, { kind: 'spawn', card: 'knight' }); // army
      play(b, { kind: 'upgrade', card: 'knight', upgrade: 0 }); // no army
      play(a, { kind: 'spawn', card: 'knight' });
      play(b, { kind: 'upgrade', card: 'knight', upgrade: 0 });
      expect(b.rng.offers).toEqual(a.rng.offers);
      const without = getOffer(b).slots;
      getOffer(a).slots.forEach((slot, i) => {
        expect(without[i]?.card).toBe(slot.card);
        if (slot.kind === 'drum' || slot.kind === 'reinforce') {
          expect(without[i]?.kind).toBe('spawn');
        }
      });
    }
  });
});

describe('elite in the army', () => {
  it('has the normal number of units; the first one is a champion in every round', () => {
    const s = createMatch(config(1, DECK, 3));
    const p = currentPlayer(s);
    play(s, { kind: 'elite', card: 'skeleton' });
    const entry = s.army[0]!;
    expect(entry.kind).toBe('elite');
    expect(s.lastPick).toMatchObject({ kind: 'elite', card: 'skeleton', forfeited: 0 });
    expect(s.lastPick?.spawned).toEqual(entry.unitIds);
    const hp = scaleByLevel(CARDS.skeleton.hp, 3);
    const check = (): void => {
      const units = unitsOf(s, p, 'skeleton');
      expect(units.map((u) => u.id)).toEqual(entry.unitIds);
      expect(units.map((u) => u.champion)).toEqual([true, false, false, false, false]);
      expect(units.map((u) => u.maxHp)).toEqual([2 * hp, hp, hp, hp, hp]);
      expect(units.map((u) => u.hp)).toEqual(units.map((u) => u.maxHp));
      expect(units.map((u) => u.powerBps)).toEqual([20000, BPS, BPS, BPS, BPS]);
    };
    check();
    nextRound(s, p);
    check();
    nextRound(s, p === 0 ? 1 : 0);
    check();
  });

  it('keeps its one champion when Rasselbande adds units', () => {
    const s = createMatch(config(2));
    const p = currentPlayer(s);
    play(s, { kind: 'elite', card: 'skeleton' });
    passTo(s, p);
    play(s, { kind: 'upgrade', card: 'skeleton', upgrade: 2 });
    const units = unitsOf(s, p, 'skeleton');
    expect(units).toHaveLength(7);
    expect(units.filter((u) => u.champion).map((u) => u.id)).toEqual([s.army[0]!.unitIds[0]]);
  });

  it('Riesenpilz: the first shroomling is giant and champion, 3x times 2x', () => {
    const s = createMatch(config(3));
    const p = currentPlayer(s);
    play(s, { kind: 'elite', card: 'shroomling' });
    passTo(s, p);
    play(s, { kind: 'upgrade', card: 'shroomling', upgrade: 0 });
    const units = unitsOf(s, p, 'shroomling');
    expect(units.map((u) => [u.giant, u.champion])).toEqual([
      [true, true],
      [false, false],
      [false, false],
      [false, false],
    ]);
    expect(units.map((u) => u.maxHp / CARDS.shroomling.hp)).toEqual([6, 1, 1, 1]);
    expect(units[0]?.powerBps).toBe(60000);
  });
});

describe('champion in the battle', () => {
  const damageTo = (b: BattleState, id: number, ticks: number): number[] =>
    eventsOf(run(b, ticks), 'damage')
      .filter((e) => e.unit === id)
      .map((e) => e.amount);

  it('deals double damage in melee and with shots', () => {
    const melee = field();
    champion(melee, 'knight', 5, 5);
    const a = target(melee, 'golem', 5, 6);
    expect(damageTo(melee, a.id, 1)).toEqual([2 * 60]);
    const ranged = field();
    champion(ranged, 'archer', 5, 5);
    const c = target(ranged, 'golem', 5, 8);
    expect(damageTo(ranged, c.id, 15)).toEqual([2 * 24]);
  });

  it('heals double, Heilkreis included', () => {
    const heal = (elite: boolean): number[] => {
      const b = field();
      b.upgrades[0].healer = bit('healer.heal_circle');
      const h = put(b, 0, 'healer', 5, 3);
      if (elite) makeChampion(h);
      // Two hurt golems next to each other; the enemy is far away.
      const golems = [put(b, 0, 'golem', 5, 5, { hp: 100 }), put(b, 0, 'golem', 6, 5, { hp: 200 })];
      for (const g of golems) applyStun(g, 1000, 0);
      target(b, 'bat', 5, 20);
      return eventsOf(run(b, 1), 'heal').map((e) => e.amount);
    };
    expect(heal(false)).toEqual([50, 30]);
    expect(heal(true)).toEqual([100, 60]);
  });

  it('percentage upgrades count for the doubled values, shields stay normal', () => {
    const b = field();
    expect(champion(b, 'tnt', 1, 1, bit('tnt.armored_crate'), 3).maxHp).toBe(
      2 * 2 * scaleByLevel(CARDS.tnt.hp, 3),
    );
    const whelp = champion(b, 'whelp', 3, 1, bit('whelp.ember_scales') | bit('whelp.growth'));
    expect(whelp.maxHp).toBe(2 * 560); // 400 + 40 %
    const knight = champion(b, 'knight', 5, 1, bit('knight.shield'));
    expect([knight.maxHp, knight.shield]).toEqual([2 * 560, 250]);
    // Wachstum: +15 % of the doubled damage per stack.
    target(b, 'golem', 5, 23);
    run(b, 201);
    expect([whelp.stacks, whelp.powerBps]).toEqual([1, 23000]);
  });

  it('abilities deal double damage; burn, thorns and clouds stay normal', () => {
    const quake = field();
    champion(quake, 'golem', 5, 5, bit('golem.earthquake'));
    const far = target(quake, 'knight', 6, 6);
    const hits = damageTo(quake, far.id, 121);
    expect(hits).toContain(2 * 60); // earthquake
    expect(hits).toContain(2 * 90); // attack

    const cloud = field();
    const shroom = champion(cloud, 'shroomling', 5, 5);
    shroom.hp = 0;
    target(cloud, 'golem', 5, 6);
    run(cloud, 1);
    expect(cloud.zones.map((z) => z.damagePerSecond)).toEqual([25]);
  });

  it('TNT: blast with double damage, the daughter gets half of the champion but is none', () => {
    const b = field();
    const tnt = champion(b, 'tnt', 5, 5, bit('tnt.daughter_tnt'));
    tnt.hp = 0;
    const o = target(b, 'golem', 5, 6);
    expect(damageTo(b, o.id, 1)).toEqual([2 * 250]);
    const [daughter] = spawnedBy(b, tnt);
    expect(daughter).toMatchObject({
      variant: 'daughter',
      champion: false,
      maxHp: CARDS.tnt.hp, // 50 % of 2x
      powerBps: BPS,
    });
  });

  it('Geröll: the mini golems get 20 % of the champion but are none', () => {
    const b = field();
    const golem = champion(b, 'golem', 5, 5, bit('golem.rubble'));
    golem.hp = 0;
    target(b, 'knight', 5, 15);
    run(b, 1);
    const minis = spawnedBy(b, golem);
    expect(minis.map((m) => [m.variant, m.champion, m.maxHp, m.powerBps])).toEqual(
      Array.from({ length: 3 }, () => ['mini', false, 640, 4000]),
    );
  });

  it('Untot: the zombie is still the champion, with 40 % of its HP and its damage', () => {
    const b = field();
    const skeleton = champion(b, 'skeleton', 5, 5, bit('skeleton.undead'));
    skeleton.hp = 0;
    target(b, 'knight', 5, 15);
    run(b, 1);
    expect(spawnedBy(b, skeleton)).toMatchObject([
      { variant: 'zombie', champion: true, maxHp: 168, powerBps: 20000 }, // 40 % of 420
    ]);
  });

  it('Lich-Form: the ghost is still the champion, with 50 % of the doubled HP', () => {
    const b = field();
    const necro = champion(b, 'necromancer', 5, 5, bit('necromancer.lich_form'));
    necro.hp = 0;
    target(b, 'knight', 5, 15);
    run(b, 1);
    expect(b.units.filter((u) => u.card === 'necromancer')).toMatchObject([
      { ghost: true, champion: true, maxHp: 600, hp: 300, powerBps: 20000 },
    ]);
  });

  it('Wiederbelebung: the revived unit is still the champion; a normal unit does not become one', () => {
    for (const elite of [true, false]) {
      const b = field();
      b.upgrades[0].healer = bit('healer.revive');
      const healer = put(b, 0, 'healer', 5, 4);
      const knight = put(b, 0, 'knight', 5, 5);
      if (elite) makeChampion(knight);
      knight.hp = 0;
      target(b, 'knight', 5, 15);
      run(b, 1);
      const f = elite ? 2 : 1;
      expect(spawnedBy(b, healer)).toMatchObject([
        { variant: 'revived', champion: elite, maxHp: 560 * f, hp: 280 * f, powerBps: BPS * f },
      ]);
    }
  });

  it('a revived champion healer has no charge left', () => {
    const b = field();
    const dead = champion(b, 'healer', 5, 5, bit('healer.revive'));
    put(b, 0, 'healer', 5, 4);
    dead.hp = 0;
    target(b, 'knight', 5, 15);
    run(b, 1);
    const revived = b.units.find((u) => u.variant === 'revived');
    expect(revived).toMatchObject({ champion: true, reviveLeft: 0 });
  });

  it('Nekromant: the champion summons normal skeletons', () => {
    const summoned = (elite: boolean): UnitState => {
      const b = field();
      const necro = put(b, 0, 'necromancer', 5, 5, { maxHp: 1_000_000 });
      if (elite) makeChampion(necro);
      target(b, 'bat', 5, 8);
      run(b, 81);
      return spawnedBy(b, necro)[0]!;
    };
    const normal = summoned(false);
    const elite = summoned(true);
    expect(elite.champion).toBe(false);
    expect([elite.maxHp, elite.powerBps]).toEqual([normal.maxHp, normal.powerBps]);
  });
});

describe('war drum', () => {
  it('drumInterval: interval / (1 + 20 % per drum), rounded to the nearest tick', () => {
    // [interval, no drum, one, two]
    for (const [interval, ...expected] of [
      [20, 20, 17, 14],
      [24, 24, 20, 17],
      [14, 14, 12, 10],
      [50, 50, 42, 36],
      [120, 120, 100, 86],
      [1, 1, 1, 1],
    ] as const) {
      expect([0, 1, 2].map((n) => drumInterval(interval, n))).toEqual(expected);
    }
  });

  it('spawns nothing, counts for this round only and adds up', () => {
    const s = createMatch(config(4));
    const p = currentPlayer(s);
    const q = p === 0 ? 1 : 0;
    play(s, { kind: 'spawn', card: 'skeleton' });
    const drums = (): number[] => [s.battle.drums[p], s.battle.drums[q]];
    for (const n of [1, 2]) {
      passTo(s, p);
      const { nextUnitId, army } = s;
      const cards = army.length;
      play(s, { kind: 'drum', card: 'healer' });
      expect(s.lastPick).toEqual({
        player: p,
        slot: 0,
        kind: 'drum',
        card: 'healer',
        spawned: [],
        forfeited: 0,
      });
      expect([s.nextUnitId, s.army.length]).toEqual([nextUnitId, cards]);
      expect(drums()).toEqual([n, 0]);
    }
    passTo(s, p); // the set-up of the field after later picks keeps the drums
    expect(drums()).toEqual([2, 0]);
    nextRound(s, p);
    expect(drums()).toEqual([0, 0]);
  });

  /** Attack ticks of `card` of player 0 with `drums` drums for player 0 and one for player 1. */
  function attacks(card: CardId, drums: number, ticks: number, prepare?: (u: UnitState) => void) {
    const b = field();
    b.drums = [drums, 1];
    const u = put(b, 0, card, 5, 5);
    prepare?.(u);
    target(b, 'golem', 5, 6);
    return attackTicks(run(b, ticks), u.id);
  }

  it('speeds up melee and ranged attacks of its owner only', () => {
    expect(attacks('knight', 0, 61)).toEqual([0, 24, 48]);
    expect(attacks('knight', 1, 61)).toEqual([0, 20, 40, 60]);
    expect(attacks('knight', 2, 61)).toEqual([0, 17, 34, 51]);
    expect(attacks('archer', 1, 40)).toEqual([0, 17, 34]);
  });

  it('works together with a slow: first the drum, then the slow', () => {
    const slowed = (u: UnitState): void => applySlow(u, 5000, 1000, 0);
    expect(attacks('knight', 1, 81, slowed)).toEqual([0, 40, 80]);
  });

  it('speeds up a raging berserker and the bayonet', () => {
    // 1 hit point left: interval 28 - 15 = 13 ticks, with one drum 11.
    const b = field();
    b.drums = [1, 0];
    const berserker = put(b, 0, 'berserker', 5, 5, { hp: 1, maxHp: 1_000_000 });
    target(b, 'golem', 5, 6);
    expect(attackTicks(run(b, 12), berserker.id)).toEqual([0, 11]);

    const m = field();
    m.drums = [1, 0];
    m.upgrades[0].musketeer = bit('musketeer.bayonet');
    const musketeer = put(m, 0, 'musketeer', 5, 5);
    target(m, 'golem', 5, 6);
    expect(attackTicks(run(m, 35), musketeer.id)).toEqual([0, 17, 34]); // 20 / 1.2
  });

  it('speeds up healers', () => {
    const b = field();
    b.drums = [1, 0];
    put(b, 0, 'healer', 5, 3);
    applyStun(put(b, 0, 'golem', 5, 5, { hp: 100 }), 1000, 0);
    target(b, 'bat', 5, 20);
    const log = run(b, 51);
    const ticks = log.filter((t) => t.events.some((e) => e.type === 'heal')).map((t) => t.tick);
    expect(ticks).toEqual([0, 25, 50]); // 30 / 1.2
  });

  it('speeds up summoned skeletons, but not the summoning', () => {
    const b = field();
    b.drums = [1, 0];
    const necro = put(b, 0, 'necromancer', 5, 5, { maxHp: 1_000_000 });
    target(b, 'golem', 5, 7);
    const log = run(b, 140);
    const summons = log.filter((t) => t.events.some((e) => e.type === 'summon'));
    expect(summons.map((t) => t.tick)).toEqual([80]);
    const ticks = attackTicks(log, spawnedBy(b, necro)[0]!.id);
    expect(ticks.length).toBeGreaterThan(2);
    for (let i = 1; i < ticks.length; i++) {
      expect(ticks[i]! - ticks[i - 1]!).toBe(12); // 14 / 1.2
    }
  });
});

describe('reinforcements', () => {
  it('add one unit of every own card in the army, for the whole match', () => {
    const s = createMatch(config(5));
    const p = currentPlayer(s);
    const q = p === 0 ? 1 : 0;
    play(s, { kind: 'spawn', card: 'skeleton' });
    passTo(s, p); // the opponent's knights do not count
    play(s, { kind: 'double', card: 'healer' });
    passTo(s, p);
    const first = s.nextUnitId;
    play(s, { kind: 'reinforce', card: 'knight' }); // the card of the slot has no effect
    expect(s.lastPick).toEqual({
      player: p,
      slot: 0,
      kind: 'reinforce',
      card: 'knight',
      spawned: [first, first + 1],
      forfeited: 0,
    });
    const added = s.army.filter((e) => e.kind === 'reinforce');
    expect(added.map((e) => [e.player, e.card, e.unitIds])).toEqual([
      [p, 'skeleton', [first]],
      [p, 'healer', [first + 1]],
    ]);
    const counts = (): number[] => [
      unitsOf(s, p, 'skeleton').length,
      unitsOf(s, p, 'healer').length,
      unitsOf(s, q, 'skeleton').length,
    ];
    expect(counts()).toEqual([6, 5, 0]);
    nextRound(s, p);
    expect(counts()).toEqual([6, 5, 0]);
    // A second time: still one per card, not one per army entry.
    passTo(s, p);
    const knights = unitsOf(s, p, 'knight').length;
    play(s, { kind: 'reinforce', card: 'healer' });
    expect(counts()).toEqual([7, 6, 0]);
    expect(unitsOf(s, p, 'knight').length).toBe(knights === 0 ? 0 : knights + 1);
  });

  it('have the level and the upgrades of the card, but are no giant and no group', () => {
    const s = createMatch(config(6, DECK, 4));
    const p = currentPlayer(s);
    play(s, { kind: 'elite', card: 'shroomling' });
    passTo(s, p);
    play(s, { kind: 'reinforce', card: 'shroomling' });
    const [id] = s.lastPick!.spawned;
    nextRound(s, p);
    passTo(s, p);
    play(s, { kind: 'upgrade', card: 'shroomling', upgrade: 0 }); // Riesenpilz
    const unit = s.battle.units.find((u) => u.id === id)!;
    const hp = scaleByLevel(CARDS.shroomling.hp, 4);
    expect(unit).toMatchObject({ level: 4, up: 1, giant: false, champion: false, maxHp: hp });
    expect(unitsOf(s, p, 'shroomling').filter((u) => u.giant)).toHaveLength(1);
    expect(unitsOf(s, p, 'shroomling').filter((u) => u.champion)).toHaveLength(1);
  });

  it('stay single units when Rasselbande adds units per card', () => {
    const s = createMatch(config(7));
    const p = currentPlayer(s);
    play(s, { kind: 'spawn', card: 'skeleton' });
    passTo(s, p);
    play(s, { kind: 'reinforce', card: 'skeleton' });
    passTo(s, p);
    play(s, { kind: 'upgrade', card: 'skeleton', upgrade: 2 });
    expect(unitsOf(s, p, 'skeleton')).toHaveLength(7 + 1);
    expect(s.army.find((e) => e.kind === 'reinforce')?.unitIds).toHaveLength(1);
  });

  it('do nothing with an empty army', () => {
    const s = createMatch(config(8));
    play(s, { kind: 'reinforce', card: 'skeleton' });
    expect(s.army).toEqual([]);
    expect(s.lastPick).toMatchObject({ kind: 'reinforce', spawned: [], forfeited: 0 });
  });

  it('forfeit units without a row like any other card', () => {
    const s = createMatch(config(9));
    const p = currentPlayer(s);
    // 12 full rows of skeletons: no row left in the own half.
    s.army.push({ player: p, card: 'skeleton', level: 1, round: 1, kind: 'spawn', unitIds: [] });
    for (let i = 0; i < 144; i++) s.army[0]!.unitIds.push(s.nextUnitId++);
    play(s, { kind: 'reinforce', card: 'skeleton' });
    expect(s.lastPick).toMatchObject({ spawned: [], forfeited: 1 });
  });
});

describe('determinism with every special card', () => {
  it('whole matches replay to the same hash', () => {
    const kinds = new Set<string>();
    for (let seed = 0; seed < 12; seed++) {
      const cfg = config(seed, ['necromancer', 'tnt', 'shroomling', 'healer'], 2);
      const pick = randomPicker(seedRng(seed, 9));
      const end = playMatch(cfg, (s) => {
        if (s.lastPick !== null) kinds.add(s.lastPick.kind);
        // Prefer the special cards.
        const special = getOffer(s).slots.findIndex((x) => x.kind !== 'spawn');
        const random = pick(s);
        return special < 0 ? random : special;
      });
      expect(hashState(replayMatch(cfg, end.picks))).toBe(hashState(end));
    }
    expect(kinds.size).toBe(6);
  });

  it('a real battle with champions and drums ends like any other', () => {
    const s = createMatch(config(10));
    while (s.phase === 'draft') {
      const army = s.army.some((e) => e.player === currentPlayer(s));
      play(s, army ? { kind: 'drum', card: 'knight' } : { kind: 'elite', card: 'knight' });
    }
    expect(s.battle.drums).toEqual([2, 2]);
    expect(simulateToEnd(startBattle(s)).ticks).toBeGreaterThan(0);
  });
});
