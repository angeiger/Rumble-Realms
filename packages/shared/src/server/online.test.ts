import { describe, expect, it } from 'vitest';
import {
  BOT_LEVELS,
  ENGINE_VERSION,
  getOffer,
  hashState,
  LOSS_GOLD,
  nextInt,
  seedRng,
} from '../../../engine/src/index.ts';
import type { PlayerIndex } from '../../../engine/src/index.ts';
import { playMatch, randomPicker } from '../../../engine/src/play.ts';
import {
  CHALLENGE_TTL_MS,
  INVITE_LINK_TTL_MS,
  MATCH_START_MS,
  PICK_GRACE_MS,
  PICK_TIME_MS,
  QUEUE_BOT_AFTER_MS,
  QUEUE_POLL_MS,
  QUEUE_SEEN_MS,
  QUEUE_STEP_MS,
  QUEUE_WINDOW,
  QUEUE_WINDOW_STEP,
  STALE_MATCH_MS,
} from '../data/online.ts';
import { PAIR_DAILY_MATCHES } from '../data/server.ts';
import { battleDisplayMs, onlineConfigOf, onlineResultOf, replayOnline } from '../online.ts';
import { arenaForElo, eloChange } from '../progression.ts';
import type {
  ApiAction,
  ApiCall,
  ApiRequestOf,
  ApiResponse,
  ApiResponseOf,
  OnlineMatchKind,
  OnlineMatchState,
} from '../protocol.ts';
import { handleApiBody, handleApiCall, type ServerStore } from './handlers.ts';
import { createMemoryStore, type MemoryStore } from './memoryStore.ts';
import { botLevelForElo } from './online.ts';
import type { OnlineMatchRow } from './onlineStore.ts';
import type { ServerEnv } from './store.ts';

// ---------------------------------------------------------------------------
// Fixtures
// ---------------------------------------------------------------------------

const A = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const B = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
const C = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';
const UNKNOWN_ID = 'ffffffff-ffff-4fff-bfff-ffffffffffff';
const TURN_MS = PICK_TIME_MS + PICK_GRACE_MS;
const V = { engineVersion: ENGINE_VERSION };
const OLD = ENGINE_VERSION - 1;

interface World {
  store: MemoryStore;
  env: ServerEnv;
  clock: { ms: number };
}

/** Three players with names; A and B are friends. The clock moves only on demand. */
async function world(seed = 1): Promise<World> {
  const clock = { ms: 1_000_000 };
  const store = createMemoryStore({ now: () => clock.ms });
  for (const [id, name] of [
    [A, 'Alice'],
    [B, 'Bob'],
    [C, 'Carol'],
  ] as const) {
    store.addUser(id);
    await store.setUsername(id, name, 1);
  }
  await store.requestFriend(A, 'Bob', 100);
  await store.respondFriend(B, A, true);
  const rng = seedRng(seed, 0);
  return { store, env: { randInt: (n) => nextInt(rng, n), now: () => 0 }, clock };
}

function call<X extends ApiAction>(
  w: World,
  user: string,
  action: X,
  request: ApiRequestOf<X>,
  store: ServerStore = w.store,
): Promise<ApiResponse<ApiResponseOf<X>>> {
  return handleApiCall(store, w.env, user, { action, ...request } as ApiCall) as Promise<
    ApiResponse<ApiResponseOf<X>>
  >;
}

function data<T>(r: ApiResponse<T>): T {
  if (!r.ok) throw new Error(`expected ok, got ${r.error.code} (${r.error.detail ?? ''})`);
  return r.data;
}

function code(r: ApiResponse<unknown>): string {
  if (r.ok) throw new Error(`expected an error, got ${JSON.stringify(r.data)}`);
  return r.error.code;
}

/** A running match of A (engine player 0) against B. */
async function startMatch(w: World, kind: OnlineMatchKind = 'ranked'): Promise<string> {
  if (kind === 'friendly') {
    const { invite } = data(await call(w, A, 'invite_create', V));
    return data(await call(w, B, 'invite_accept', { ...V, code: invite.code })).matchId;
  }
  expect(data(await call(w, A, 'queue_poll', V)).state).toBe('waiting');
  const r = data(await call(w, B, 'queue_poll', V));
  if (r.state !== 'matched') throw new Error(`expected a match, got ${r.state}`);
  return r.matchId;
}

/** A running ranked match A against B that was created by another engine version. */
async function startOldMatch(w: World): Promise<string> {
  const rules = { window: 100, windowStep: 0, stepMs: 1000, seenMs: 1000 };
  const input = { seed: 1, engineVersion: OLD, turnMs: 1000 };
  await w.store.queuePoll(A, rules, input);
  const r = await w.store.queuePoll(B, rules, input);
  if (!r.ok || r.value.matchId === null) throw new Error('no match');
  return r.value.matchId;
}

async function rowOf(w: World, id: string): Promise<OnlineMatchRow> {
  const row = await w.store.getOnlineMatch(A, id);
  if (row === null) throw new Error('no match');
  return row;
}

/** The player whose pick is due. */
function sideToMove(row: OnlineMatchRow): PlayerIndex {
  const cfg = onlineConfigOf({ seed: row.seed, players: row.setups });
  return getOffer(replayOnline(cfg, row.picks).state).player;
}

const idOf = (side: PlayerIndex): string => (side === 0 ? A : B);

/** Whose turn it is, who is not, and the index of the pick that is due. */
async function turn(w: World, id: string) {
  const row = await rowOf(w, id);
  const side = sideToMove(row);
  const other: PlayerIndex = side === 0 ? 1 : 0;
  return { row, side, mover: idOf(side), waiter: idOf(other), pickIndex: row.picks.length };
}

async function pick(w: World, id: string, slot = 0): Promise<OnlineMatchState> {
  const { mover, pickIndex } = await turn(w, id);
  return data(await call(w, mover, 'match_pick', { matchId: id, pickIndex, slot })).state;
}

/** Slots that play the whole match, computed by the engine alone. */
async function plannedMatch(w: World, id: string, seed: number) {
  const row = await rowOf(w, id);
  const cfg = onlineConfigOf({ seed: row.seed, players: row.setups });
  return { cfg, played: playMatch(cfg, randomPicker(seedRng(seed, 3))) };
}

