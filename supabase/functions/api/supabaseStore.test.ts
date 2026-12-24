import assert from 'node:assert/strict';
import { STORE_ERROR_CODES } from '../_shared/packages/shared/src/index.ts';
import { storeCodeOf, SupabaseStore } from './supabaseStore.ts';
import type { DbClient, DbFilter, DbResult } from './supabaseStore.ts';

const USER = '00000000-0000-4000-8000-0000000000aa';
const MATCH = '00000000-0000-4000-8000-0000000000bb';
const PACK = '00000000-0000-4000-8000-0000000000cc';

interface Select {
  table: string;
  columns: string;
  filters: [string, string][];
  single: boolean;
}

interface Rpc {
  fn: string;
  args: Record<string, unknown>;
}

/** A fake supabase-js client: records every call and answers with the queued results. */
function fakeDb(results: DbResult[]): { db: DbClient; selects: Select[]; rpcs: Rpc[] } {
  const selects: Select[] = [];
  const rpcs: Rpc[] = [];
  const next = (): Promise<DbResult> => {
    const r = results.shift();
    if (r === undefined) throw new Error('fakeDb: no result queued');
    return Promise.resolve(r);
  };
  const db: DbClient = {
    from(table) {
      return {
        select(columns) {
          const call: Select = { table, columns, filters: [], single: false };
          selects.push(call);
          const filter: DbFilter = {
            eq(column, value) {
              call.filters.push([column, value]);
              return filter;
            },
            maybeSingle() {
              call.single = true;
              return next();
            },
            then(onFulfilled, onRejected) {
              return next().then(onFulfilled, onRejected);
            },
          };
          return filter;
        },
      };
    },
    rpc(fn, args) {
      rpcs.push({ fn, args });
      return next();
    },
  };
  return { db, selects, rpcs };
}

const ok = (data: unknown): DbResult => ({ data, error: null });
const sqlError = (message: string, code = 'P0001'): DbResult => ({
  data: null,
  error: { code, message },
});

const PROFILE = {
  id: USER,
  username: 'Hero',
  username_changes: 0,
  elo: 1000,
  highest_arena: 1,
  gold: 50,
  jokers: 2,
  games_played: 3,
};

const SETUP = {
  deck: ['archer', 'knight', 'skeleton', 'healer'],
  levels: { archer: 1, knight: 1, skeleton: 1, healer: 1 },
  upgrades: { archer: 0, knight: 0, skeleton: 0, healer: 0 },
};

const MATCH_ROW = {
  id: MATCH,
  seed: 2 ** 53 - 1,
  engine_version: 4,
  bot_level: 'easy',
  bot_profile: 'goblin-gustav',
  setup: SETUP,
  result: 'pending',
  elo_delta_a: null,
};

Deno.test('storeCodeOf maps rr:<code> of SQLSTATE P0001 to the store codes only', () => {
  for (const code of STORE_ERROR_CODES) {
    assert.equal(storeCodeOf({ code: 'P0001', message: `rr:${code}` }), code);
  }
  assert.equal(storeCodeOf({ code: 'P0001', message: 'rr:something_else' }), null);
  assert.equal(storeCodeOf({ code: 'P0001', message: 'other text' }), null);
  assert.equal(storeCodeOf({ code: '42501', message: 'rr:stale' }), null);
  assert.equal(storeCodeOf({ message: 'rr:stale' }), null);
  assert.equal(storeCodeOf({ code: 'P0001', message: 'rr:stale and more' }), null);
});

