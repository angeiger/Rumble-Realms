/**
 * Matches between two humans against the real database (SPEC 8.2, 14.3, D-099): the actions of
 * the protocol from the invitation or the queue to the end of the match, the turn clock, what
 * players can read, calls at the same time, and the messages over Realtime.
 *
 * Time passes by moving the stored points in time with the admin client. Players of the queue
 * tests get an Elo of their own, so that tests running at the same time never meet.
 */
import { ENGINE_VERSION, getOffer, LOSS_GOLD } from '@rumble-realms/engine';
import type { MatchState } from '@rumble-realms/engine';
import {
  CHALLENGE_TTL_MS,
  eloChange,
  INVITE_LINK_TTL_MS,
  matchChannel,
  onlineConfigOf,
  PAIR_DAILY_MATCHES,
  PICK_GRACE_MS,
  PICK_TIME_MS,
  QUEUE_BOT_AFTER_MS,
  replayOnline,
  STALE_MATCH_MS,
  userChannel,
} from '@rumble-realms/shared';
import type {
  ApiErrorCode,
  OnlineMatchState,
  OnlineMatchViewRow,
  OpenInviteRow,
} from '@rumble-realms/shared';
import type { RealtimeChannel } from '@supabase/supabase-js';
import { afterAll, describe, expect, it } from 'vitest';
import { CONFIGURED } from './env.ts';
import type { Answer, Guest, NamedGuest } from './helpers.ts';
import {
  admin,
  anonClient,
  call,
  fails,
  namedGuest,
  newGuest,
  ok,
  packOf,
  patchProfile,
  profileOf,
} from './helpers.ts';

const V = { engineVersion: ENGINE_VERSION } as const;
const TURN_MS = PICK_TIME_MS + PICK_GRACE_MS;

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

/** The match as the player reads it himself, or null. */
async function viewOf(who: Guest, matchId: string): Promise<OnlineMatchViewRow | null> {
  const r = await who.db.from('online_matches').select('*').eq('id', matchId).maybeSingle();
  expect(r.error).toBeNull();
  return r.data as OnlineMatchViewRow | null;
}

async function readView(who: Guest, matchId: string): Promise<OnlineMatchViewRow> {
  const view = await viewOf(who, matchId);
  if (view === null) throw new Error(`match ${matchId} is not visible`);
  return view;
}

async function invitesOf(who: Guest): Promise<OpenInviteRow[]> {
  const r = await who.db.from('open_invites').select('*');
  expect(r.error).toBeNull();
  return (r.data ?? []) as OpenInviteRow[];
}

/** The match after these picks, replayed like the app does it from the row. */
function stateOf(view: OnlineMatchViewRow, picks: readonly number[] = view.picks): MatchState {
  const cfg = onlineConfigOf({ seed: view.seed, players: [view.setup_a, view.setup_b] });
  return replayOnline(cfg, picks).state;
}

type Pair = [NamedGuest, NamedGuest];

/** Index of the player whose pick is due. */
function onTurn(view: OnlineMatchViewRow, picks: readonly number[] = view.picks): 0 | 1 {
  return getOffer(stateOf(view, picks)).player;
}

/** `count` picks through the API, each by the player whose turn it is. */
async function playPicks(players: Pair, matchId: string, count: number): Promise<number[]> {
  const view = await readView(players[0], matchId);
  let picks = view.picks;
  for (let i = 0; i < count; i++) {
    const { state } = await ok(players[onTurn(view, picks)], 'match_pick', {
      matchId,
      pickIndex: picks.length,
      slot: picks.length % 3,
    });
    picks = state.picks;
  }
  return picks;
}

/** Plays the match to its end through the API; returns the last state. */
async function playToEnd(players: Pair, matchId: string): Promise<OnlineMatchState> {
  const view = await readView(players[0], matchId);
  let picks = view.picks;
  for (;;) {
    const { state } = await ok(players[onTurn(view, picks)], 'match_pick', {
      matchId,
      pickIndex: picks.length,
      slot: picks.length % 3,
    });
    if (state.result !== 'pending') return state;
    expect(state.picks).toHaveLength(picks.length + 1);
    picks = state.picks;
  }
}

async function befriend(a: NamedGuest, b: NamedGuest): Promise<void> {
  await ok(a, 'friend_request', { username: b.username });
  await ok(b, 'friend_respond', { playerId: a.id, accept: true });
}

