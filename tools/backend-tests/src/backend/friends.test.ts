/**
 * Friends and leaderboard against the real database (SPEC 10, D-094): the three friend actions
 * through the function, the rows both players read directly (RLS), the names resolved through
 * the view public_profiles, and the reads of the leaderboard as the app does them.
 */
import type { FriendshipRow, PublicProfileRow } from '@rumble-realms/shared';
import { LEADERBOARD_SIZE } from '@rumble-realms/shared';
import { describe, expect, it } from 'vitest';
import { CONFIGURED } from './env.ts';
import type { Guest, NamedGuest } from './helpers.ts';
import { admin, call, fails, namedGuest, newGuest, ok, patchProfile } from './helpers.ts';

/** The friendships rows the player reads himself (RLS: both sides of a row). */
async function rowsSeenBy(who: Guest): Promise<FriendshipRow[]> {
  const r = await who.db
    .from('friendships')
    .select('user_id, friend_id, status, created_at')
    .or(`user_id.eq.${who.id},friend_id.eq.${who.id}`);
  expect(r.error).toBeNull();
  return (r.data ?? []) as FriendshipRow[];
}

/** The row between a and b as the admin sees it, or null. */
async function rowBetween(a: string, b: string): Promise<FriendshipRow | null> {
  const r = await admin()
    .from('friendships')
    .select('user_id, friend_id, status, created_at')
    .or(`and(user_id.eq.${a},friend_id.eq.${b}),and(user_id.eq.${b},friend_id.eq.${a})`);
  expect(r.error).toBeNull();
  const rows = (r.data ?? []) as FriendshipRow[];
  expect(rows.length).toBeLessThanOrEqual(1);
  return rows[0] ?? null;
}

/** Swaps the case of every letter: the same name for the lookup (ignoring case). */
function otherCase(name: string): string {
  return [...name].map((c) => (c === c.toLowerCase() ? c.toUpperCase() : c.toLowerCase())).join('');
}