Deno.test('every read filters on the account id', async () => {
  const { db, selects } = fakeDb([
    ok(PROFILE),
    ok([{ card_id: 'archer', level: 2, copies: 3, unlocked_upgrades: 1 }]),
    ok(MATCH_ROW),
    ok({ ...MATCH_ROW, result: 'a_won', elo_delta_a: 12 }),
    ok({
      id: PACK,
      kind: 'match',
      match_id: MATCH,
      opened: false,
      contents: null,
      card_unlocked: null,
    }),
    ok(null),
  ]);
  const store = new SupabaseStore(db);
  assert.deepEqual(await store.getProfile(USER), PROFILE);
  assert.deepEqual(await store.getCards(USER), [
    { card_id: 'archer', level: 2, copies: 3, unlocked_upgrades: 1 },
  ]);
  assert.deepEqual(await store.getPendingMatch(USER), MATCH_ROW);
  assert.deepEqual(await store.getMatch(USER, MATCH), {
    ...MATCH_ROW,
    result: 'a_won',
    elo_delta_a: 12,
  });
  assert.deepEqual(await store.getPack(USER, PACK), {
    id: PACK,
    kind: 'match',
    match_id: MATCH,
    opened: false,
    contents: null,
    card_unlocked: null,
  });
  assert.equal(await store.getPackOfMatch(USER, MATCH), null);

  assert.deepEqual(
    selects.map((s) => [s.table, s.filters, s.single]),
    [
      ['profiles', [['id', USER]], true],
      ['player_cards', [['user_id', USER]], false],
      [
        'matches',
        [
          ['player_a', USER],
          ['kind', 'bot'],
          ['result', 'pending'],
        ],
        true,
      ],
      [
        'matches',
        [
          ['id', MATCH],
          ['player_a', USER],
          ['kind', 'bot'],
        ],
        true,
      ],
      [
        'packs',
        [
          ['id', PACK],
          ['user_id', USER],
        ],
        true,
      ],
      [
        'packs',
        [
          ['match_id', MATCH],
          ['user_id', USER],
        ],
        true,
      ],
    ],
  );
  assert.ok(selects.every((s) => !s.columns.includes('*')));
});

Deno.test('reads throw on database errors and on rows of the wrong shape', async () => {
  const cases: [DbResult, (s: SupabaseStore) => Promise<unknown>][] = [
    [sqlError('timeout', '57014'), (s) => s.getProfile(USER)],
    [ok({ ...PROFILE, gold: '50' }), (s) => s.getProfile(USER)],
    [ok({ not: 'a list' }), (s) => s.getCards(USER)],
    [ok({ ...MATCH_ROW, result: 'won' }), (s) => s.getMatch(USER, MATCH)],
    [ok({ ...MATCH_ROW, setup: [] }), (s) => s.getMatch(USER, MATCH)],
    [ok({ ...MATCH_ROW, seed: 1.5 }), (s) => s.getMatch(USER, MATCH)],
    [
      ok({
        id: PACK,
        kind: 'gift',
        match_id: null,
        opened: false,
        contents: null,
        card_unlocked: null,
      }),
      (s) => s.getPack(USER, PACK),
    ],
  ];
  for (const [result, read] of cases) {
    const { db } = fakeDb([result]);
    await assert.rejects(read(new SupabaseStore(db)), /SupabaseStore/);
  }
});