/** Two new players in a running friendly match; the first one is player A. */
async function friendlyMatch(): Promise<{ players: Pair; matchId: string }> {
  const players: Pair = [await namedGuest(), await namedGuest()];
  const { invite } = await ok(players[0], 'invite_create', V);
  const { matchId } = await ok(players[1], 'invite_accept', { ...V, code: invite.code });
  return { players, matchId };
}

/**
 * An Elo far from all normal players and at least 1000 from every other one. Stays below the
 * values of the leaderboard test (friends.test.ts).
 */
function freshElo(): number {
  return 10_000 + 1_000 * Math.floor(Math.random() * 870);
}

/** Two new players in a running ranked match; the first one is player A. */
async function rankedMatch(): Promise<{ players: Pair; matchId: string }> {
  const players: Pair = [await namedGuest(), await namedGuest()];
  const elo = freshElo();
  for (const p of players) await patchProfile(p.id, { elo });
  expect((await ok(players[0], 'queue_poll', V)).state).toBe('waiting');
  const found = await ok(players[1], 'queue_poll', V);
  if (found.state !== 'matched') throw new Error(`no match: ${found.state}`);
  return { players, matchId: found.matchId };
}

async function patchRow(
  table: 'matches' | 'match_invites' | 'match_queue',
  key: string,
  id: string,
  patch: Record<string, unknown>,
): Promise<void> {
  const r = await admin().from(table).update(patch).eq(key, id).select(key);
  expect(r.error).toBeNull();
  expect(r.data).toHaveLength(1);
}

const ago = (ms: number): string => new Date(Date.now() - ms).toISOString();

/** The pick that is due becomes overdue by `ms`. */
const makeOverdue = (matchId: string, ms: number): Promise<void> =>
  patchRow('matches', 'id', matchId, { deadline_at: ago(ms) });

async function openMatchesOf(id: string): Promise<{ id: string; kind: string }[]> {
  const r = await admin()
    .from('matches')
    .select('id, kind')
    .eq('result', 'pending')
    .or(`player_a.eq.${id},player_b.eq.${id}`);
  expect(r.error).toBeNull();
  return r.data ?? [];
}

/** 'ok' or the error code of an answer; anything but HTTP 200 fails the test. */
function codeOf(answer: { status: number; body: Answer<'match_pick'>['body'] | unknown }): string {
  expect(answer.status, JSON.stringify(answer.body)).toBe(200);
  const body = answer.body as { ok: true } | { ok: false; error: { code: ApiErrorCode } };
  return body.ok ? 'ok' : body.error.code;
}

// ---------------------------------------------------------------------------
// Invitations
// ---------------------------------------------------------------------------

