/**
 * Value of the special cards (SPEC 4.5): what does it bring to take a special card instead of the
 * best other slot of the offer? Two medium bots play matches with random decks (same level, all
 * upgrades unlocked). At one random pick of every match a slot is turned into the special card
 * under test (the other two are normal cards); the match is then played to its end twice from
 * the same state: once the player takes the special card, once the card the medium bot
 * prefers among the other two. How often a bot would take it is counted as well (`chooser`; the
 * matches are always played by medium bots, which are fast). Offers and bot streams are the same in both, so the difference of
 * the two win rates is the value of the card.
 */
import {
  CARDS,
  OFFER_SIZE,
  applyPick,
  botPickRng,
  chooseBotPick,
  cloneMatchState,
  createMatch,
  endRound,
  getOffer,
  nextInt,
  seedRng,
  selectableUpgrades,
  simulateToEnd,
  startBattle,
} from '@rumble-realms/engine';
import type {
  BotLevelId,
  MatchState,
  OfferKind,
  OfferSlot,
  PlayerIndex,
  RngState,
} from '@rumble-realms/engine';
import { fullPlayer, randomDeck, randomSeed } from './deckStats.ts';

export type SpecialKind = Exclude<OfferKind, 'spawn'>;
export const SPECIAL_KINDS: readonly SpecialKind[] = [
  'elite',
  'drum',
  'reinforce',
  'double',
  'upgrade',
];

/** Random stream for decks, seeds and the pick under test. */
const SPECIALS_STREAM = 31;
/** The special card comes up at one of the picks 3 .. 2 + PICK_RANGE of the match (both have an army). */
const FIRST_PICK = 2;
const PICK_RANGE = 30;
/** Rounds of the pick are reported in groups of this many: 1-2, 3-4, 5 and later. */
const ROUND_GROUP = 2;

/** Match points (win 1, draw 0.5) of `samples` offers, taking the special card or not. */
export interface ValueTally {
  samples: number;
  take: number;
  skip: number;
  /** Sum of the squared differences take - skip, for the interval of the mean. */
  diffSq: number;
  /** Offers in which the choosing bot would take the special card. */
  chosen: number;
}

export interface SpecialResult {
  kind: SpecialKind;
  /** The bot whose choice is counted. */
  chooser: BotLevelId;
  all: ValueTally;
  /** Only the offers in which the chooser would take the special card. */
  whenChosen: ValueTally;
  /** By round of the pick: 1-2, 3-4, 5 and later (index 0..2). */
  byRound: [ValueTally, ValueTally, ValueTally];
  /** By number of units of the slot's card (only informative for 'elite', 'double', 'upgrade'). */
  byCount: Map<number, ValueTally>;
  /** Active upgrades per player at the end of the matches in which the card was not taken. */
  activeUpgrades: number;
}

const tally = (): ValueTally => ({ samples: 0, take: 0, skip: 0, diffSq: 0, chosen: 0 });

function add(t: ValueTally, take: number, skip: number, chosen: boolean): void {
  t.samples++;
  t.take += take;
  t.skip += skip;
  t.diffSq += (take - skip) * (take - skip);
  if (chosen) t.chosen++;
}

/** One pick of the medium bot, or the battle of the round. */
function advance(state: MatchState): void {
  if (state.phase === 'draft') {
    applyPick(state, chooseBotPick(state, 'medium', pickRng(state)));
  } else {
    simulateToEnd(startBattle(state));
    endRound(state);
  }
}

function pickRng(state: MatchState): RngState {
  return botPickRng(state.config.seed, state.picks.length);
}

/** Points of `player` after both medium bots have played `state` to its end. */
function finish(state: MatchState, player: PlayerIndex): number {
  while (state.phase !== 'finished') advance(state);
  return state.winner === 'draw' ? 0.5 : state.winner === player ? 1 : 0;
}

/**
 * Turns slot `index` of the current offer into `kind` and the others into normal cards. False
 * (offer unchanged) if there is no upgrade left to offer.
 */