/** Plays the planned picks through the handlers up to `count`. */
async function playUpTo(w: World, id: string, picks: readonly number[], count = picks.length) {
  let state: OnlineMatchState | null = null;
  for (const slot of picks.slice(0, count)) state = await pick(w, id, slot);
  return state;
}

/** Everything that a booking could change, for both players. */
async function accounts(w: World) {
  const of = async (user: string) => ({
    profile: await w.store.getProfile(user),
    cards: await w.store.getCards(user),
    packs: await w.store.listPacks(user),
  });
  return [await of(A), await of(B)] as const;
}

async function profile(w: World, user: string) {
  const p = await w.store.getProfile(user);
  if (p === null) throw new Error('no profile');
  return p;
}

async function matchPacks(w: World, user: string) {
  return (await w.store.listPacks(user)).filter((p) => p.kind === 'match');
}

// ---------------------------------------------------------------------------
// Invitations
// ---------------------------------------------------------------------------

describe('invitations', () => {
  it('creates a link for anybody and a challenge for a friend', async () => {
    const w = await world();
    const link = data(await call(w, A, 'invite_create', V)).invite;
    expect(link).toMatchObject({ hostId: A, hostName: 'Alice', toId: null, toName: null });
    expect(link.expiresMs).toBe(INVITE_LINK_TTL_MS);
    const challenge = data(await call(w, A, 'invite_create', { ...V, friendId: B })).invite;
    expect(challenge).toMatchObject({ toId: B, toName: 'Bob', expiresMs: CHALLENGE_TTL_MS });
    // The older one is replaced.
    expect(code(await call(w, C, 'invite_accept', { ...V, code: link.code }))).toBe(
      'invite_not_found',
    );
  });

  it('rejects strangers, a missing name, an old client and a running match', async () => {
    const w = await world();
    expect(code(await call(w, A, 'invite_create', { ...V, friendId: C }))).toBe('player_not_found');
    expect(code(await call(w, A, 'invite_create', { ...V, friendId: A }))).toBe('player_not_found');
    expect(code(await call(w, A, 'invite_create', { engineVersion: OLD }))).toBe('engine_mismatch');
    w.store.addUser('nameless');
    expect(code(await call(w, 'nameless', 'invite_create', V))).toBe('username_missing');
    expect(code(await call(w, 'nobody', 'invite_create', V))).toBe('unauthorized');
    await startMatch(w);
    expect(code(await call(w, A, 'invite_create', V))).toBe('match_pending');
  });

  it('tries another code when one is in use, but not forever', async () => {
    const w = await world();
    let calls = 0;
    const busy = (failures: number): ServerStore => ({
      ...w.store,
      createInvite: (user, input) =>
        ++calls <= failures
          ? Promise.resolve({ ok: false, code: 'stale' })
          : w.store.createInvite(user, input),
    });
    expect((await call(w, A, 'invite_create', V, busy(2))).ok).toBe(true);
    expect(calls).toBe(3);
    calls = 0;
    expect(code(await call(w, A, 'invite_create', V, busy(1000)))).toBe('internal');
    expect(calls).toBeLessThan(10);
  });

  it('can be withdrawn by the host and declined by the friend only', async () => {
    const w = await world();
    for (const user of [A, B]) {
      const { invite } = data(await call(w, A, 'invite_create', { ...V, friendId: B }));
      const inviteId = invite.id;
      expect(code(await call(w, C, 'invite_cancel', { inviteId }))).toBe('invite_not_found');
      expect(data(await call(w, user, 'invite_cancel', { inviteId }))).toEqual({ inviteId });
      expect(code(await call(w, user, 'invite_cancel', { inviteId }))).toBe('invite_not_found');
      expect(code(await call(w, B, 'invite_accept', { ...V, code: invite.code }))).toBe(
        'invite_not_found',
      );
    }
  });

  it('accepting creates a friendly match with the host as player A', async () => {
    const w = await world();
    const { invite } = data(await call(w, A, 'invite_create', { ...V, friendId: B }));
    const { matchId } = data(await call(w, B, 'invite_accept', { ...V, code: invite.code }));
    expect(await rowOf(w, matchId)).toMatchObject({
      kind: 'friendly',
      player_a: A,
      player_b: B,
      engine_version: ENGINE_VERSION,
      picks: [],
      result: 'pending',
      missed: [0, 0],
      deadline_ms: MATCH_START_MS + TURN_MS,
      draft_ms: 0,
      bookings: null,
    });
    // Used up.
    expect(code(await call(w, C, 'invite_accept', { ...V, code: invite.code }))).toBe(
      'invite_not_found',
    );
  });

  it('reports why an invitation cannot be accepted', async () => {
    const w = await world();
    const accept = async (user: string, c: string) =>
      code(await call(w, user, 'invite_accept', { ...V, code: c }));
    const challenge = data(await call(w, A, 'invite_create', { ...V, friendId: B })).invite;
    expect(await accept(A, challenge.code)).toBe('invite_self');
    expect(await accept(C, challenge.code)).toBe('invite_not_found');
    expect(await accept(B, 'ZZZZZZZZ')).toBe('invite_not_found');
    expect(
      code(await call(w, B, 'invite_accept', { engineVersion: OLD, code: challenge.code })),
    ).toBe('engine_mismatch');

    data(await call(w, B, 'create_match', { ...V, botLevel: 'easy' }));
    expect(await accept(B, challenge.code)).toBe('match_pending');

    w.clock.ms += CHALLENGE_TTL_MS;
    expect(await accept(B, challenge.code)).toBe('invite_not_found');
  });

  it('two players accepting one link at the same time: one match', async () => {
    const w = await world();
    const { invite } = data(await call(w, A, 'invite_create', V));
    const answers = await Promise.all(
      [B, C].map((u) => call(w, u, 'invite_accept', { ...V, code: invite.code })),
    );
    expect(answers.map((r) => r.ok)).toEqual([true, false]);
    expect(await w.store.getOpenOnlineMatch(C)).toBeNull();
  });
});