describe.skipIf(!CONFIGURED)('friendly matches by invitation', () => {
  it('link, accept, play to the end: nothing is booked', async () => {
    const host = await namedGuest();
    const guest = await namedGuest();
    const before = [await profileOf(host.id), await profileOf(guest.id)];
    const { invite } = await ok(host, 'invite_create', V);
    expect(invite).toMatchObject({
      hostId: host.id,
      hostName: host.username,
      toId: null,
      toName: null,
    });
    expect(invite.expiresMs).toBeGreaterThan(INVITE_LINK_TTL_MS - 10_000);
    expect(invite.expiresMs).toBeLessThanOrEqual(INVITE_LINK_TTL_MS);
    expect((await invitesOf(host)).map((i) => [i.id, i.code, i.host_name])).toEqual([
      [invite.id, invite.code, host.username],
    ]);
    // A link is not listed for anybody else, he needs the code.
    expect(await invitesOf(guest)).toEqual([]);

    // Typed by hand: lower case with a dash.
    const typed = `${invite.code.slice(0, 4)}-${invite.code.slice(4)}`.toLowerCase();
    const { matchId } = await ok(guest, 'invite_accept', { ...V, code: typed });
    expect(await invitesOf(host)).toEqual([]);

    const view = await readView(host, matchId);
    expect(view).toMatchObject({
      kind: 'friendly',
      engine_version: ENGINE_VERSION,
      player_a: host.id,
      player_b: guest.id,
      name_a: host.username,
      name_b: guest.username,
      picks: [],
      result: 'pending',
      missed_a: 0,
      missed_b: 0,
    });
    expect(view.deadline_ms).toBeGreaterThan(TURN_MS);
    expect(view.draft_ms).toBeLessThanOrEqual(0);
    // Both read the same match, apart from the time that has passed.
    expect(await readView(guest, matchId)).toEqual({
      ...view,
      deadline_ms: expect.any(Number) as number,
      draft_ms: expect.any(Number) as number,
    });

    const end = await playToEnd([host, guest], matchId);
    expect(end.deadlineMs).toBeNull();
    const final = await readView(guest, matchId);
    expect(final.result).toBe(end.result);
    expect(final.picks).toEqual(end.picks);
    // The stored result is the one both apps compute from the picks.
    const { winner } = stateOf(final);
    expect(end.result).toBe(winner === 'draw' ? 'draw' : winner === 0 ? 'a_won' : 'b_won');

    expect([await profileOf(host.id), await profileOf(guest.id)]).toEqual(before);
    const report = await ok(host, 'report_match', { matchId, picks: [] });
    expect(report).toMatchObject({ eloDelta: 0, gold: 0, packId: null, repeated: true });
    expect(await openMatchesOf(host.id)).toEqual([]);
  });

  it('challenge to a friend: only he sees it and accepts it', async () => {
    const host = await namedGuest();
    const friend = await namedGuest();
    const stranger = await namedGuest();
    expect(await fails(host, 'invite_create', { ...V, friendId: friend.id })).toBe(
      'player_not_found',
    );
    await befriend(host, friend);
    const { invite } = await ok(host, 'invite_create', { ...V, friendId: friend.id });
    expect(invite).toMatchObject({ toId: friend.id, toName: friend.username });
    expect(invite.expiresMs).toBeLessThanOrEqual(CHALLENGE_TTL_MS);
    for (const who of [host, friend]) {
      const rows = await invitesOf(who);
      expect(rows).toHaveLength(1);
      expect(rows[0]).toMatchObject({
        id: invite.id,
        code: invite.code,
        host_id: host.id,
        host_name: host.username,
        to_id: friend.id,
        to_name: friend.username,
      });
      expect(rows[0]?.expires_ms).toBeGreaterThan(CHALLENGE_TTL_MS - 20_000);
    }
    expect(await invitesOf(stranger)).toEqual([]);
    const accept = { ...V, code: invite.code };
    expect(await fails(stranger, 'invite_accept', accept)).toBe('invite_not_found');
    expect(await fails(host, 'invite_accept', accept)).toBe('invite_self');
    expect(await fails(stranger, 'invite_cancel', { inviteId: invite.id })).toBe(
      'invite_not_found',
    );
    const { matchId } = await ok(friend, 'invite_accept', accept);
    expect(await readView(friend, matchId)).toMatchObject({ player_a: host.id });
    expect(await fails(friend, 'invite_accept', accept)).toBe('invite_not_found');
  });

  it('withdraw, decline, replace, expire', async () => {
    const host = await namedGuest();
    const friend = await namedGuest();
    await befriend(friend, host);
    const challenge = { ...V, friendId: friend.id };

    const first = (await ok(host, 'invite_create', challenge)).invite;
    expect(await ok(host, 'invite_cancel', { inviteId: first.id })).toEqual({ inviteId: first.id });
    expect(await invitesOf(friend)).toEqual([]);
    expect(await fails(host, 'invite_cancel', { inviteId: first.id })).toBe('invite_not_found');

    const second = (await ok(host, 'invite_create', challenge)).invite;
    await ok(friend, 'invite_cancel', { inviteId: second.id });
    expect(await invitesOf(host)).toEqual([]);

    const third = (await ok(host, 'invite_create', challenge)).invite;
    const link = (await ok(host, 'invite_create', V)).invite;
    expect((await invitesOf(host)).map((i) => i.id)).toEqual([link.id]);
    expect(await fails(friend, 'invite_accept', { ...V, code: third.code })).toBe(
      'invite_not_found',
    );

    await patchRow('match_invites', 'id', link.id, { expires_at: ago(1_000) });
    expect(await invitesOf(host)).toEqual([]);
    expect(await fails(friend, 'invite_accept', { ...V, code: link.code })).toBe(
      'invite_not_found',
    );
  });

  it('answers the expected errors; one open match per player', async () => {
    const { players, matchId } = await friendlyMatch();
    const [a, b] = players;
    const third = await namedGuest();
    const nameless = await newGuest();
    const { invite } = await ok(third, 'invite_create', V);
    const accept = { ...V, code: invite.code };

    for (const who of players) {
      expect(await fails(who, 'invite_create', V)).toBe('match_pending');
      expect(await fails(who, 'invite_accept', accept)).toBe('match_pending');
      expect(await fails(who, 'create_match', { ...V, botLevel: 'easy' })).toBe('match_pending');
      expect(await ok(who, 'queue_poll', V)).toEqual({ state: 'matched', matchId });
    }
    expect(await fails(nameless, 'invite_create', V)).toBe('username_missing');
    expect(await fails(nameless, 'invite_accept', accept)).toBe('username_missing');
    const old = { engineVersion: ENGINE_VERSION + 1 };
    expect(await fails(b, 'invite_create', old)).toBe('engine_mismatch');
    expect(await fails(b, 'invite_accept', { ...accept, ...old })).toBe('engine_mismatch');

    // The host plays something else. Starting it withdraws his invitation, so it is parked with
    // another host meanwhile: the check itself is only reached by calls at the same time.
    await ok(a, 'match_forfeit', { matchId });
    await patchRow('match_invites', 'id', invite.id, { host_id: b.id });
    const bot = await ok(third, 'create_match', { ...V, botLevel: 'easy' });
    expect(await fails(third, 'invite_accept', accept)).toBe('match_pending');
    await patchRow('match_invites', 'id', invite.id, { host_id: third.id });
    expect(await fails(a, 'invite_accept', accept)).toBe('opponent_busy');
    expect((await openMatchesOf(third.id)).map((m) => m.id)).toEqual([bot.ticket.matchId]);
  });
});

