import {
  BOT_PROFILES,
  createMatch,
  currentPlayer,
  ENGINE_VERSION,
  getOffer,
  hashState,
  type BotLevelId,
  type MatchState,
} from '@rumble-realms/engine';
import {
  BOT,
  matchConfigOf,
  nextBotPick,
  playOnlinePick,
  verifyBotMatch,
  type MatchTicket,
} from '@rumble-realms/shared';
import { describe, expect, it } from 'vitest';
import { createBotSolver, type BotAnswer, type BotRequest } from './botSolver.ts';
import { START_DECK } from './config.ts';

function ticketOf(level: BotLevelId, seed: number): MatchTicket {
  const profiles = BOT_PROFILES.filter((p) => p.level === level);
  const profile = profiles[seed % profiles.length];
  if (profile === undefined) throw new Error('no profile');
  return {
    matchId: `${level}-${seed}`,
    seed,
    engineVersion: ENGINE_VERSION,
    botLevel: level,
    botProfile: profile.id,
    player: { deck: [...START_DECK], levels: {}, upgrades: {} },
  };
}

function matchOf(ticket: MatchTicket): MatchState {
  const config = matchConfigOf(ticket);
  if (config === null) throw new Error('bad ticket');
  return createMatch(config);
}

/** Sends the request and the answer through the copy that `postMessage` makes. */
function posted(solve: (r: BotRequest) => BotAnswer): (r: BotRequest) => BotAnswer {
  return (request) => structuredClone(solve(structuredClone(request)));
}

/** Plays a match and calls `decide` for the bot; the human's slots vary with the seed. */
function playMatch(
  ticket: MatchTicket,
  decide: (match: MatchState) => number,
  rounds = Infinity,
): MatchState {
  const match = matchOf(ticket);
  while (match.phase === 'draft' && match.round <= rounds) {
    const slot =
      currentPlayer(match) === BOT
        ? decide(match)
        : (ticket.seed + match.picks.length * 7) % getOffer(match).slots.length;
    playOnlinePick(match, slot);
  }
  return match;
}

describe('createBotSolver', () => {
  const plan: [BotLevelId, seeds: number, rounds: number][] = [
    ['easy', 40, Infinity],
    ['medium', 30, Infinity],
    ['hard', 16, 2],
    ['hard', 2, Infinity],
    ['master', 8, 2],
    ['master', 1, Infinity],
  ];
  it.each(plan)(
    '%s, %i seeds, up to round %d: decides like the main thread',
    (level, seeds, rounds) => {
      const solve = posted(createBotSolver());
      let decisions = 0;
      for (let i = 0; i < seeds; i++) {
        const ticket = ticketOf(level, 1000 + i * 7919);
        playMatch(
          ticket,
          (match) => {
            const before = hashState(match);
            const slot = nextBotPick(match, ticket);
            const answer = solve({ id: decisions, ticket, picks: match.picks });
            expect(answer, `seed ${ticket.seed}, pick ${match.picks.length}`).toEqual({
              id: decisions,
              slot,
            });
            expect(hashState(match)).toBe(before);
            decisions++;
            return slot;
          },
          rounds,
        );
      }
      expect(decisions).toBeGreaterThan(seeds * 3);
    },
    120_000,
  );

  it('the server accepts every decision of a hard match played with it', () => {
    const ticket = ticketOf('hard', 77);
    const solve = posted(createBotSolver());
    const match = playMatch(ticket, (m) => solve({ id: 1, ticket, picks: m.picks }).slot ?? -1);
    // Without a sample, every decision is checked.
    const result = verifyBotMatch(ticket, match.picks);
    expect(result.ok).toBe(true);
    if (result.ok) expect(result.botPicksChecked).toBe(result.botPicks);
  }, 60_000);

  it('does not depend on what was asked before', () => {
    const a = ticketOf('medium', 5);
    const b = ticketOf('medium', 6);
    const requests: BotRequest[] = [];
    for (const ticket of [a, b]) {
      playMatch(ticket, (m) => {
        requests.push({ id: requests.length, ticket, picks: [...m.picks] });
        return nextBotPick(m, ticket);
      });
    }
    const cold = requests.map((r) => createBotSolver()(r));
    expect(cold.every((answer) => answer.slot !== null)).toBe(true);
    // Backwards, switching between the matches, and every request twice.
    const solve = createBotSolver();
    const order = requests.map((_, i) => (i * 11) % requests.length).reverse();
    for (const i of order) {
      const request = requests[i] as BotRequest;
      expect(solve(request)).toEqual(cold[i]);
      expect(solve(request)).toEqual(cold[i]);
    }
  });

  it('starts over when the picks are not a continuation', () => {
    const ticket = ticketOf('medium', 9);
    const solve = createBotSolver();
    const lists: number[][] = [];
    for (const first of [0, 1, 2]) {
      const match = matchOf(ticket);
      playOnlinePick(match, first);
      while (currentPlayer(match) !== BOT) playOnlinePick(match, first);
      lists.push([...match.picks]);
    }
    for (const picks of lists) {
      expect(solve({ id: 1, ticket, picks })).toEqual(createBotSolver()({ id: 1, ticket, picks }));
    }
  });

  it('answers null to impossible requests and still works afterwards', () => {
    const ticket = ticketOf('medium', 3);
    const solve = createBotSolver();
    const match = matchOf(ticket);
    while (currentPlayer(match) !== BOT) playOnlinePick(match, 0);
    const good: BotRequest = { id: 1, ticket, picks: [...match.picks] };
    const expected = nextBotPick(match, ticket);
    expect(solve(good).slot).toBe(expected);
    // No such slot; the kept match is half played then.
    expect(solve({ ...good, id: 2, picks: [...good.picks, 0, 99] })).toEqual({ id: 2, slot: null });
    expect(solve(good).slot).toBe(expected);
    // Not the bot's turn.
    const human = matchOf(ticket);
    while (currentPlayer(human) === BOT) playOnlinePick(human, 0);
    expect(solve({ id: 3, ticket, picks: [...human.picks] }).slot).toBeNull();
    // Unknown bot, broken seed.
    expect(solve({ ...good, ticket: { ...ticket, botProfile: 'nobody' } }).slot).toBeNull();
    expect(solve({ ...good, ticket: { ...ticket, seed: -1 } }).slot).toBeNull();
    // The match is over.
    const over = playMatch(ticket, (m) => nextBotPick(m, ticket));
    expect(solve({ id: 4, ticket, picks: over.picks }).slot).toBeNull();
    expect(solve(good).slot).toBe(expected);
  });
});