// ---------------------------------------------------------------------------
// Matchmaking
// ---------------------------------------------------------------------------

describe('matchmaking', () => {
  it('matches two waiting players; the one who waited longer is player A', async () => {
    const w = await world();
    expect(data(await call(w, A, 'queue_poll', V))).toEqual({ state: 'waiting', waitedMs: 0 });
    w.clock.ms += QUEUE_POLL_MS;
    expect(data(await call(w, A, 'queue_poll', V))).toEqual({
      state: 'waiting',
      waitedMs: QUEUE_POLL_MS,
    });
    const b = data(await call(w, B, 'queue_poll', V));
    expect(b.state).toBe('matched');
    expect(data(await call(w, A, 'queue_poll', V))).toEqual(b);
    const row = await w.store.getOpenOnlineMatch(B);
    expect(row).toMatchObject({ kind: 'ranked', player_a: A, player_b: B });
    // Both have left the queue.
    expect(data(await call(w, C, 'queue_poll', V)).state).toBe('waiting');
  });

  it('widens the Elo window with the time of the longer waiting player', async () => {
    const w = await world();
    w.store.patchProfile(B, { elo: 1000 + QUEUE_WINDOW + QUEUE_WINDOW_STEP });
    w.store.patchProfile(A, { elo: 1000 });
    data(await call(w, A, 'queue_poll', V));
    expect(data(await call(w, B, 'queue_poll', V)).state).toBe('waiting');
    w.clock.ms += QUEUE_STEP_MS - 1;
    expect(data(await call(w, A, 'queue_poll', V)).state).toBe('waiting');
    w.clock.ms += 1;
    expect(data(await call(w, B, 'queue_poll', V)).state).toBe('matched');
  });

  it('ignores players who have stopped asking', async () => {
    const w = await world();
    data(await call(w, A, 'queue_poll', V));
    w.clock.ms += QUEUE_SEEN_MS + 1;
    expect(data(await call(w, B, 'queue_poll', V)).state).toBe('waiting');
  });

  it('gives a bot of the nearest level after the waiting time', async () => {
    const w = await world();
    w.store.patchProfile(A, { elo: 1240 });
    for (let t = 0; t < QUEUE_BOT_AFTER_MS; t += QUEUE_POLL_MS) {
      expect(data(await call(w, A, 'queue_poll', V)).state).toBe('waiting');
      w.clock.ms += QUEUE_POLL_MS;
    }
    const r = data(await call(w, A, 'queue_poll', V));
    if (r.state !== 'bot') throw new Error(r.state);
    expect(r.ticket.botLevel).toBe('hard');
    expect((await w.store.getPendingMatch(A))?.id).toBe(r.ticket.matchId);
    // Nobody finds the player in the queue any more, and searching needs the match finished.
    expect(data(await call(w, B, 'queue_poll', V)).state).toBe('waiting');
    expect(code(await call(w, A, 'queue_poll', V))).toBe('match_pending');
  });

  it('prefers a match that came up while leaving the queue for the bot', async () => {
    const w = await world();
    const late: ServerStore = {
      ...w.store,
      queuePoll: () =>
        Promise.resolve({ ok: true, value: { matchId: null, waitedMs: QUEUE_BOT_AFTER_MS } }),
      queueLeave: () => Promise.resolve({ ok: true, value: { matchId: UNKNOWN_ID } }),
    };
    expect(data(await call(w, A, 'queue_poll', V, late))).toEqual({
      state: 'matched',
      matchId: UNKNOWN_ID,
    });

    // The invitation of the player is accepted just before the bot match is created.
    const { invite } = data(await call(w, A, 'invite_create', V));
    const invited: ServerStore = {
      ...late,
      queueLeave: () => Promise.resolve({ ok: true, value: { matchId: null } }),
      createMatch: async (...args) => {
        data(await call(w, B, 'invite_accept', { ...V, code: invite.code }));
        return w.store.createMatch(...args);
      },
    };
    const r = data(await call(w, A, 'queue_poll', V, invited));
    expect(r).toEqual({ state: 'matched', matchId: (await w.store.getOpenOnlineMatch(A))?.id });
    expect(await w.store.getPendingMatch(A)).toBeNull();
  });

  it('leaving stops the search or reports the match that is on', async () => {
    const w = await world();
    data(await call(w, A, 'queue_poll', V));
    expect(data(await call(w, A, 'queue_leave', {}))).toEqual({ matchId: null });
    expect(data(await call(w, B, 'queue_poll', V)).state).toBe('waiting');
    const r = data(await call(w, A, 'queue_poll', V));
    if (r.state !== 'matched') throw new Error(r.state);
    expect(data(await call(w, B, 'queue_leave', {}))).toEqual({ matchId: r.matchId });
    expect(code(await call(w, 'nobody', 'queue_leave', {}))).toBe('unauthorized');
  });

  it('needs the current engine and a name', async () => {
    const w = await world();
    expect(code(await call(w, A, 'queue_poll', { engineVersion: OLD }))).toBe('engine_mismatch');
    w.store.addUser('nameless');
    expect(code(await call(w, 'nameless', 'queue_poll', V))).toBe('username_missing');
    expect(code(await call(w, 'nobody', 'queue_poll', V))).toBe('unauthorized');
  });

  it('botLevelForElo: nearest level, the weaker one if equally near', () => {
    for (const [level, { elo }] of Object.entries(BOT_LEVELS))
      expect(botLevelForElo(elo)).toBe(level);
    expect(botLevelForElo(0)).toBe('easy');
    expect(botLevelForElo(900)).toBe('easy');
    expect(botLevelForElo(901)).toBe('medium');
    expect(botLevelForElo(1125)).toBe('medium');
    expect(botLevelForElo(9999)).toBe('master');
  });
});

// ---------------------------------------------------------------------------
// Running match
// ---------------------------------------------------------------------------