// ---------------------------------------------------------------------------
// Queue and booking
// ---------------------------------------------------------------------------

describe.skipIf(!CONFIGURED)('ranked matches from the queue', () => {
  it('two players find each other and the result is booked for both', async () => {
    const { players, matchId } = await rankedMatch();
    const [a, b] = players;
    expect(await ok(a, 'queue_poll', V)).toEqual({ state: 'matched', matchId });
    expect(await readView(a, matchId)).toMatchObject({
      kind: 'ranked',
      player_a: a.id,
      player_b: b.id,
    });
    expect(await fails(a, 'report_match', { matchId, picks: [] })).toBe('match_rejected');

    const before = [await profileOf(a.id), await profileOf(b.id)] as const;
    const end = await playToEnd(players, matchId);
    const scoreA = end.result === 'draw' ? 0.5 : end.result === 'a_won' ? 1 : 0;
    for (const side of [0, 1] as const) {
      const old = before[side];
      const score = (side === 0 ? scoreA : 1 - scoreA) as 0 | 0.5 | 1;
      const delta = eloChange({
        elo: old.elo,
        opponentElo: before[side === 0 ? 1 : 0].elo,
        score,
        gamesPlayed: old.games_played,
        vsBot: false,
      });
      const gold = score === 1 ? 0 : LOSS_GOLD;
      const now = await profileOf(players[side].id);
      expect(now).toMatchObject({
        elo: old.elo + delta,
        games_played: old.games_played + 1,
        gold: old.gold + gold,
        highest_arena: 5,
      });
      const report = await ok(players[side], 'report_match', { matchId, picks: [] });
      expect(report).toMatchObject({
        outcome: score === 1 ? 'win' : score === 0 ? 'loss' : 'draw',
        eloDelta: delta,
        elo: now.elo,
        arenaUnlocked: true,
        gold,
        repeated: true,
      });
      if (score === 1) {
        expect(await packOf(report.packId as string)).toMatchObject({
          user_id: players[side].id,
          match_id: matchId,
          opened: false,
        });
      } else {
        expect(report.packId).toBeNull();
      }
    }
  });

  it('the Elo window grows with the waiting time', async () => {
    const a = await namedGuest();
    const b = await namedGuest();
    const elo = freshElo();
    await patchProfile(a.id, { elo });
    await patchProfile(b.id, { elo: elo + 140 });
    expect(await ok(a, 'queue_poll', V)).toMatchObject({ state: 'waiting' });
    expect(await ok(b, 'queue_poll', V)).toMatchObject({ state: 'waiting' });
    await patchRow('match_queue', 'user_id', a.id, { joined_at: ago(6_000) });
    expect((await ok(b, 'queue_poll', V)).state).toBe('matched');
  });

  it('who has stopped asking is not matched; leaving works', async () => {
    const a = await namedGuest();
    const b = await namedGuest();
    const elo = freshElo();
    for (const p of [a, b]) await patchProfile(p.id, { elo });
    await ok(a, 'queue_poll', V);
    await patchRow('match_queue', 'user_id', a.id, { seen_at: ago(10_000) });
    expect((await ok(b, 'queue_poll', V)).state).toBe('waiting');
    expect(await ok(b, 'queue_leave', {})).toEqual({ matchId: null });
    expect((await ok(a, 'queue_poll', V)).state).toBe('waiting');
    // The other one's call has found him: leaving tells him about the match.
    const found = await ok(b, 'queue_poll', V);
    if (found.state !== 'matched') throw new Error(found.state);
    expect(await ok(a, 'queue_leave', {})).toEqual({ matchId: found.matchId });
  });

  it('after 20 s without a human there is a bot', async () => {
    const a = await namedGuest();
    await patchProfile(a.id, { elo: freshElo() });
    await ok(a, 'queue_poll', V);
    await patchRow('match_queue', 'user_id', a.id, { joined_at: ago(QUEUE_BOT_AFTER_MS + 500) });
    const answer = await ok(a, 'queue_poll', V);
    if (answer.state !== 'bot') throw new Error(answer.state);
    expect(answer.ticket.botLevel).toBe('master');
    expect(await openMatchesOf(a.id)).toEqual([{ id: answer.ticket.matchId, kind: 'bot' }]);
    expect(await fails(a, 'queue_poll', V)).toBe('match_pending');
    const left = await admin().from('match_queue').select('user_id').eq('user_id', a.id);
    expect(left.data).toEqual([]);
  });
});