describe.skipIf(!CONFIGURED)('friend actions', () => {
  it('request (ignoring case), accept, read both sides, remove, ask again', async () => {
    const a = await namedGuest();
    const b = await namedGuest();
    const third = await namedGuest();

    const sent = await ok(a, 'friend_request', { username: otherCase(b.username) });
    expect(sent).toEqual({
      friend: { id: b.id, username: b.username, elo: 1000, highestArena: 1 },
      status: 'pending',
    });
    expect(await fails(a, 'friend_request', { username: b.username })).toBe('request_pending');
    // Only the receiver answers a request.
    expect(await fails(a, 'friend_respond', { playerId: b.id, accept: true })).toBe(
      'player_not_found',
    );

    // Both players read the row, the third player does not see it.
    for (const who of [a, b]) {
      const rows = await rowsSeenBy(who);
      expect(rows).toHaveLength(1);
      expect(rows[0]).toMatchObject({ user_id: a.id, friend_id: b.id, status: 'pending' });
      expect(Number.isNaN(Date.parse(rows[0]?.created_at ?? ''))).toBe(false);
    }
    expect(await rowsSeenBy(third)).toEqual([]);
    const peek = await third.db.from('friendships').select('*').in('user_id', [a.id, b.id]);
    expect(peek.error).toBeNull();
    expect(peek.data).toEqual([]);

    expect(await ok(b, 'friend_respond', { playerId: a.id, accept: true })).toEqual({
      playerId: a.id,
      status: 'accepted',
    });
    expect((await rowBetween(a.id, b.id))?.status).toBe('accepted');
    expect(await fails(a, 'friend_request', { username: b.username })).toBe('already_friends');
    expect(await fails(b, 'friend_request', { username: a.username })).toBe('already_friends');
    expect(await fails(b, 'friend_respond', { playerId: a.id, accept: true })).toBe(
      'player_not_found',
    );

    // The names of the other side come from public_profiles, like the friends tab does it.
    for (const [who, other] of [
      [a, b],
      [b, a],
    ] as const) {
      const rows = await rowsSeenBy(who);
      const ids = rows.map((r) => (r.user_id === who.id ? r.friend_id : r.user_id));
      expect(ids).toEqual([other.id]);
      const names = await who.db
        .from('public_profiles')
        .select('id, username, elo, highest_arena')
        .in('id', ids);
      expect(names.error).toBeNull();
      expect(names.data as PublicProfileRow[]).toEqual([
        { id: other.id, username: other.username, elo: 1000, highest_arena: 1 },
      ]);
    }

    // Either side removes; the other is not told, and a new request is possible.
    expect(await ok(b, 'friend_remove', { playerId: a.id })).toEqual({ playerId: a.id });
    expect(await rowBetween(a.id, b.id)).toBeNull();
    expect(await rowsSeenBy(a)).toEqual([]);
    expect(await fails(a, 'friend_remove', { playerId: b.id })).toBe('player_not_found');
    expect((await ok(b, 'friend_request', { username: a.username })).status).toBe('pending');
    expect(await rowBetween(a.id, b.id)).toMatchObject({ user_id: b.id, status: 'pending' });
  });

  it('a request back accepts the open request', async () => {
    const a = await namedGuest();
    const b = await namedGuest();
    await ok(a, 'friend_request', { username: b.username });
    const back = await ok(b, 'friend_request', { username: a.username });
    expect(back).toEqual({
      friend: { id: a.id, username: a.username, elo: 1000, highestArena: 1 },
      status: 'accepted',
    });
    expect(await rowBetween(a.id, b.id)).toMatchObject({
      user_id: a.id,
      friend_id: b.id,
      status: 'accepted',
    });
  });

  it('decline deletes the request; withdrawing deletes it too', async () => {
    const a = await namedGuest();
    const b = await namedGuest();
    await ok(a, 'friend_request', { username: b.username });
    expect(await ok(b, 'friend_respond', { playerId: a.id, accept: false })).toEqual({
      playerId: a.id,
      status: 'declined',
    });
    expect(await rowBetween(a.id, b.id)).toBeNull();
    expect(await fails(b, 'friend_respond', { playerId: a.id, accept: false })).toBe(
      'player_not_found',
    );

    // Ask again, then withdraw the own request.
    expect((await ok(a, 'friend_request', { username: b.username })).status).toBe('pending');
    expect(await ok(a, 'friend_remove', { playerId: b.id })).toEqual({ playerId: b.id });
    expect(await rowBetween(a.id, b.id)).toBeNull();
  });

  it('answers the expected errors', async () => {
    const a = await namedGuest();
    const nameless = await newGuest();
    const stranger = await namedGuest();

    expect(await fails(nameless, 'friend_request', { username: a.username })).toBe(
      'username_missing',
    );
    expect(await fails(a, 'friend_request', { username: otherCase(a.username) })).toBe(
      'friend_self',
    );
    for (const username of ['nobody_has_this', '', 'no spaces', 'x'.repeat(40)]) {
      expect(await fails(a, 'friend_request', { username }), username).toBe('player_not_found');
    }
    expect(await fails(a, 'friend_respond', { playerId: stranger.id, accept: true })).toBe(
      'player_not_found',
    );
    expect(await fails(a, 'friend_remove', { playerId: stranger.id })).toBe('player_not_found');
    expect(await fails(a, 'friend_remove', { playerId: 'not-a-uuid' })).toBe('bad_request');
    const missingAccept = { playerId: stranger.id } as { playerId: string; accept: boolean };
    expect(await fails(a, 'friend_respond', missingAccept)).toBe('bad_request');

    // Nothing was written.
    for (const who of [a, stranger]) {
      const r = await admin()
        .from('friendships')
        .select('user_id')
        .or(`user_id.eq.${who.id},friend_id.eq.${who.id}`);
      expect(r.data).toEqual([]);
    }
  });
});