describe('match_pick', () => {
  it('appends the pick of the player whose turn it is and restarts the clock', async () => {
    const w = await world();
    const id = await startMatch(w);
    w.clock.ms += 3000;
    const state = await pick(w, id, 2);
    expect(state).toEqual({
      picks: [2],
      result: 'pending',
      missed: [0, 0],
      deadlineMs: TURN_MS,
      draftMs: -3000,
    });
  });

  it('answers a repeated pick with the current state and changes nothing', async () => {
    const w = await world();
    const id = await startMatch(w);
    const { mover, waiter } = await turn(w, id);
    await pick(w, id, 1);
    await pick(w, id, 1);
    const before = await rowOf(w, id);
    const again = { matchId: id, pickIndex: 0, slot: 1 };
    expect(data(await call(w, mover, 'match_pick', again)).state.picks).toEqual([1, 1]);
    expect(code(await call(w, waiter, 'match_pick', again))).toBe('not_your_turn');
    expect(code(await call(w, mover, 'match_pick', { ...again, slot: 0 }))).toBe('not_your_turn');
    expect(await rowOf(w, id)).toEqual(before);
  });

  it('rejects the wrong player, a wrong index and a slot that is not on offer', async () => {
    const w = await world();
    const id = await startMatch(w);
    const { mover, waiter } = await turn(w, id);
    const due = { matchId: id, pickIndex: 0, slot: 0 };
    expect(code(await call(w, waiter, 'match_pick', due))).toBe('not_your_turn');
    expect(code(await call(w, mover, 'match_pick', { ...due, pickIndex: 1 }))).toBe(
      'not_your_turn',
    );
    expect(code(await call(w, mover, 'match_pick', { ...due, slot: 3 }))).toBe('bad_slot');
    expect(code(await call(w, mover, 'match_pick', { ...due, matchId: UNKNOWN_ID }))).toBe(
      'match_not_found',
    );
    expect((await rowOf(w, id)).picks).toEqual([]);
  });

  it('starts the clock after the battle, but lets a fast player pick earlier', async () => {
    const w = await world();
    const id = await startMatch(w);
    const state = await playUpTo(w, id, [0, 0, 0, 0, 0, 0]);
    const row = await rowOf(w, id);
    const cfg = onlineConfigOf({ seed: row.seed, players: row.setups });
    const ticks = replayOnline(cfg, row.picks).battleTicks as number;
    expect(state?.draftMs).toBe(battleDisplayMs(ticks));
    expect(state?.deadlineMs).toBe(battleDisplayMs(ticks) + TURN_MS);

    w.clock.ms += 1000;
    const early = await pick(w, id);
    expect(early.picks).toHaveLength(7);
    expect(early.draftMs).toBe(battleDisplayMs(ticks) - 1000);
    expect(early.deadlineMs).toBe(battleDisplayMs(ticks) - 1000 + TURN_MS);
  });

  it('accepts a late pick that nobody has claimed yet', async () => {
    const w = await world();
    const id = await startMatch(w);
    w.clock.ms += MATCH_START_MS + TURN_MS + 5000;
    expect((await pick(w, id)).picks).toEqual([0]);
  });

  it('only knows its own match', async () => {
    const w = await world();
    const id = await startMatch(w);
    const before = await rowOf(w, id);
    w.clock.ms += 10 * STALE_MATCH_MS;
    const at = { matchId: id, pickIndex: 0 };
    expect(code(await call(w, C, 'match_pick', { ...at, slot: 0 }))).toBe('match_not_found');
    expect(code(await call(w, C, 'match_timeout', at))).toBe('match_not_found');
    expect(code(await call(w, C, 'match_forfeit', { matchId: id }))).toBe('match_not_found');
    expect(code(await call(w, C, 'report_match', { matchId: id, picks: [] }))).toBe(
      'match_not_found',
    );
    expect(await rowOf(w, id)).toMatchObject({ picks: before.picks, result: 'pending' });
  });
});

// Tests of whole matches have their own time limit: the server replays the match for every pick.
describe('whole matches', () => {
  it('end with the winner and hash of the engine and book both sides once', async () => {
    const seen = new Set<string>();
    for (let seed = 1; seed <= 6; seed++) {
      const w = await world(seed);
      w.store.patchProfile(A, { elo: 1190, games_played: 50 });
      w.store.patchProfile(B, { elo: 1150 });
      const id = await startMatch(w);
      const { cfg, played } = await plannedMatch(w, id, seed);
      const last = played.picks.length - 1;
      await playUpTo(w, id, played.picks, last);
      const mover = (await turn(w, id)).mover;
      const state = await pick(w, id, played.picks[last]);

      const result = onlineResultOf(played.winner!);
      seen.add(result);
      expect(state).toMatchObject({ picks: played.picks, result, deadlineMs: null });
      expect(hashState(replayOnline(cfg, state.picks).state)).toBe(hashState(played));

      const scoreA = result === 'draw' ? 0.5 : result === 'a_won' ? 1 : 0;
      const delta = [
        eloChange({ elo: 1190, opponentElo: 1150, score: scoreA, gamesPlayed: 50, vsBot: false }),
        eloChange({
          elo: 1150,
          opponentElo: 1190,
          score: (1 - scoreA) as 0 | 0.5 | 1,
          gamesPlayed: 0,
          vsBot: false,
        }),
      ] as const;
      const winner = played.winner;
      for (const side of [0, 1] as const) {
        const user = idOf(side);
        const p = await profile(w, user);
        const startElo = side === 0 ? 1190 : 1150;
        const gold = winner === side ? 0 : LOSS_GOLD;
        const packs = await matchPacks(w, user);
        expect(p).toMatchObject({
          elo: startElo + delta[side],
          gold,
          games_played: side === 0 ? 51 : 1,
        });
        expect(p.highest_arena).toBe(Math.max(1, arenaForElo(p.elo)));
        expect(packs.map((k) => k.match_id)).toEqual(winner === side ? [id] : []);
        expect(data(await call(w, user, 'report_match', { matchId: id, picks: [] }))).toEqual({
          outcome: winner === 'draw' ? 'draw' : winner === side ? 'win' : 'loss',
          eloDelta: delta[side],
          elo: p.elo,
          highestArena: p.highest_arena,
          arenaUnlocked: p.highest_arena > 1,
          gold,
          packId: packs[0]?.id ?? null,
          repeated: true,
        });
      }

      // Nothing after the end books again.
      const before = await accounts(w);
      const repeat = { matchId: id, pickIndex: last, slot: played.picks[last]! };
      expect(data(await call(w, mover, 'match_pick', repeat)).state.result).toBe(result);
      expect(code(await call(w, mover, 'match_pick', { ...repeat, pickIndex: last + 1 }))).toBe(
        'match_over',
      );
      expect(data(await call(w, A, 'match_forfeit', { matchId: id })).state.result).toBe(result);
      expect(
        data(await call(w, B, 'match_timeout', { matchId: id, pickIndex: last + 1 })).state.result,
      ).toBe(result);
      expect(await accounts(w)).toEqual(before);
      // Both are free for the next match.
      expect(data(await call(w, A, 'queue_poll', V)).state).toBe('waiting');
    }
    expect(seen.has('a_won') && seen.has('b_won')).toBe(true);
  }, 120_000);

  it('a friendly match changes no profile, however it ends', async () => {
    for (const end of ['played', 'forfeit', 'timeout'] as const) {
      const w = await world(3);
      const before = await accounts(w);
      const id = await startMatch(w, 'friendly');
      if (end === 'played') {
        await playUpTo(w, id, (await plannedMatch(w, id, 3)).played.picks);
      } else if (end === 'forfeit') {
        data(await call(w, A, 'match_forfeit', { matchId: id }));
      } else {
        w.clock.ms += 2 * STALE_MATCH_MS;
        data(await call(w, A, 'match_timeout', { matchId: id, pickIndex: 0 }));
      }
      const row = await rowOf(w, id);
      expect(row.result).not.toBe('pending');
      expect(row.bookings).toBeNull();
      expect(await accounts(w)).toEqual(before);
      for (const user of [A, B]) {
        expect(data(await call(w, user, 'report_match', { matchId: id, picks: [] }))).toMatchObject(
          {
            eloDelta: 0,
            gold: 0,
            packId: null,
            arenaUnlocked: false,
          },
        );
      }
    }
  });
});