// ---------------------------------------------------------------------------
// Picks, clock, giving up
// ---------------------------------------------------------------------------

describe.skipIf(!CONFIGURED)('running match', () => {
  it('checks turn, number and player of a pick', async () => {
    const { players, matchId } = await friendlyMatch();
    const outsider = await namedGuest();
    const first = onTurn(await readView(players[0], matchId));
    const active = players[first];
    const other = players[first === 0 ? 1 : 0];
    const pick = { matchId, pickIndex: 0, slot: 1 };

    expect(await fails(other, 'match_pick', pick)).toBe('not_your_turn');
    expect(await fails(active, 'match_pick', { ...pick, pickIndex: 1 })).toBe('not_your_turn');
    expect(await fails(active, 'match_pick', { ...pick, slot: 9 })).toBe('bad_request');
    for (const action of ['match_pick', 'match_timeout', 'match_forfeit'] as const) {
      expect(await fails(outsider, action, pick)).toBe('match_not_found');
    }

    const { state } = await ok(active, 'match_pick', pick);
    expect(state).toMatchObject({ picks: [1], result: 'pending', missed: [0, 0] });
    // The next pick has the normal time (the first one had more).
    expect(state.deadlineMs).toBeLessThanOrEqual(TURN_MS);
    expect(state.deadlineMs).toBeGreaterThan(TURN_MS - 5_000);
    // The same pick again (lost answer) is answered the same way, another one is not.
    expect((await ok(active, 'match_pick', pick)).state.picks).toEqual([1]);
    expect(await fails(active, 'match_pick', { ...pick, slot: 2 })).toBe('not_your_turn');
  });

  it('plays a random slot after the time is up; the second time in a row ends the match', async () => {
    const { players, matchId } = await rankedMatch();
    const view = await readView(players[0], matchId);
    const late = onTurn(view);
    const waiting = players[late === 0 ? 1 : 0];
    expect(await fails(waiting, 'match_timeout', { matchId, pickIndex: 0 })).toBe('too_early');

    await makeOverdue(matchId, 100);
    const { state } = await ok(waiting, 'match_timeout', { matchId, pickIndex: 0 });
    expect(state.picks).toHaveLength(1);
    expect(state.missed).toEqual(late === 0 ? [1, 0] : [0, 1]);
    // Claimed twice: the second claim only gets the state.
    const again = await ok(players[late], 'match_timeout', { matchId, pickIndex: 0 });
    expect(again.state.picks).toEqual(state.picks);

    // Until the late player is due again, everybody picks in time.
    let picks = state.picks;
    while (onTurn(view, picks) !== late) {
      picks = (await ok(waiting, 'match_pick', { matchId, pickIndex: picks.length, slot: 0 })).state
        .picks;
    }
    await makeOverdue(matchId, 100);
    const end = await ok(waiting, 'match_timeout', { matchId, pickIndex: picks.length });
    expect(end.state.result).toBe(late === 0 ? 'b_won' : 'a_won');
    expect(end.state.picks).toEqual(picks);
    // No consolation gold for the one who was away.
    expect(await profileOf(players[late].id)).toMatchObject({ gold: 0, games_played: 1 });
  });

  it('a match nobody has touched for a long time ends at once', async () => {
    const { players, matchId } = await friendlyMatch();
    const late = onTurn(await readView(players[0], matchId));
    await makeOverdue(matchId, STALE_MATCH_MS + 1_000);
    const { state } = await ok(players[late], 'match_timeout', { matchId, pickIndex: 0 });
    expect(state).toMatchObject({ picks: [], result: late === 0 ? 'b_won' : 'a_won' });
  });

  it('giving up: the other one wins, and only once', async () => {
    const { players, matchId } = await rankedMatch();
    await playPicks(players, matchId, 3);
    const { state } = await ok(players[1], 'match_forfeit', { matchId });
    expect(state).toMatchObject({ result: 'a_won', deadlineMs: null });
    expect(state.picks).toHaveLength(3);
    for (const who of players) {
      expect((await ok(who, 'match_forfeit', { matchId })).state.result).toBe('a_won');
    }
    expect(await fails(players[0], 'match_pick', { matchId, pickIndex: 3, slot: 0 })).toBe(
      'match_over',
    );
    const [winner, quitter] = [await profileOf(players[0].id), await profileOf(players[1].id)];
    expect(winner.games_played).toBe(1);
    expect(quitter).toMatchObject({ games_played: 1, gold: 0 });
    expect(winner.elo).toBeGreaterThan(quitter.elo);
    // Less than one round: Elo, but no pack.
    const report = await ok(players[0], 'report_match', { matchId, picks: [] });
    expect(report).toMatchObject({ outcome: 'win', packId: null, noReward: 'early_end' });
    expect((await ok(players[1], 'report_match', { matchId, picks: [] })).packId).toBeNull();
  });

  it('giving up after the first round: the winner gets a pack', async () => {
    const { players, matchId } = await rankedMatch();
    await playPicks(players, matchId, 6);
    await ok(players[1], 'match_forfeit', { matchId });
    const report = await ok(players[0], 'report_match', { matchId, picks: [] });
    expect(report.packId).not.toBeNull();
    expect(report).not.toHaveProperty('noReward');
  });

  it('the same two players book Elo and packs only so many times a day', async () => {
    const { players, matchId } = await rankedMatch();
    await ok(players[1], 'match_forfeit', { matchId });
    const elo = freshElo();
    let last = matchId;
    for (let i = 1; i <= PAIR_DAILY_MATCHES; i++) {
      for (const p of players) await patchProfile(p.id, { elo });
      await ok(players[0], 'queue_poll', V);
      const found = await ok(players[1], 'queue_poll', V);
      if (found.state !== 'matched') throw new Error(`no match: ${found.state}`);
      last = found.matchId;
      if (i === PAIR_DAILY_MATCHES) await playPicks(players, last, 6);
      await ok(players[1], 'match_forfeit', { matchId: last });
    }
    for (const p of players) {
      expect(await ok(p, 'report_match', { matchId: last, picks: [] })).toMatchObject({
        eloDelta: 0,
        elo,
        packId: null,
        noReward: 'pair_limit',
      });
      expect((await profileOf(p.id)).games_played).toBe(1 + PAIR_DAILY_MATCHES);
    }
  });
});