Deno.test('each write calls exactly one rr_* function with named parameters', async () => {
  const { db, rpcs } = fakeDb([
    ok([{ username: 'Hero', welcome_pack_id: PACK }]),
    ok(['archer', 'knight', 'skeleton', 'bat']),
    ok([{ level: 2, copies: 0, gold: 0 }]),
    ok([{ unlocked_upgrades: 1, gold: 0 }]),
    ok([{ copies: 3, jokers: 0, card_unlocked: true }]),
    ok([
      {
        id: MATCH,
        seed: 42,
        engine_version: 4,
        bot_level: 'easy',
        bot_profile: 'goblin-gustav',
        setup: SETUP,
      },
    ]),
    ok([{ elo: 1012, highest_arena: 1, arena_unlocked: false, gold: 50, pack_id: PACK }]),
    ok([{ card_unlocked: false }]),
  ]);
  const store = new SupabaseStore(db);
  assert.deepEqual(await store.setUsername(USER, 'Hero', 1), {
    ok: true,
    value: { username: 'Hero', welcomePackId: PACK },
  });
  assert.deepEqual(await store.setDeck(USER, ['archer', 'knight', 'skeleton', 'bat']), {
    ok: true,
    value: { cards: ['archer', 'knight', 'skeleton', 'bat'] },
  });
  assert.deepEqual(await store.levelUpCard(USER, 'archer', 1, 5, 100), {
    ok: true,
    value: { level: 2, copies: 0, gold: 0 },
  });
  assert.deepEqual(await store.unlockUpgrade(USER, 'archer', 0, 2, 200), {
    ok: true,
    value: { unlockedUpgrades: 1, gold: 0 },
  });
  assert.deepEqual(await store.spendJokers(USER, 'musketeer', 3, 6), {
    ok: true,
    value: { copies: 3, jokers: 0, cardUnlocked: true },
  });
  assert.deepEqual(await store.createMatch(USER, 'easy', 'goblin-gustav', 42, 4), {
    ok: true,
    value: {
      id: MATCH,
      seed: 42,
      engine_version: 4,
      bot_level: 'easy',
      bot_profile: 'goblin-gustav',
      setup: SETUP,
      result: 'pending',
      elo_delta_a: null,
    },
  });
  const input = {
    result: 'a_won' as const,
    picks: [0, 1, 2],
    eloDelta: 12,
    arena: 1,
    gold: 0,
    withPack: true,
    minAgeMs: 30_000,
  };
  assert.deepEqual(await store.finishMatch(USER, MATCH, input), {
    ok: true,
    value: { elo: 1012, highestArena: 1, arenaUnlocked: false, gold: 50, packId: PACK },
  });
  const reward = { kind: 'gold' as const, gold: 70 };
  assert.deepEqual(await store.openPack(USER, PACK, reward), {
    ok: true,
    value: { cardUnlocked: false },
  });

  assert.deepEqual(rpcs, [
    { fn: 'rr_set_username', args: { p_user: USER, p_username: 'Hero', p_free_renames: 1 } },
    { fn: 'rr_set_deck', args: { p_user: USER, p_cards: ['archer', 'knight', 'skeleton', 'bat'] } },
    {
      fn: 'rr_level_up_card',
      args: { p_user: USER, p_card: 'archer', p_from_level: 1, p_copies: 5, p_gold: 100 },
    },
    {
      fn: 'rr_unlock_upgrade',
      args: { p_user: USER, p_card: 'archer', p_upgrade: 0, p_min_level: 2, p_gold: 200 },
    },
    {
      fn: 'rr_spend_jokers',
      args: { p_user: USER, p_card: 'musketeer', p_copies: 3, p_jokers: 6 },
    },
    {
      fn: 'rr_create_match',
      args: {
        p_user: USER,
        p_bot_level: 'easy',
        p_bot_profile: 'goblin-gustav',
        p_seed: 42,
        p_engine_version: 4,
      },
    },
    {
      fn: 'rr_finish_match',
      args: {
        p_user: USER,
        p_match: MATCH,
        p_result: 'a_won',
        p_picks: [0, 1, 2],
        p_elo_delta: 12,
        p_arena: 1,
        p_gold: 0,
        p_with_pack: true,
        p_min_age_ms: 30_000,
      },
    },
    { fn: 'rr_open_pack', args: { p_user: USER, p_pack: PACK, p_contents: reward } },
  ]);
});