describe('match_timeout', () => {
  it('waits for the server clock', async () => {
    const w = await world();
    const id = await startMatch(w);
    const at = { matchId: id, pickIndex: 0 };
    w.clock.ms += MATCH_START_MS + TURN_MS;
    expect(code(await call(w, A, 'match_timeout', at))).toBe('too_early');
    expect(code(await call(w, A, 'match_timeout', { ...at, pickIndex: 1 }))).toBe('not_your_turn');
    w.clock.ms += 1;
    expect(data(await call(w, A, 'match_timeout', at)).state.picks).toHaveLength(1);
  });

  it('plays for the late player, whoever claims it, and counts the miss', async () => {
    for (const claimer of [A, B]) {
      const w = await world();
      const id = await startMatch(w);
      const { side } = await turn(w, id);
      w.clock.ms += MATCH_START_MS + TURN_MS + 1;
      const at = { matchId: id, pickIndex: 0 };
      const { state } = data(await call(w, claimer, 'match_timeout', at));
      expect(state.picks).toHaveLength(1);
      expect(state.missed[side]).toBe(1);
      expect(state.missed[side === 0 ? 1 : 0]).toBe(0);
      expect(state.deadlineMs).toBe(TURN_MS);
      // Claimed again: the pick has been made.
      expect(data(await call(w, claimer, 'match_timeout', at)).state).toEqual(state);
    }
  });

  it('an own pick resets the counter, a second miss in a row gives up without gold', async () => {
    const w = await world();
    const id = await startMatch(w);
    const { side: late } = await turn(w, id);
    const other: PlayerIndex = late === 0 ? 1 : 0;
    /** Lets the player `late` miss his next pick; the other one always picks. */
    const miss = async (): Promise<OnlineMatchState> => {
      while ((await turn(w, id)).side !== late) await pick(w, id);
      const { row, pickIndex } = await turn(w, id);
      w.clock.ms += (row.deadline_ms as number) + 1;
      return data(await call(w, idOf(other), 'match_timeout', { matchId: id, pickIndex })).state;
    };
    expect((await miss()).missed[late]).toBe(1);
    while ((await turn(w, id)).side !== late) await pick(w, id);
    expect((await pick(w, id)).missed[late]).toBe(0);

    expect((await miss()).missed[late]).toBe(1);
    const picks = (await rowOf(w, id)).picks.length;
    const end = await miss();
    expect(end.result).toBe(late === 0 ? 'b_won' : 'a_won');
    expect(end.missed[late]).toBe(2);
    expect(end.picks.length).toBeGreaterThanOrEqual(picks);
    expect(await profile(w, idOf(late))).toMatchObject({ gold: 0, games_played: 1 });
    expect((await profile(w, idOf(late))).elo).toBeLessThan((await profile(w, idOf(other))).elo);
    expect(await matchPacks(w, idOf(other))).toHaveLength(1);
  });

  it('ends a match that both have left: the player whose pick is due gives up', async () => {
    const w = await world();
    const id = await startMatch(w);
    const { side, mover } = await turn(w, id);
    w.clock.ms += MATCH_START_MS + TURN_MS + STALE_MATCH_MS;
    const at = { matchId: id, pickIndex: 0 };
    // Exactly at the limit it is still an ordinary miss (checked on a second world below).
    const copy = await world();
    const copyId = await startMatch(copy);
    copy.clock.ms = w.clock.ms;
    expect(
      data(await call(copy, A, 'match_timeout', { ...at, matchId: copyId })).state.result,
    ).toBe('pending');

    w.clock.ms += 1;
    const { state } = data(await call(w, mover, 'match_timeout', at));
    expect(state).toMatchObject({ picks: [], result: side === 0 ? 'b_won' : 'a_won' });
    expect(await profile(w, mover)).toMatchObject({ gold: 0, games_played: 1 });
  });

  it('books a match whose last pick was played by the server', async () => {
    const w = await world(2);
    const id = await startMatch(w);
    const { played } = await plannedMatch(w, id, 2);
    const last = played.picks.length - 1;
    await playUpTo(w, id, played.picks, last);
    const { row, pickIndex } = await turn(w, id);
    w.clock.ms += (row.deadline_ms as number) + 1;
    const env = { ...w.env, randInt: () => played.picks[last]! };
    const at = { matchId: id, pickIndex };
    const { state } = data(await call({ ...w, env }, A, 'match_timeout', at));
    expect(state).toMatchObject({ picks: played.picks, result: onlineResultOf(played.winner!) });
    expect((await profile(w, A)).games_played).toBe(1);
  }, 120_000);
});