// ---------------------------------------------------------------------------
// Calls at the same time
// ---------------------------------------------------------------------------

describe.skipIf(!CONFIGURED)('parallel calls of online matches', () => {
  it('one link accepted by three players gives one match', async () => {
    const host = await namedGuest();
    const guests = await Promise.all([namedGuest(), namedGuest(), namedGuest()]);
    const { invite } = await ok(host, 'invite_create', V);
    const codes = (
      await Promise.all(guests.map((g) => call(g, 'invite_accept', { ...V, code: invite.code })))
    ).map(codeOf);
    expect(codes.sort()).toEqual(['invite_not_found', 'invite_not_found', 'ok']);
    expect(await openMatchesOf(host.id)).toHaveLength(1);
  });

  it('two friends who challenge and accept each other at the same time get one match', async () => {
    const a = await namedGuest();
    const b = await namedGuest();
    await befriend(a, b);
    const challenges = await Promise.all([
      ok(a, 'invite_create', { ...V, friendId: b.id }),
      ok(b, 'invite_create', { ...V, friendId: a.id }),
    ]);
    const codes = (
      await Promise.all([
        call(b, 'invite_accept', { ...V, code: challenges[0].invite.code }),
        call(a, 'invite_accept', { ...V, code: challenges[1].invite.code }),
      ])
    ).map(codeOf);
    expect(codes.filter((c) => c === 'ok')).toHaveLength(1);
    expect(await openMatchesOf(a.id)).toHaveLength(1);
    expect(await openMatchesOf(b.id)).toHaveLength(1);
  });

  it('four players polling at the same time end up in two matches', async () => {
    const players = await Promise.all([namedGuest(), namedGuest(), namedGuest(), namedGuest()]);
    const elo = freshElo();
    for (const p of players) await patchProfile(p.id, { elo });
    const poll = () => Promise.all(players.map((p) => ok(p, 'queue_poll', V)));
    await poll();
    const ids = (await poll()).map((r) => (r.state === 'matched' ? r.matchId : r.state));
    expect(new Set(ids).size).toBe(2);
    for (const p of players) expect(await openMatchesOf(p.id)).toHaveLength(1);
  });

  it('a bot match and an online match started at the same time: one of them', async () => {
    const host = await namedGuest();
    const guest = await namedGuest();
    const { invite } = await ok(host, 'invite_create', V);
    const answers = await Promise.all([
      call(host, 'create_match', { ...V, botLevel: 'easy' }),
      call(guest, 'invite_accept', { ...V, code: invite.code }),
      call(guest, 'create_match', { ...V, botLevel: 'easy' }),
    ]);
    answers.forEach(codeOf);
    expect(await openMatchesOf(host.id)).toHaveLength(1);
    expect(await openMatchesOf(guest.id)).toHaveLength(1);
  });

  it('the same pick three times is stored once', async () => {
    const { players, matchId } = await friendlyMatch();
    const active = players[onTurn(await readView(players[0], matchId))];
    const answers = await Promise.all(
      [0, 1, 2].map(() => call(active, 'match_pick', { matchId, pickIndex: 0, slot: 2 })),
    );
    expect(answers.map(codeOf)).toEqual(['ok', 'ok', 'ok']);
    expect((await readView(active, matchId)).picks).toEqual([2]);
  });

  it('both give up at the same time: booked once', async () => {
    const { players, matchId } = await rankedMatch();
    const answers = await Promise.all(players.map((p) => ok(p, 'match_forfeit', { matchId })));
    expect(answers[0]?.state.result).toBe(answers[1]?.state.result);
    for (const p of players) expect((await profileOf(p.id)).games_played).toBe(1);
    const packs = await admin().from('packs').select('id').eq('match_id', matchId);
    expect(packs.data).toEqual([]); // no round was played
  });
});