Deno.test('a guard failure becomes the store code, nothing else does', async () => {
  const { db } = fakeDb([
    sqlError('rr:not_enough_gold'),
    sqlError('rr:username_taken'),
    sqlError('rr:unknown_code'),
    sqlError('permission denied for function rr_set_deck', '42501'),
    { data: null, error: { message: 'TypeError: fetch failed' } },
  ]);
  const store = new SupabaseStore(db);
  assert.deepEqual(await store.levelUpCard(USER, 'archer', 1, 5, 100), {
    ok: false,
    code: 'not_enough_gold',
  });
  assert.deepEqual(await store.setUsername(USER, 'Hero', 1), {
    ok: false,
    code: 'username_taken',
  });
  await assert.rejects(store.openPack(USER, PACK, { kind: 'jokers', jokers: 1 }), /unknown_code/);
  await assert.rejects(store.setDeck(USER, ['a', 'b', 'c', 'd']), /42501/);
  await assert.rejects(store.spendJokers(USER, 'archer', 1, 1), /fetch failed/);
});

Deno.test('a write with an unexpected result throws', async () => {
  const { db } = fakeDb([ok([]), ok([{ level: 2 }]), ok([1, 2])]);
  const store = new SupabaseStore(db);
  await assert.rejects(store.setUsername(USER, 'Hero', 1), /result of rr_set_username/);
  await assert.rejects(store.levelUpCard(USER, 'archer', 1, 5, 100), /copies/);
  await assert.rejects(store.setDeck(USER, ['a', 'b', 'c', 'd']), /result of rr_set_deck/);
});

const FRIEND = '00000000-0000-4000-8000-0000000000dd';

Deno.test('the friend writes call their rr_* function and map the result', async () => {
  const { db, rpcs } = fakeDb([
    ok([
      {
        friend_id: FRIEND,
        username: 'Buddy',
        elo: 1150,
        highest_arena: 2,
        status: 'pending',
      },
    ]),
    ok('accepted'),
    ok('declined'),
    ok('accepted'),
  ]);
  const store = new SupabaseStore(db);
  assert.deepEqual(await store.requestFriend(USER, 'buddy', 100), {
    ok: true,
    value: {
      friend: { id: FRIEND, username: 'Buddy', elo: 1150, highestArena: 2 },
      status: 'pending',
    },
  });
  assert.deepEqual(await store.respondFriend(USER, FRIEND, true), {
    ok: true,
    value: { status: 'accepted' },
  });
  assert.deepEqual(await store.respondFriend(USER, FRIEND, false), {
    ok: true,
    value: { status: 'declined' },
  });
  assert.deepEqual(await store.removeFriend(USER, FRIEND), {
    ok: true,
    value: { status: 'accepted' },
  });
  assert.deepEqual(rpcs, [
    { fn: 'rr_friend_request', args: { p_user: USER, p_username: 'buddy', p_max_rows: 100 } },
    { fn: 'rr_friend_respond', args: { p_user: USER, p_from: FRIEND, p_accept: true } },
    { fn: 'rr_friend_respond', args: { p_user: USER, p_from: FRIEND, p_accept: false } },
    { fn: 'rr_friend_remove', args: { p_user: USER, p_other: FRIEND } },
  ]);
});

Deno.test('the friend writes pass guard failures on and throw on odd results', async () => {
  const { db } = fakeDb([
    sqlError('rr:request_pending'),
    sqlError('rr:player_not_found'),
    sqlError('rr:friend_limit'),
    ok([{ friend_id: FRIEND, username: null, elo: 1000, highest_arena: 1, status: 'pending' }]),
    ok([{ friend_id: FRIEND, username: 'Buddy', elo: 1000, highest_arena: 1, status: 'blocked' }]),
    ok('maybe'),
    ok(['accepted']),
  ]);
  const store = new SupabaseStore(db);
  assert.deepEqual(await store.requestFriend(USER, 'buddy', 100), {
    ok: false,
    code: 'request_pending',
  });
  assert.deepEqual(await store.removeFriend(USER, FRIEND), {
    ok: false,
    code: 'player_not_found',
  });
  assert.deepEqual(await store.requestFriend(USER, 'buddy', 100), {
    ok: false,
    code: 'friend_limit',
  });
  await assert.rejects(store.requestFriend(USER, 'buddy', 100), /username/);
  await assert.rejects(store.requestFriend(USER, 'buddy', 100), /friendship status/);
  await assert.rejects(store.respondFriend(USER, FRIEND, true), /result of rr_friend_respond/);
  await assert.rejects(store.removeFriend(USER, FRIEND), /friendship status/);
});