describe('match_forfeit', () => {
  it('gives the winner a pack only after a whole round, the Elo always', async () => {
    const picksPerRound = 6;
    for (const count of [0, picksPerRound - 1, picksPerRound, picksPerRound + 1]) {
      const w = await world();
      const id = await startMatch(w);
      await playUpTo(w, id, Array<number>(count).fill(0));
      data(await call(w, B, 'match_forfeit', { matchId: id }));
      const packs = await matchPacks(w, A);
      const report = data(await call(w, A, 'report_match', { matchId: id, picks: [] }));
      expect(report.outcome).toBe('win');
      expect(report.eloDelta).toBeGreaterThan(0);
      expect(report.packId).toBe(packs[0]?.id ?? null);
      if (count < picksPerRound) {
        expect(packs).toEqual([]);
        expect(report.noReward).toBe('early_end');
      } else {
        expect(packs).toHaveLength(1);
        expect(report).not.toHaveProperty('noReward');
      }
      // The one who gave up is not told about a pack he could not have got.
      expect(data(await call(w, B, 'report_match', { matchId: id, picks: [] }))).not.toHaveProperty(
        'noReward',
      );
    }
  });

  it('two accounts that take turns in giving up earn no packs, and soon no Elo', async () => {
    const w = await world();
    const elo: number[] = [];
    for (let i = 0; i < PAIR_DAILY_MATCHES + 3; i++) {
      const id = await startMatch(w);
      data(await call(w, i % 2 === 0 ? A : B, 'match_forfeit', { matchId: id }));
      elo.push((await profile(w, A)).elo);
    }
    expect([...(await matchPacks(w, A)), ...(await matchPacks(w, B))]).toEqual([]);
    expect(new Set(elo.slice(PAIR_DAILY_MATCHES - 1)).size).toBe(1);
    expect(elo[PAIR_DAILY_MATCHES - 2]).not.toBe(elo[PAIR_DAILY_MATCHES - 1]);
    expect((await profile(w, A)).games_played).toBe(PAIR_DAILY_MATCHES + 3);
  });

  it('both are told about the limit of the pair', async () => {
    const w = await world();
    const rematch = () => {
      // Many wins in a row would take the two out of each other's reach in the queue.
      for (const user of [A, B]) w.store.patchProfile(user, { elo: 1000 });
      return startMatch(w);
    };
    for (let i = 0; i < PAIR_DAILY_MATCHES; i++) {
      data(await call(w, B, 'match_forfeit', { matchId: await rematch() }));
    }
    const id = await rematch();
    await playUpTo(w, id, [0, 0, 0, 0, 0, 0]);
    data(await call(w, B, 'match_forfeit', { matchId: id }));
    for (const user of [A, B]) {
      expect(data(await call(w, user, 'report_match', { matchId: id, picks: [] }))).toMatchObject({
        eloDelta: 0,
        packId: null,
        noReward: 'pair_limit',
      });
    }
  });

  it('the other player wins, out of turn as well', async () => {
    for (const quitter of [0, 1] as const) {
      const w = await world();
      const id = await startMatch(w);
      await pick(w, id);
      const { state } = data(await call(w, idOf(quitter), 'match_forfeit', { matchId: id }));
      expect(state).toMatchObject({
        picks: [0],
        result: quitter === 0 ? 'b_won' : 'a_won',
        deadlineMs: null,
      });
      const winner = idOf(quitter === 0 ? 1 : 0);
      expect(await profile(w, idOf(quitter))).toMatchObject({ gold: 0, games_played: 1 });
      expect(await profile(w, winner)).toMatchObject({ gold: 0, games_played: 1 });
      // Not even one round was played.
      expect(await matchPacks(w, winner)).toHaveLength(0);
      expect(await matchPacks(w, idOf(quitter))).toHaveLength(0);
      // The winner gives up late: still the winner.
      const late = data(await call(w, winner, 'match_forfeit', { matchId: id }));
      expect(late.state.result).toBe(state.result);
    }
  });
});

// ---------------------------------------------------------------------------
// Bot matches and other engine versions
// ---------------------------------------------------------------------------

describe('one open match per player', () => {
  it('create_match needs the online match finished', async () => {
    const w = await world();
    const id = await startMatch(w);
    const request = { ...V, botLevel: 'easy' } as const;
    expect(code(await call(w, B, 'create_match', request))).toBe('match_pending');
    expect(code(await call(w, A, 'create_match', { ...request, pending: 'forfeit' }))).toBe(
      'match_pending',
    );
    expect(code(await call(w, A, 'report_match', { matchId: id, picks: [] }))).toBe(
      'match_rejected',
    );
    data(await call(w, A, 'match_forfeit', { matchId: id }));
    expect(data(await call(w, A, 'create_match', request)).resumed).toBe(false);
  });

  it('create_match loses the race against a new online match', async () => {
    const w = await world();
    const store: ServerStore = {
      ...w.store,
      createMatch: async (...args) => {
        await startMatch(w);
        return w.store.createMatch(...args);
      },
    };
    const request = { ...V, botLevel: 'easy' } as const;
    expect(code(await call(w, A, 'create_match', request, store))).toBe('match_pending');
  });

  it('starting a bot match leaves the queue and withdraws the invitation', async () => {
    const w = await world();
    const { invite } = data(await call(w, A, 'invite_create', V));
    data(await call(w, A, 'queue_poll', V));
    data(await call(w, A, 'create_match', { ...V, botLevel: 'easy' }));
    expect(data(await call(w, B, 'queue_poll', V)).state).toBe('waiting');
    expect(code(await call(w, B, 'invite_accept', { ...V, code: invite.code }))).toBe(
      'invite_not_found',
    );
  });
});