export function forceSpecial(
  state: MatchState,
  index: number,
  kind: SpecialKind,
  rng: RngState,
): boolean {
  const offer = getOffer(state);
  const card = (offer.slots[index] as OfferSlot).card;
  let special: OfferSlot;
  if (kind === 'upgrade') {
    const unlocked = state.config.players[offer.player].upgrades?.[card] ?? 0;
    const active = state.activeUpgrades[offer.player][card] ?? 0;
    const options = selectableUpgrades(card, unlocked, active);
    const upgrade = options[nextInt(rng, Math.max(1, options.length))];
    if (upgrade === undefined) return false;
    special = { kind, card, upgrade };
  } else {
    special = { kind, card };
  }
  offer.slots = offer.slots.map((slot, i) =>
    i === index ? special : { kind: 'spawn', card: slot.card },
  );
  return true;
}

function countActive(state: MatchState): number {
  let n = 0;
  for (const masks of state.activeUpgrades) {
    for (const mask of Object.values(masks)) for (let i = 0; i < 3; i++) n += (mask >> i) & 1;
  }
  return n / 2;
}

/** `matches` samples for `kind`; matches that end before the chosen pick are replaced. */
export function runSpecialValue(
  kind: SpecialKind,
  matches: number,
  seed: number,
  level: number,
  chooser: BotLevelId = 'medium',
): SpecialResult {
  const rng = seedRng(seed, SPECIALS_STREAM);
  const result: SpecialResult = {
    kind,
    chooser,
    all: tally(),
    whenChosen: tally(),
    byRound: [tally(), tally(), tally()],
    byCount: new Map(),
    activeUpgrades: 0,
  };
  while (result.all.samples < matches) {
    const matchSeed = randomSeed(rng);
    const players = [randomDeck(rng), randomDeck(rng)].map((deck) => fullPlayer(deck, level));
    const at = FIRST_PICK + nextInt(rng, PICK_RANGE);
    const index = nextInt(rng, OFFER_SIZE);
    const state = createMatch({ seed: matchSeed, players: [players[0]!, players[1]!] });
    while (state.phase !== 'finished' && (state.phase === 'battle' || state.picks.length < at)) {
      advance(state);
    }
    if (state.phase === 'finished' || !forceSpecial(state, index, kind, rng)) continue;

    const { player, slots } = getOffer(state);
    const chosen = chooseBotPick(state, chooser, pickRng(state)) === index;
    const others = cloneMatchState(state);
    getOffer(others).slots = slots.filter((_, i) => i !== index);
    let other = chooseBotPick(others, 'medium', pickRng(others));
    if (other >= index) other++;

    const taken = cloneMatchState(state);
    applyPick(taken, index);
    const skipped = cloneMatchState(state);
    applyPick(skipped, other);
    const take = finish(taken, player);
    const skip = finish(skipped, player);
    result.activeUpgrades += countActive(skipped);

    const count = CARDS[(slots[index] as OfferSlot).card].count;
    let perCount = result.byCount.get(count);
    if (perCount === undefined) result.byCount.set(count, (perCount = tally()));
    const round = result.byRound[
      Math.min(2, Math.floor((state.round - 1) / ROUND_GROUP))
    ] as ValueTally;
    for (const t of [result.all, round, perCount]) add(t, take, skip, chosen);
    if (chosen) add(result.whenChosen, take, skip, true);
  }
  result.activeUpgrades /= matches;
  return result;
}

/** Mean of take - skip and the half width of its rough 95 % interval (paired samples). */
export function advantage(t: ValueTally): { mean: number; ci: number } {
  if (t.samples === 0) return { mean: 0, ci: 1 };
  const mean = (t.take - t.skip) / t.samples;
  const variance = Math.max(0, t.diffSq / t.samples - mean * mean);
  return { mean, ci: 1.96 * Math.sqrt(variance / t.samples) };
}

/** One line per tally: win rate with and without the card, difference, share the chooser takes. */
export function tallyText(name: string, t: ValueTally, chooser: BotLevelId): string {
  if (t.samples === 0) return `${name}: no samples`;
  const { mean, ci } = advantage(t);
  const p = (x: number): string => (100 * x).toFixed(1);
  return (
    `${name}: taken ${p(t.take / t.samples)} %, not taken ${p(t.skip / t.samples)} %, ` +
    `difference ${mean >= 0 ? '+' : ''}${p(mean)} +- ${p(ci)} points, ` +
    `${chooser} takes it in ${p(t.chosen / t.samples)} % (n = ${t.samples})`
  );
}