// ---------------------------------------------------------------------------
// Online matches (OnlineStore)
// ---------------------------------------------------------------------------

const INVITE = '00000000-0000-4000-8000-0000000000ee';

/** What rr_online_match returns, and at the same time the expected OnlineMatchRow. */
const ONLINE_ROW = {
  id: MATCH,
  kind: 'ranked',
  seed: 2 ** 53 - 1,
  engine_version: 5,
  player_a: USER,
  player_b: FRIEND,
  setups: [SETUP, SETUP],
  picks: [0, 2],
  result: 'pending',
  missed: [0, 1],
  deadline_ms: 16_500,
  draft_ms: -500,
  bookings: null,
};

const BOOKED_ROW = {
  ...ONLINE_ROW,
  result: 'a_won',
  deadline_ms: null,
  bookings: [
    { eloDelta: 16, gold: 0, arenaUnlocked: true, packId: PACK, pairLimit: false },
    { eloDelta: -16, gold: 10, arenaUnlocked: false, packId: null, pairLimit: true },
  ],
};

Deno.test('online matches are read by functions that check the player', async () => {
  const { db, rpcs, selects } = fakeDb([ok(ONLINE_ROW), ok(null), ok(BOOKED_ROW), ok(null)]);
  const store = new SupabaseStore(db);
  assert.deepEqual(await store.getOnlineMatch(USER, MATCH), ONLINE_ROW);
  assert.equal(await store.getOnlineMatch(USER, MATCH), null);
  assert.deepEqual(await store.getOpenOnlineMatch(USER), BOOKED_ROW);
  assert.equal(await store.getOpenOnlineMatch(USER), null);
  assert.deepEqual(rpcs, [
    { fn: 'rr_online_match', args: { p_user: USER, p_match: MATCH } },
    { fn: 'rr_online_match', args: { p_user: USER, p_match: MATCH } },
    { fn: 'rr_open_online_match', args: { p_user: USER } },
    { fn: 'rr_open_online_match', args: { p_user: USER } },
  ]);
  assert.equal(selects.length, 0);
});

Deno.test('the online reads throw on every error and on rows of the wrong shape', async () => {
  const odd: DbResult[] = [
    sqlError('rr:match_not_found'),
    sqlError('timeout', '57014'),
    ok([ONLINE_ROW]),
    ok({ ...ONLINE_ROW, kind: 'bot' }),
    ok({ ...ONLINE_ROW, result: 'won' }),
    ok({ ...ONLINE_ROW, picks: [0, -1] }),
    ok({ ...ONLINE_ROW, picks: null }),
    ok({ ...ONLINE_ROW, setups: [SETUP] }),
    ok({ ...ONLINE_ROW, setups: [SETUP, null] }),
    ok({ ...ONLINE_ROW, missed: [0] }),
    ok({ ...ONLINE_ROW, deadline_ms: 1.5 }),
    ok({ ...ONLINE_ROW, draft_ms: null }),
    ok({ ...BOOKED_ROW, bookings: [BOOKED_ROW.bookings[0], null] }),
  ];
  for (const result of odd) {
    const { db } = fakeDb([result]);
    await assert.rejects(new SupabaseStore(db).getOnlineMatch(USER, MATCH), /SupabaseStore/);
  }
});

Deno.test('a booking from before the limit of the pair has no pairLimit', async () => {
  const bookings = BOOKED_ROW.bookings.map((b) => ({ ...b, pairLimit: undefined }));
  const { db } = fakeDb([ok({ ...BOOKED_ROW, bookings })]);
  const row = await new SupabaseStore(db).getOnlineMatch(USER, MATCH);
  assert.deepEqual(
    row?.bookings?.map((b) => b.pairLimit),
    [false, false],
  );
});