describe.skipIf(!CONFIGURED)('parallel friend requests', () => {
  it('a request and the request back at the same time give one friendship', async () => {
    const a = await namedGuest();
    const b = await namedGuest();
    const answers = await Promise.all([
      call(a, 'friend_request', { username: b.username }),
      call(b, 'friend_request', { username: a.username }),
    ]);
    const states = answers.map((r) => {
      expect(r.status).toBe(200);
      if (!r.body.ok) throw new Error(JSON.stringify(r.body.error));
      return r.body.data.status;
    });
    expect(states.sort()).toEqual(['accepted', 'pending']);
    expect((await rowBetween(a.id, b.id))?.status).toBe('accepted');
  });

  it('a double click stores one request', async () => {
    const a = await namedGuest();
    const b = await namedGuest();
    const answers = await Promise.all(
      [0, 1, 2].map(() => call(a, 'friend_request', { username: b.username })),
    );
    expect(answers.filter((r) => r.body.ok)).toHaveLength(1);
    for (const r of answers.filter((x) => !x.body.ok)) {
      expect(r.status).toBe(200);
      expect(r.body).toEqual({ ok: false, error: { code: 'request_pending' } });
    }
    expect(await rowBetween(a.id, b.id)).toMatchObject({ user_id: a.id, status: 'pending' });
  });
});

describe.skipIf(!CONFIGURED)('leaderboard reads (D-094)', () => {
  /** Far above every normal test account, so the ranks below are known. */
  const TOP = 900_000;

  it('lists the best named players and counts the players above', async () => {
    const first = await namedGuest();
    const second = await namedGuest();
    const tied = await namedGuest();
    const nameless = await newGuest();
    const touched: (Guest | NamedGuest)[] = [first, second, tied, nameless];
    try {
      await patchProfile(first.id, { elo: TOP + 100, highest_arena: 5 });
      await patchProfile(second.id, { elo: TOP + 50 });
      await patchProfile(tied.id, { elo: TOP + 50 });
      // Players without a name are left out, even with the highest Elo.
      await patchProfile(nameless.id, { elo: TOP + 200 });

      const reader = await namedGuest();
      // The global list exactly as the app reads it.
      const list = await reader.db
        .from('public_profiles')
        .select('id,username,elo,highest_arena')
        .not('username', 'is', null)
        .order('elo', { ascending: false })
        .limit(LEADERBOARD_SIZE);
      expect(list.error).toBeNull();
      const rows = (list.data ?? []) as PublicProfileRow[];
      expect(rows.length).toBeGreaterThanOrEqual(4);
      expect(rows.length).toBeLessThanOrEqual(LEADERBOARD_SIZE);
      for (const r of rows) expect(r.username).not.toBeNull();
      for (let i = 1; i < rows.length; i++) {
        expect(rows[i - 1]?.elo ?? 0).toBeGreaterThanOrEqual(rows[i]?.elo ?? 0);
      }
      expect(rows[0]).toEqual({
        id: first.id,
        username: first.username,
        elo: TOP + 100,
        highest_arena: 5,
      });
      expect(
        rows
          .slice(1, 3)
          .map((r) => r.id)
          .sort(),
      ).toEqual([second.id, tied.id].sort());
      expect(rows.some((r) => r.id === nameless.id)).toBe(false);

      // Rank = 1 + number of named players with more Elo; equal Elo shares the rank.
      const above = async (elo: number): Promise<number | null> => {
        const r = await reader.db
          .from('public_profiles')
          .select('id', { count: 'exact', head: true })
          .not('username', 'is', null)
          .gt('elo', elo);
        expect(r.error).toBeNull();
        return r.count;
      };
      expect(await above(TOP + 100)).toBe(0);
      expect(await above(TOP + 50)).toBe(1);
      expect(await above(TOP + 49)).toBe(3);
      // The reader himself (Elo 1000) is far below: his rank counts all of them.
      expect(await above(1000)).toBeGreaterThanOrEqual(3);
    } finally {
      // Back to normal, so later runs find the same ranks.
      for (const g of touched) await patchProfile(g.id, { elo: 1000, highest_arena: 1 });
    }
  });
});