describe('a match that both players have left', () => {
  /** A ranked match in round 2 in which nobody has played for so long that both must be away. */
  async function leftMatch() {
    const w = await world();
    const id = await startMatch(w);
    await playUpTo(w, id, [0, 0, 0, 0, 0, 0, 0]);
    const before = await turn(w, id);
    w.clock.ms += (before.row.deadline_ms as number) + STALE_MATCH_MS + 1;
    return { w, id, ...before };
  }

  it('ends when either of them starts something new: who was due gives up', async () => {
    const starts = [
      (w: World, user: string) => call(w, user, 'create_match', { ...V, botLevel: 'easy' }),
      (w: World, user: string) => call(w, user, 'invite_create', V),
      (w: World, user: string) => call(w, user, 'queue_poll', V),
    ];
    for (const start of starts) {
      for (const who of ['mover', 'waiter'] as const) {
        const left = await leftMatch();
        const { w, id, side } = left;
        const r = await start(w, left[who]);
        expect(r.ok, JSON.stringify(r)).toBe(true);
        const row = await rowOf(w, id);
        expect(row.result).toBe(side === 0 ? 'b_won' : 'a_won');
        expect(row.missed[side]).toBe(1);
        expect(row.bookings?.[side]).toMatchObject({ gold: 0, packId: null });
        expect(await matchPacks(w, left.waiter)).toHaveLength(1);
        expect(await matchPacks(w, left.mover)).toHaveLength(0);
      }
    }
  });

  it('is booked once, also when both return at the same time', async () => {
    const { w, id, mover, waiter } = await leftMatch();
    const [a, b] = await Promise.all([
      call(w, mover, 'queue_poll', V),
      call(w, waiter, 'queue_poll', V),
    ]);
    expect([a.ok, b.ok]).toEqual([true, true]);
    expect((await rowOf(w, id)).result).not.toBe('pending');
    expect(await matchPacks(w, waiter)).toHaveLength(1);
    expect((await profile(w, mover)).games_played).toBe(1);
    expect((await profile(w, waiter)).games_played).toBe(1);
  });

  it('goes on if somebody has come back in the meantime', async () => {
    const { w, id, mover, waiter } = await leftMatch();
    // The other request changes the match between the reading and the decision.
    const raced: ServerStore = {
      ...w.store,
      finishOnline: async () => {
        w.clock.ms -= STALE_MATCH_MS;
        await pick(w, id);
        return { ok: false, code: 'stale' };
      },
    };
    expect(code(await call(w, waiter, 'invite_create', V, raced))).toBe('match_pending');
    expect((await rowOf(w, id)).result).toBe('pending');
    expect(mover).not.toBe(waiter);
  });

  it('stays open as long as the pick is only a little late', async () => {
    const w = await world();
    const id = await startMatch(w);
    w.clock.ms += MATCH_START_MS + TURN_MS + STALE_MATCH_MS;
    expect(code(await call(w, A, 'invite_create', V))).toBe('match_pending');
    expect((await rowOf(w, id)).result).toBe('pending');
  });
});

describe('a match of another engine version', () => {
  it('is closed without booking by the first pick or claim', async () => {
    for (const action of ['match_pick', 'match_timeout', 'match_forfeit'] as const) {
      const w = await world();
      const before = await accounts(w);
      const id = await startOldMatch(w);
      const request = { matchId: id, pickIndex: 0, slot: 0 };
      expect(code(await call(w, A, action, request))).toBe('engine_mismatch');
      expect(await rowOf(w, id)).toMatchObject({ result: 'abandoned', bookings: null });
      expect(await accounts(w)).toEqual(before);
      expect(code(await call(w, B, 'match_pick', request))).toBe('match_over');
      expect(data(await call(w, B, 'match_forfeit', request)).state.result).toBe('abandoned');
      const report = await call(w, B, 'report_match', { matchId: id, picks: [] });
      expect(report).toEqual({
        ok: false,
        error: { code: 'match_rejected', detail: 'abandoned' },
      });
    }
  });

  it('does not block new matches', async () => {
    const start = {
      queue_poll: (w: World) => call(w, A, 'queue_poll', V),
      invite_create: (w: World) => call(w, A, 'invite_create', V),
      create_match: (w: World) => call(w, A, 'create_match', { ...V, botLevel: 'easy' }),
    };
    for (const run of Object.values(start)) {
      const w = await world();
      const id = await startOldMatch(w);
      expect((await run(w)).ok).toBe(true);
      expect((await rowOf(w, id)).result).toBe('abandoned');
    }
    const w = await world();
    const id = await startOldMatch(w);
    const { invite } = data(await call(w, C, 'invite_create', V));
    expect((await call(w, A, 'invite_accept', { ...V, code: invite.code })).ok).toBe(true);
    expect((await rowOf(w, id)).result).toBe('abandoned');
  });
});

// ---------------------------------------------------------------------------
// Simultaneous calls. The memory store hands over between its calls, so calls started
// together read the same state and compete for the change.
// ---------------------------------------------------------------------------