Deno.test('countCall gives the answer of the function and throws on every error', async () => {
  const { db, rpcs } = fakeDb([
    ok(true),
    ok(false),
    ok(null),
    sqlError('permission denied', '42501'),
  ]);
  const store = new SupabaseStore(db);
  assert.equal(await store.countCall(USER, 240), true);
  assert.equal(await store.countCall(USER, 240), false);
  await assert.rejects(store.countCall(USER, 240), /SupabaseStore/);
  await assert.rejects(store.countCall(USER, 240), /SupabaseStore/);
  assert.deepEqual(rpcs[0], { fn: 'rr_count_call', args: { p_user: USER, p_limit: 240 } });
});

Deno.test('each online write calls exactly one rr_* function with named parameters', async () => {
  const { db, rpcs } = fakeDb([
    ok(ONLINE_ROW),
    ok(BOOKED_ROW),
    ok({ ...ONLINE_ROW, result: 'abandoned', deadline_ms: null }),
    ok([
      {
        id: INVITE,
        code: 'ABCDEFGH',
        host_id: USER,
        host_name: 'Hero',
        to_id: FRIEND,
        to_name: 'Buddy',
        expires_ms: 180_000,
      },
    ]),
    ok(INVITE),
    ok(MATCH),
    ok([{ match_id: null, waited_ms: 4_000 }]),
    ok([{ match_id: MATCH, waited_ms: 6_000 }]),
    ok(null),
    ok(MATCH),
  ]);
  const store = new SupabaseStore(db);
  const pick = { expected: 1, slot: 2, missed: [0, 1] as [number, number], turnMs: 17_000 };
  assert.deepEqual(await store.appendPick(USER, MATCH, { ...pick, draftMs: null }), {
    ok: true,
    value: ONLINE_ROW,
  });
  const end = { expected: 1, picks: [0, 2], missed: [0, 1] as [number, number] };
  assert.deepEqual(
    await store.finishOnline(USER, MATCH, {
      ...end,
      result: 'a_won',
      pairLimit: 10,
      sides: [
        { eloDelta: 16, arena: 2, gold: 0, withPack: true },
        { eloDelta: -16, arena: 1, gold: 10, withPack: false },
      ],
    }),
    { ok: true, value: BOOKED_ROW },
  );
  assert.equal(
    (
      await store.finishOnline(USER, MATCH, {
        ...end,
        result: 'abandoned',
        sides: null,
        pairLimit: 10,
      })
    ).ok,
    true,
  );
  const invite = { to: FRIEND, code: 'ABCDEFGH', engineVersion: 5, ttlMs: 180_000 };
  assert.deepEqual(await store.createInvite(USER, invite), {
    ok: true,
    value: {
      id: INVITE,
      code: 'ABCDEFGH',
      hostId: USER,
      hostName: 'Hero',
      toId: FRIEND,
      toName: 'Buddy',
      expiresMs: 180_000,
    },
  });
  assert.deepEqual(await store.cancelInvite(USER, INVITE), { ok: true, value: { id: INVITE } });
  const match = { seed: 42, engineVersion: 5, turnMs: 25_000 };
  assert.deepEqual(await store.acceptInvite(USER, 'ABCDEFGH', match), {
    ok: true,
    value: { matchId: MATCH },
  });
  const rules = { window: 100, windowStep: 50, stepMs: 5_000, seenMs: 7_000 };
  assert.deepEqual(await store.queuePoll(USER, rules, match), {
    ok: true,
    value: { matchId: null, waitedMs: 4_000 },
  });
  assert.deepEqual(await store.queuePoll(USER, rules, match), {
    ok: true,
    value: { matchId: MATCH, waitedMs: 6_000 },
  });
  assert.deepEqual(await store.queueLeave(USER), { ok: true, value: { matchId: null } });
  assert.deepEqual(await store.queueLeave(USER), { ok: true, value: { matchId: MATCH } });

  const finishArgs = { p_user: USER, p_match: MATCH, p_expected: 1, p_picks: [0, 2] };
  const pollArgs = {
    p_user: USER,
    p_window: 100,
    p_window_step: 50,
    p_step_ms: 5_000,
    p_seen_ms: 7_000,
    p_seed: 42,
    p_engine_version: 5,
    p_turn_ms: 25_000,
  };
  assert.deepEqual(rpcs, [
    {
      fn: 'rr_append_pick',
      args: {
        p_user: USER,
        p_match: MATCH,
        p_expected: 1,
        p_slot: 2,
        p_missed: [0, 1],
        p_draft_ms: null,
        p_turn_ms: 17_000,
      },
    },
    {
      fn: 'rr_finish_online',
      args: {
        ...finishArgs,
        p_result: 'a_won',
        p_missed: [0, 1],
        p_elo_deltas: [16, -16],
        p_arenas: [2, 1],
        p_golds: [0, 10],
        p_packs: [true, false],
        p_pair_limit: 10,
      },
    },
    {
      fn: 'rr_finish_online',
      args: {
        ...finishArgs,
        p_result: 'abandoned',
        p_missed: [0, 1],
        p_elo_deltas: null,
        p_arenas: null,
        p_golds: null,
        p_packs: null,
        p_pair_limit: 10,
      },
    },
    {
      fn: 'rr_invite_create',
      args: {
        p_user: USER,
        p_to: FRIEND,
        p_code: 'ABCDEFGH',
        p_engine_version: 5,
        p_ttl_ms: 180_000,
      },
    },
    { fn: 'rr_invite_cancel', args: { p_user: USER, p_invite: INVITE } },
    {
      fn: 'rr_invite_accept',
      args: {
        p_user: USER,
        p_code: 'ABCDEFGH',
        p_seed: 42,
        p_engine_version: 5,
        p_turn_ms: 25_000,
      },
    },
    { fn: 'rr_queue_poll', args: pollArgs },
    { fn: 'rr_queue_poll', args: pollArgs },
    { fn: 'rr_queue_leave', args: { p_user: USER } },
    { fn: 'rr_queue_leave', args: { p_user: USER } },
  ]);
});

