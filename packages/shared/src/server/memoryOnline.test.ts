import { describe, expect, it } from 'vitest';
import type { PlayerConfig } from '../../../engine/src/index.ts';
import { createMemoryStore, type MemoryStore } from './memoryStore.ts';
import type { AppendPickInput, FinishOnlineInput, SideBooking } from './onlineStore.ts';
import type { StoreResult } from './store.ts';

const A = 'user-a';
const B = 'user-b';
const C = 'user-c';
const NAMELESS = 'user-n';
const RULES = { window: 100, windowStep: 50, stepMs: 5000, seenMs: 7000 };
const NEW = { seed: 42, engineVersion: 5, turnMs: 25_000 };
const PICK: AppendPickInput = {
  expected: 0,
  slot: 1,
  missed: [0, 0],
  draftMs: null,
  turnMs: 17_000,
};
const WON: SideBooking = { eloDelta: 20, arena: 2, gold: 0, withPack: true };
const LOST: SideBooking = { eloDelta: -20, arena: 1, gold: 10, withPack: false };
const FINISH: FinishOnlineInput = {
  expected: 0,
  picks: [0, 1, 2],
  result: 'a_won',
  missed: [0, 1],
  sides: [WON, LOST],
  pairLimit: 100,
};

function value<T>(r: StoreResult<T>): T {
  if (!r.ok) throw new Error(`expected ok, got ${r.code}`);
  return r.value;
}

function code(r: StoreResult<unknown>): string {
  if (r.ok) throw new Error(`expected an error, got ${JSON.stringify(r.value)}`);
  return r.code;
}

async function world() {
  const clock = { ms: 5000 };
  const store = createMemoryStore({ now: () => clock.ms });
  for (const id of [A, B, C, NAMELESS]) store.addUser(id);
  await store.setUsername(A, 'Alice', 1);
  await store.setUsername(B, 'Bob', 1);
  await store.setUsername(C, 'Carol', 1);
  await store.requestFriend(A, 'Bob', 100);
  await store.respondFriend(B, A, true);
  return { store, clock };
}

const invite = (over: object = {}) => ({
  to: null,
  code: 'ABCD2345',
  engineVersion: 5,
  ttlMs: 60_000,
  ...over,
});

async function ranked(store: MemoryStore): Promise<string> {
  value(await store.queuePoll(A, RULES, NEW));
  return value(await store.queuePoll(B, RULES, NEW)).matchId!;
}

async function friendly(store: MemoryStore): Promise<string> {
  value(await store.createInvite(A, invite()));
  return value(await store.acceptInvite(B, 'ABCD2345', NEW)).matchId;
}

describe('appendPick', () => {
  it('counts the time from the later of now and the opening of the draft', async () => {
    const { store, clock } = await world();
    const id = await ranked(store);
    clock.ms += 1000;
    const first = value(await store.appendPick(B, id, { ...PICK, draftMs: 9000 }));
    expect(first).toMatchObject({ picks: [1], draft_ms: 9000, deadline_ms: 26_000 });
    clock.ms += 4000;
    const second = value(await store.appendPick(A, id, { ...PICK, expected: 1, missed: [0, 1] }));
    expect(second).toMatchObject({
      picks: [1, 1],
      missed: [0, 1],
      draft_ms: 5000,
      deadline_ms: 22_000,
    });
    clock.ms += 30_000;
    expect(await store.getOnlineMatch(A, id)).toMatchObject({
      draft_ms: -25_000,
      deadline_ms: -8000,
    });
  });

  it('checks in the order of the contract', async () => {
    const { store } = await world();
    const id = await ranked(store);
    const bad = { ...PICK, slot: 3 };
    expect(code(await store.appendPick(C, id, bad))).toBe('match_not_found');
    expect(code(await store.appendPick(A, 'nope', bad))).toBe('match_not_found');
    expect(code(await store.appendPick(A, id, { ...bad, expected: 1 }))).toBe('stale');
    for (const over of [{ slot: 3 }, { turnMs: 0 }, { draftMs: -1 }, { missed: [0, -1] }]) {
      const input = { ...PICK, ...over } as AppendPickInput;
      expect(code(await store.appendPick(A, id, input))).toBe('bad_request');
    }
    value(await store.finishOnline(A, id, FINISH));
    expect(code(await store.appendPick(A, id, { ...bad, expected: 1 }))).toBe('match_not_pending');
    expect(await store.getOnlineMatch(A, id)).toMatchObject({ picks: [0, 1, 2] });
  });
});