// ---------------------------------------------------------------------------
// Rights
// ---------------------------------------------------------------------------

describe.skipIf(!CONFIGURED)('access to online matches', () => {
  it('an outsider sees neither the match nor the queue and cannot write', async () => {
    const { players, matchId } = await friendlyMatch();
    const outsider = await namedGuest();
    expect(await viewOf(outsider, matchId)).toBeNull();
    const row = await outsider.db.from('matches').select('id').eq('id', matchId);
    expect(row.data).toEqual([]);
    for (const who of [outsider, players[0]]) {
      expect((await who.db.from('match_queue').select('*')).error?.code).toBe('42501');
      const fake = await who.db.from('matches').update({ result: 'a_won' }).eq('id', matchId);
      expect(fake.error?.code).toBe('42501');
      const rpc = await who.db.rpc('rr_append_pick', {
        p_user: players[0].id,
        p_match: matchId,
        p_expected: 0,
        p_slot: 0,
        p_missed: [0, 0],
        p_draft_ms: null,
        p_turn_ms: 1_000,
      });
      expect(rpc.error?.code).toBe('42501');
    }
    for (const view of ['online_matches', 'open_invites']) {
      expect((await anonClient().from(view).select('*')).error?.code).toBe('42501');
    }
  });
});

// ---------------------------------------------------------------------------
// Realtime
// ---------------------------------------------------------------------------