describe('simultaneous calls', () => {
  it('pick against timeout: exactly one of them plays', async () => {
    for (const order of ['pick', 'timeout'] as const) {
      const w = await world();
      const id = await startMatch(w);
      const { side, mover, waiter } = await turn(w, id);
      w.clock.ms += MATCH_START_MS + TURN_MS + 1;
      const env = { ...w.env, randInt: () => 1 };
      const at = { matchId: id, pickIndex: 0 };
      const doPick = () => call(w, mover, 'match_pick', { ...at, slot: 0 });
      const doTimeout = () => call({ ...w, env }, waiter, 'match_timeout', at);
      const row = async () => rowOf(w, id);
      if (order === 'pick') {
        const [p, t] = await Promise.all([doPick(), doTimeout()]);
        expect(data(p).state.picks).toEqual([0]);
        expect(data(t).state.picks).toEqual([0]);
        expect((await row()).missed).toEqual([0, 0]);
      } else {
        const [t, p] = await Promise.all([doTimeout(), doPick()]);
        expect(data(t).state.picks).toEqual([1]);
        expect(code(p)).toBe('not_your_turn');
        expect((await row()).missed[side]).toBe(1);
      }
      expect((await row()).picks).toHaveLength(1);
    }
  });

  it('two timeouts count as one miss', async () => {
    const w = await world();
    const id = await startMatch(w);
    const { side } = await turn(w, id);
    w.clock.ms += MATCH_START_MS + TURN_MS + 1;
    const at = { matchId: id, pickIndex: 0 };
    const answers = await Promise.all([A, B].map((u) => call(w, u, 'match_timeout', at)));
    expect(data(answers[0]!)).toEqual(data(answers[1]!));
    const row = await rowOf(w, id);
    expect(row).toMatchObject({ result: 'pending' });
    expect(row.picks).toHaveLength(1);
    expect(row.missed[side]).toBe(1);
  });

  it('forfeit against the last pick: one result, booked once', async () => {
    for (const first of ['pick', 'forfeit'] as const) {
      const w = await world(2);
      const id = await startMatch(w);
      const { played } = await plannedMatch(w, id, 2);
      const last = played.picks.length - 1;
      await playUpTo(w, id, played.picks, last);
      const { mover } = await turn(w, id);
      const calls = {
        pick: () =>
          call(w, mover, 'match_pick', { matchId: id, pickIndex: last, slot: played.picks[last]! }),
        forfeit: () => call(w, A, 'match_forfeit', { matchId: id }),
      };
      const second = first === 'pick' ? 'forfeit' : 'pick';
      const [one, two] = await Promise.all([calls[first](), calls[second]()]);
      const row = await rowOf(w, id);
      const end = data(one).state.result;
      expect(row.result).toBe(end);
      expect(['a_won', 'b_won', 'draw']).toContain(end);
      if (two.ok) expect(two.data.state.result).toBe(end);
      else expect(two.error.code).toBe('match_over');
      expect((await profile(w, A)).games_played).toBe(1);
      expect((await profile(w, B)).games_played).toBe(1);
      const packs = [...(await matchPacks(w, A)), ...(await matchPacks(w, B))];
      expect(packs).toHaveLength(end === 'draw' ? 0 : 1);
    }
  }, 120_000);

  it('gives up with an error when the match never stops changing', async () => {
    const w = await world();
    const id = await startMatch(w);
    const { mover } = await turn(w, id);
    const store: ServerStore = {
      ...w.store,
      appendPick: () => Promise.resolve({ ok: false, code: 'stale' }),
    };
    const at = { matchId: id, pickIndex: 0, slot: 0 };
    expect(code(await call(w, mover, 'match_pick', at, store))).toBe('internal');
  });

  it('random storms of calls always end in one valid, once booked result', async () => {
    for (let seed = 1; seed <= 12; seed++) {
      const w = await world(seed);
      const id = await startMatch(w);
      const rng = seedRng(seed, 9);
      const roll = (n: number): number => nextInt(rng, n);
      let row = await rowOf(w, id);
      for (let step = 0; row.result === 'pending'; step++) {
        expect(step).toBeLessThan(500);
        if (roll(4) === 0) w.clock.ms += roll(40_000);
        const before = row;
        const storm = Array.from({ length: 1 + roll(4) }, () => {
          const user = [A, B, C][roll(20) === 0 ? 2 : roll(2)]!;
          const at = { matchId: id, pickIndex: Math.max(0, before.picks.length + roll(4) - 1) };
          const kind = roll(60);
          if (kind === 0) return call(w, user, 'match_forfeit', { matchId: id });
          if (kind < 15) return call(w, user, 'match_timeout', at);
          return call(w, user, 'match_pick', { ...at, slot: roll(3) });
        });
        for (const r of await Promise.all(storm))
          if (!r.ok) expect(r.error.code).not.toBe('internal');
        row = await rowOf(w, id);
        // Picks are only ever added.
        expect(row.picks.slice(0, before.picks.length)).toEqual(before.picks);
      }

      const cfg = onlineConfigOf({ seed: row.seed, players: row.setups });
      const { state } = replayOnline(cfg, row.picks);
      // Played to the end: the engine's winner. Else somebody gave up or was away.
      if (state.winner !== null) expect(row.result).toBe(onlineResultOf(state.winner));
      else expect(['a_won', 'b_won']).toContain(row.result);

      for (const side of [0, 1] as const) {
        const booking = row.bookings![side];
        const packs = await matchPacks(w, idOf(side));
        const p = await profile(w, idOf(side));
        expect(p.games_played).toBe(1);
        expect(p.gold).toBe(booking.gold);
        expect(packs.map((k) => k.id)).toEqual(booking.packId === null ? [] : [booking.packId]);
        const won = row.result === (side === 0 ? 'a_won' : 'b_won');
        expect(packs).toHaveLength(won && state.rounds.length > 0 ? 1 : 0);
      }
    }
  }, 120_000);
});

// ---------------------------------------------------------------------------
// Raw bodies
// ---------------------------------------------------------------------------

describe('handleApiBody', () => {
  it('runs the online actions from JSON and checks their fields', async () => {
    const w = await world();
    const body = (user: string, b: unknown) => handleApiBody(w.store, w.env, user, b);
    const created = data(
      await body(A, { action: 'invite_create', ...V }),
    ) as ApiResponseOf<'invite_create'>;
    const typed = created.invite.code.toLowerCase().replace(/^(.{4})/, '$1-');
    const accepted = data(
      await body(B, { action: 'invite_accept', ...V, code: typed }),
    ) as ApiResponseOf<'invite_accept'>;
    const { matchId } = accepted;
    expect((await body(A, { action: 'match_forfeit', matchId })).ok).toBe(true);
    expect((await body(A, { action: 'queue_leave' })).ok).toBe(true);
    const bad = { action: 'match_pick', matchId, pickIndex: 0, slot: 3 };
    expect(code(await body(A, bad))).toBe('bad_request');
  });
});