describe('finishOnline', () => {
  it('books both sides exactly once', async () => {
    const { store } = await world();
    store.patchProfile(B, { elo: 5, gold: 7 });
    store.patchProfile(A, { elo: 100 });
    const id = await ranked(store);
    const row = value(await store.finishOnline(B, id, FINISH));
    expect(row).toMatchObject({
      result: 'a_won',
      picks: [0, 1, 2],
      missed: [0, 1],
      deadline_ms: null,
    });
    const packId = (await store.getPackOfMatch(A, id))?.id;
    expect(packId).toBeDefined();
    expect(row.bookings).toEqual([
      { eloDelta: 20, gold: 0, arenaUnlocked: true, packId, pairLimit: false },
      // The Elo never falls below 0.
      { eloDelta: -5, gold: 10, arenaUnlocked: false, packId: null, pairLimit: false },
    ]);
    expect(await store.getProfile(A)).toMatchObject({
      elo: 120,
      highest_arena: 2,
      games_played: 1,
    });
    expect(await store.getProfile(B)).toMatchObject({ elo: 0, gold: 17, games_played: 1 });

    const before = store.snapshot();
    expect(code(await store.finishOnline(A, id, FINISH))).toBe('match_not_pending');
    expect(store.snapshot()).toEqual(before);
    expect(await store.getOpenOnlineMatch(A)).toBeNull();
  });

  it('rejects input that does not fit the match and changes nothing', async () => {
    const { store } = await world();
    const id = await ranked(store);
    const before = store.snapshot();
    expect(code(await store.finishOnline(C, id, FINISH))).toBe('match_not_found');
    expect(code(await store.finishOnline(A, id, { ...FINISH, expected: 1 }))).toBe('stale');
    const bad: Partial<FinishOnlineInput>[] = [
      { sides: null },
      { result: 'abandoned' },
      { result: 'pending' as 'draw' },
      { result: 'b_won' }, // the pack is on the loser's side
      { sides: [{ ...WON, arena: 0 }, LOST] },
      { sides: [WON, { ...LOST, gold: -1 }] },
      { picks: [-1] },
      { pairLimit: -1 },
    ];
    for (const over of bad) {
      expect(code(await store.finishOnline(A, id, { ...FINISH, ...over }))).toBe('bad_request');
    }
    expect(store.snapshot()).toEqual(before);
    expect((await store.getOpenOnlineMatch(B))?.id).toBe(id);
  });

  it('from the limit of the pair on: a game and gold, but no Elo, arena or pack', async () => {
    const { store, clock } = await world();
    const DAY = 86_400_000;
    clock.ms = 5 * DAY - 1000;
    const input = { ...FINISH, pairLimit: 2 };
    const play = async (over: Partial<FinishOnlineInput> = {}) => {
      const id = await ranked(store);
      return value(await store.finishOnline(A, id, { ...input, ...over })).bookings;
    };
    // Friendly and abandoned matches and those against others do not count.
    value(await store.finishOnline(A, await friendly(store), { ...input, sides: null }));
    await play({ result: 'abandoned', sides: null });
    value(await store.queuePoll(A, RULES, NEW));
    const other = value(await store.queuePoll(C, RULES, NEW)).matchId!;
    value(await store.finishOnline(A, other, input));
    for (let i = 0; i < 2; i++) expect((await play())?.[0]).toMatchObject({ pairLimit: false });

    const before = [await store.getProfile(A), await store.getProfile(B)] as const;
    const packs = await store.listPacks(A);
    const high = { ...WON, arena: 5 };
    expect(await play({ sides: [high, LOST] })).toEqual([
      { eloDelta: 0, gold: 0, arenaUnlocked: false, packId: null, pairLimit: true },
      { eloDelta: 0, gold: 10, arenaUnlocked: false, packId: null, pairLimit: true },
    ]);
    const { games_played: gamesA } = before[0]!;
    const { games_played: gamesB, gold } = before[1]!;
    expect(await store.getProfile(A)).toEqual({ ...before[0], games_played: gamesA + 1 });
    expect(await store.getProfile(B)).toEqual({
      ...before[1],
      games_played: gamesB + 1,
      gold: gold + 10,
    });
    expect(await store.listPacks(A)).toEqual(packs);

    clock.ms += 1000; // midnight UTC
    expect((await play())?.[0]).toMatchObject({ eloDelta: 20, pairLimit: false });
  });

  it('a friendly or abandoned match has no bookings', async () => {
    const { store } = await world();
    const id = await friendly(store);
    const before = store.snapshot();
    expect(code(await store.finishOnline(A, id, FINISH))).toBe('bad_request');
    const row = value(await store.finishOnline(A, id, { ...FINISH, sides: null }));
    expect(row.bookings).toBeNull();
    const second = await ranked(store);
    const drop: FinishOnlineInput = { ...FINISH, picks: [], result: 'abandoned', sides: null };
    expect(value(await store.finishOnline(A, second, drop)).bookings).toBeNull();
    expect({ ...store.snapshot(), nextId: 0 }).toEqual({ ...before, nextId: 0 });
  });
});