interface Message {
  event: string;
  payload: Record<string, unknown>;
}

interface Listener {
  channel: RealtimeChannel;
  messages: Message[];
  /** The next message that has not been waited for yet. */
  next(): Promise<Message>;
}

const listeners: { who: Guest; channel: RealtimeChannel }[] = [];

/** Joins a private channel as this player; rejects if the server refuses it. */
async function listen(who: Guest, topic: string): Promise<Listener> {
  await who.db.realtime.setAuth(who.token);
  const messages: Message[] = [];
  let read = 0;
  const channel = who.db.channel(topic, { config: { private: true } });
  listeners.push({ who, channel });
  channel.on('broadcast', { event: '*' }, (m) => {
    messages.push({ event: m.event, payload: m.payload as Record<string, unknown> });
  });
  await new Promise<void>((resolve, reject) => {
    channel.subscribe((status, error) => {
      if (status === 'SUBSCRIBED') resolve();
      else if (status !== 'CLOSED') reject(new Error(`${status}: ${error?.message ?? ''}`));
    }, 15_000);
  });
  return {
    channel,
    messages,
    async next() {
      const index = read++;
      await expect.poll(() => messages.length, { timeout: 10_000 }).toBeGreaterThan(index);
      return messages[index] as Message;
    },
  };
}

describe.skipIf(!CONFIGURED)('messages over Realtime', () => {
  afterAll(async () => {
    for (const { who, channel } of listeners) await who.db.removeChannel(channel);
  });

  it('both players get the state after every change', async () => {
    const { players, matchId } = await friendlyMatch();
    const ears = [
      await listen(players[0], matchChannel(matchId)),
      await listen(players[1], matchChannel(matchId)),
    ];
    const active = players[onTurn(await readView(players[0], matchId))];
    await ok(active, 'match_pick', { matchId, pickIndex: 0, slot: 2 });
    for (const ear of ears) {
      const m = await ear.next();
      expect(m.event).toBe('state');
      expect(m.payload).toMatchObject({
        picks: [2],
        result: 'pending',
        missed: [0, 0],
        deadlineMs: expect.any(Number) as number,
        draftMs: expect.any(Number) as number,
      });
    }
    await ok(players[0], 'match_forfeit', { matchId });
    for (const ear of ears) {
      expect((await ear.next()).payload).toMatchObject({ result: 'b_won', deadlineMs: null });
    }
  });

  it('challenge and accepted invitation arrive on the channel of the account', async () => {
    const host = await namedGuest();
    const friend = await namedGuest();
    await befriend(host, friend);
    const hostEar = await listen(host, userChannel(host.id));
    const friendEar = await listen(friend, userChannel(friend.id));
    const { invite } = await ok(host, 'invite_create', { ...V, friendId: friend.id });
    expect((await friendEar.next()).event).toBe('invite');
    const { matchId } = await ok(friend, 'invite_accept', { ...V, code: invite.code });
    const m = await hostEar.next();
    expect(m.event).toBe('match');
    expect(m.payload).toMatchObject({ matchId });
  });

  it('nobody else may listen, and no client may send', async () => {
    const { players, matchId } = await friendlyMatch();
    const outsider = await namedGuest();
    await expect(listen(outsider, matchChannel(matchId))).rejects.toThrow(/CHANNEL_ERROR/);
    await expect(listen(outsider, userChannel(players[0].id))).rejects.toThrow(/CHANNEL_ERROR/);

    const ear = await listen(players[1], matchChannel(matchId));
    const forger = await listen(players[0], matchChannel(matchId));
    await forger.channel.send({
      type: 'broadcast',
      event: 'state',
      payload: { picks: [], result: 'a_won', missed: [0, 0], deadlineMs: null, draftMs: 0 },
    });
    // A real change afterwards: it is the first message the opponent gets.
    const active = players[onTurn(await readView(players[0], matchId))];
    await ok(active, 'match_pick', { matchId, pickIndex: 0, slot: 1 });
    expect((await ear.next()).payload).toMatchObject({ picks: [1], result: 'pending' });
    expect(ear.messages).toHaveLength(1);
  });
});