Deno.test('the online writes pass guard failures on and throw on odd results', async () => {
  const match = { seed: 42, engineVersion: 5, turnMs: 25_000 };
  const rules = { window: 100, windowStep: 50, stepMs: 5_000, seenMs: 7_000 };
  for (const code of [
    'invite_not_found',
    'invite_self',
    'engine_mismatch',
    'opponent_busy',
    'match_pending',
  ] as const) {
    const { db } = fakeDb([sqlError(`rr:${code}`)]);
    assert.deepEqual(await new SupabaseStore(db).acceptInvite(USER, 'ABCDEFGH', match), {
      ok: false,
      code,
    });
  }
  const { db } = fakeDb([
    ok(null),
    ok({ id: INVITE }),
    ok(null),
    ok([]),
    ok([{ match_id: null, waited_ms: '5' }]),
    ok(7),
    sqlError('deadlock detected', '40P01'),
  ]);
  const store = new SupabaseStore(db);
  const pick = { expected: 0, slot: 0, missed: [0, 0] as [number, number], turnMs: 1 };
  await assert.rejects(store.appendPick(USER, MATCH, { ...pick, draftMs: 5 }), /online match/);
  await assert.rejects(store.cancelInvite(USER, INVITE), /result of rr_invite_cancel/);
  await assert.rejects(store.acceptInvite(USER, 'X', match), /result of rr_invite_accept/);
  await assert.rejects(store.queuePoll(USER, rules, match), /result of rr_queue_poll/);
  await assert.rejects(store.queuePoll(USER, rules, match), /waited_ms/);
  await assert.rejects(store.queueLeave(USER), /result of rr_queue_leave/);
  await assert.rejects(store.queueLeave(USER), /40P01/);
});