describe('invitations', () => {
  it('createInvite checks in the order of the contract', async () => {
    const { store, clock } = await world();
    expect(code(await store.createInvite('nobody', invite()))).toBe('not_found');
    expect(code(await store.createInvite(NAMELESS, invite()))).toBe('username_missing');
    value(await store.createInvite(C, invite()));
    expect(code(await store.createInvite(A, invite({ to: C })))).toBe('player_not_found');
    expect(code(await store.createInvite(A, invite({ to: B })))).toBe('stale');
    expect(code(await store.createInvite(A, invite({ code: 'short' })))).toBe('bad_request');
    // An expired code is free again.
    clock.ms += 60_000;
    expect(value(await store.createInvite(A, invite({ to: B })))).toMatchObject({
      hostName: 'Alice',
      toName: 'Bob',
      expiresMs: 60_000,
    });
    // The player's own code is replaced, not in use.
    value(await store.createInvite(A, invite()));
    value(await store.createMatch(A, 'easy', 'goblin-gustav', 1, 5));
    expect(code(await store.createInvite(A, invite({ to: C })))).toBe('match_pending');
  });

  it('a friend request that is still open is no friendship', async () => {
    const { store } = await world();
    value(await store.requestFriend(A, 'Carol', 100));
    expect(code(await store.createInvite(A, invite({ to: C })))).toBe('player_not_found');
  });

  it('acceptInvite checks in the order of the contract', async () => {
    const { store } = await world();
    value(await store.createInvite(A, invite({ to: B })));
    const accept = async (user: string, over = {}) =>
      code(await store.acceptInvite(user, 'ABCD2345', { ...NEW, ...over }));
    expect(await accept('nobody')).toBe('not_found');
    expect(await accept(NAMELESS)).toBe('username_missing');
    expect(await accept(C)).toBe('invite_not_found');
    expect(await accept(A)).toBe('invite_self');
    value(await store.createMatch(B, 'easy', 'goblin-gustav', 1, 5));
    expect(await accept(B, { engineVersion: 6 })).toBe('engine_mismatch');
    expect(await accept(B)).toBe('match_pending');
  });

  it('a match deletes the invitations of both players', async () => {
    const { store } = await world();
    value(await store.createInvite(A, invite()));
    value(await store.createInvite(B, invite({ code: 'BBBB2222' })));
    await ranked(store);
    expect(code(await store.acceptInvite(C, 'ABCD2345', NEW))).toBe('invite_not_found');
    expect(code(await store.acceptInvite(C, 'BBBB2222', NEW))).toBe('invite_not_found');
  });

  it('expired invitations cannot be cancelled', async () => {
    const { store, clock } = await world();
    const { id } = value(await store.createInvite(A, invite()));
    clock.ms += 60_000;
    expect(code(await store.cancelInvite(A, id))).toBe('invite_not_found');
  });
});

