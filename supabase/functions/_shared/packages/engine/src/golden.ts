/**
 * Golden replay: a fixed match whose hashes are stored in `golden/replay.json`, and fixed
 * battles of all cards with all upgrades, whose hashes are stored in `golden/battles.json`.
 * The files are regenerated with `pnpm sim golden` and `pnpm sim golden-battles` (see
 * golden.test.ts).
 */
import { simulateToEnd } from './battle/sim.ts';
import { CARD_IDS, CARDS } from './data/cards.ts';
import { hashState } from './hash.ts';
import { createMatch } from './match.ts';
import { rebuildField } from './placement.ts';
import { playMatch, randomPicker } from './play.ts';
import { nextInt, seedRng, shuffle } from './rng.ts';
import type { ArmyEntry, BattleState, CardId, MatchConfig, PlayerIndex, Winner } from './types.ts';
import { ENGINE_VERSION } from './version.ts';

export interface GoldenReplay {
  engineVersion: number;
  config: MatchConfig;
  picks: number[];
  /** `hashState` of the match after each battle, before `endRound`. */
  roundHashes: string[];
  finalHash: string;
  winner: Winner;
}

/**
 * Two decks of four cards each: the six M3b units plus skeletons and TNT, mixed levels and
 * unlocked upgrades. With these picks the match contains every kind of special card
 * (golden.test.ts checks that).
 */
export const GOLDEN_CONFIG: MatchConfig = {
  seed: 20261114,
  players: [
    {
      deck: ['necromancer', 'beetle', 'skeleton', 'tnt'],
      levels: { necromancer: 3, beetle: 2, skeleton: 1, tnt: 4 },
      upgrades: { skeleton: 7, tnt: 7, necromancer: 7 },
    },
    {
      deck: ['pyromancer', 'frost_shaman', 'whelp', 'golem'],
      levels: { pyromancer: 2, frost_shaman: 5, whelp: 1, golem: 3 },
      upgrades: { whelp: 7, golem: 7 },
    },
  ],
};

/** Seed of the random picks of the golden match. */
export const GOLDEN_PICK_SEED = 132;

/** Plays the golden match with the current engine and records everything the test compares. */
export function createGoldenReplay(): GoldenReplay {
  const roundHashes: string[] = [];
  const state = playMatch(
    GOLDEN_CONFIG,
    randomPicker(seedRng(GOLDEN_PICK_SEED, 0)),
    (s) => void roundHashes.push(hashState(s)),
  );
  return {
    engineVersion: ENGINE_VERSION,
    config: GOLDEN_CONFIG,
    picks: state.picks,
    roundHashes,
    finalHash: hashState(state),
    winner: state.winner as Winner,
  };
}

/** Number of golden battles: enough that a change of any card or upgrade value shows up. */
export const GOLDEN_BATTLES = 24;
/** Cards per side in a golden battle. */
const GOLDEN_BATTLE_CARDS = 7;

export interface GoldenBattles {
  engineVersion: number;
  /** `hashState` of each battle after its end. */
  hashes: string[];
}

/**
 * Golden battle number `index`: random cards of all 16 on both sides, each at a random level,
 * in the even battles all of them with all three upgrades, in the odd ones with random upgrades;
 * the first card of each side has a champion. A match only ever shows a few cards and upgrades,
 * so the golden match alone would miss most changes.
 */
export function goldenBattle(index: number): BattleState {
  const rng = seedRng(GOLDEN_CONFIG.seed + index, 0);
  const deck: CardId[] = CARD_IDS.slice(0, 4);
  const state = createMatch({
    seed: GOLDEN_CONFIG.seed + index,
    players: [
      { deck, levels: {} },
      { deck, levels: {} },
    ],
  });
  state.activeUpgrades = [{}, {}];
  for (const player of [0, 1] as PlayerIndex[]) {
    const cards = [...CARD_IDS];
    shuffle(rng, cards);
    cards.slice(0, GOLDEN_BATTLE_CARDS).forEach((card, i) => {
      const entry: ArmyEntry = {
        player,
        card,
        level: 1 + nextInt(rng, 5),
        round: 1,
        kind: i === 0 ? 'elite' : 'spawn',
        unitIds: [],
      };
      for (let k = 0; k < CARDS[card].count; k++) entry.unitIds.push(state.nextUnitId++);
      state.army.push(entry);
      state.activeUpgrades[player][card] = index % 2 === 0 ? 7 : nextInt(rng, 8);
    });
  }
  rebuildField(state);
  return state.battle;
}

export function createGoldenBattles(): GoldenBattles {
  const hashes: string[] = [];
  for (let i = 0; i < GOLDEN_BATTLES; i++) {
    const battle = goldenBattle(i);
    simulateToEnd(battle);
    hashes.push(hashState(battle));
  }
  return { engineVersion: ENGINE_VERSION, hashes };
}