describe('queue', () => {
  it('checks in the order of the contract', async () => {
    const { store } = await world();
    const poll = async (user: string) =>
      code(await store.queuePoll(user, { ...RULES, stepMs: 0 }, NEW));
    expect(await poll('nobody')).toBe('not_found');
    expect(await poll(NAMELESS)).toBe('username_missing');
    expect(await poll(A)).toBe('bad_request');
    value(await store.createMatch(A, 'easy', 'goblin-gustav', 1, 5));
    expect(await poll(A)).toBe('match_pending');
  });

  it('takes the longest waiting player and only the same engine version', async () => {
    const { store, clock } = await world();
    value(await store.queuePoll(C, RULES, { ...NEW, engineVersion: 4 }));
    clock.ms += 1;
    // B and A do not fit each other yet, but both fit C later.
    store.patchProfile(A, { elo: 1000 });
    store.patchProfile(B, { elo: 1200 });
    store.patchProfile(C, { elo: 1100 });
    value(await store.queuePoll(B, RULES, NEW));
    clock.ms += 1;
    expect(value(await store.queuePoll(A, RULES, NEW)).matchId).toBeNull();
    value(await store.queueLeave(C));
    const { matchId } = value(await store.queuePoll(C, RULES, NEW));
    expect(await store.getOnlineMatch(C, matchId!)).toMatchObject({ player_a: B, player_b: C });
    // A is still waiting and not in a match.
    expect(value(await store.queueLeave(A)).matchId).toBeNull();
  });

  it('who was away for too long starts waiting again', async () => {
    const { store, clock } = await world();
    value(await store.queuePoll(A, RULES, NEW));
    clock.ms += RULES.seenMs;
    expect(value(await store.queuePoll(A, RULES, NEW)).waitedMs).toBe(RULES.seenMs);
    clock.ms += RULES.seenMs + 1;
    expect(value(await store.queuePoll(A, RULES, NEW)).waitedMs).toBe(0);
  });

  it('takes snapshots of both decks and keeps them', async () => {
    const { store } = await world();
    const card = (await store.getDeck(A))!.cards[0]!;
    store.patchCard(A, card, { level: 3 });
    const id = await ranked(store);
    store.patchCard(A, card, { level: 5 });
    const row = (await store.getOnlineMatch(B, id))!;
    const levels = (s: PlayerConfig) => (s.levels as Record<string, number>)[card];
    expect(row.setups.map(levels)).toEqual([3, 1]);
    // Rows are copies: changing one does not touch the store.
    row.picks.push(1);
    row.setups[0].deck.pop();
    expect((await store.getOnlineMatch(B, id))!.picks).toEqual([]);
    expect((await store.getOnlineMatch(B, id))!.setups[0].deck).toHaveLength(4);
  });
});

describe('together with bot matches', () => {
  it('bot reads do not show online matches, and only one match can be open', async () => {
    const { store } = await world();
    const id = await ranked(store);
    expect(await store.getPendingMatch(A)).toBeNull();
    expect(await store.getMatch(A, id)).toBeNull();
    expect(code(await store.createMatch(A, 'easy', 'goblin-gustav', 1, 5))).toBe('match_pending');
  });

  it('the snapshot leaves the online part out, bookings stay', async () => {
    const { store } = await world();
    const id = await ranked(store);
    value(await store.finishOnline(A, id, FINISH));
    const loaded = createMemoryStore({ data: JSON.parse(JSON.stringify(store.snapshot())) });
    expect(await loaded.getOnlineMatch(A, id)).toBeNull();
    expect(await loaded.getProfile(A)).toEqual(await store.getProfile(A));
    const packs = (await loaded.listPacks(A)).filter((p) => p.kind === 'match');
    expect(packs).toMatchObject([{ match_id: null, opened: false }]);
  });
});
