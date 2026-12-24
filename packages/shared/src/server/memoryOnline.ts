/**
 * The OnlineStore port (onlineStore.ts) in memory: matches between two humans, invitations and
 * the matchmaking queue. Part of the MemoryStore, which owns the profiles, decks, packs and bot
 * matches and gives access to them through `MemoryOnlineHost`.
 *
 * Every method runs without an `await`, so it is one atomic step like the SQL functions: all
 * checks come before the first change. The error codes are checked in the order in which the
 * contract lists them.
 */
import { ARENAS, OFFER_SIZE } from '../../../engine/src/index.ts';
import type { PlayerConfig } from '../../../engine/src/index.ts';
import { normalizeInviteCode } from '../online.ts';
import type { InviteInfo, OnlineBooking, OnlineMatchKind, ProfileRow } from '../protocol.ts';
import {
  copySetup,
  done,
  fail,
  INT32_MAX,
  isEngineVersion,
  isInt,
  isPicks,
  isSeed,
} from './memoryChecks.ts';
import { sideOf } from './onlineStore.ts';
import type {
  FinishOnlineInput,
  NewMatchInput,
  OnlineMatchRow,
  OnlineStore,
  QueueRules,
  SideBooking,
} from './onlineStore.ts';
import type { MatchResult } from './store.ts';

/** What the online half needs from the rest of the MemoryStore. */
export interface MemoryOnlineHost {
  /** Milliseconds, never going back. */
  now(): number;
  /** An id that nothing in the store uses yet. */
  freshId(): string;
  /** The stored row itself (not a copy), or null. */
  profileOf(user: string): Readonly<ProfileRow> | null;
  /** Snapshot of the player's deck; null if the deck is broken. */
  setupOf(user: string): PlayerConfig | null;
  hasOpenBotMatch(user: string): boolean;
  areFriends(a: string, b: string): boolean;
  /** Books one side of a finished match on the player's profile and creates the pack. */
  book(user: string, matchId: string, side: SideBooking): Omit<OnlineBooking, 'pairLimit'>;
}

export interface MemoryOnline {
  store: OnlineStore;
  /** Whether a match or invitation has this id. */
  hasId(id: string): boolean;
  hasOpenMatch(user: string): boolean;
  /** A match with these players starts: they leave the queue, their invitations are deleted. */
  matchStarts(players: readonly string[]): void;
}

/** A stored match: like OnlineMatchRow, but with points in time of the store's clock. */
interface OnlineMatch extends Omit<OnlineMatchRow, 'deadline_ms' | 'draft_ms'> {
  deadlineAt: number;
  draftAt: number;
}

interface Invite {
  id: string;
  code: string;
  host: string;
  to: string | null;
  engineVersion: number;
  expiresAt: number;
}

interface QueueEntry {
  engineVersion: number;
  joinedAt: number;
  seenAt: number;
}

const FIRST_ARENA = ARENAS[0]?.id ?? 1;
const LAST_ARENA = ARENAS[ARENAS.length - 1]?.id ?? FIRST_ARENA;
const DAY_MS = 86_400_000;
const FINAL_RESULTS: readonly MatchResult[] = ['a_won', 'b_won', 'draw', 'abandoned'];

function isMissed(value: unknown): value is [number, number] {
  return isPicks(value) && value.length === 2;
}

function isNewMatch(input: NewMatchInput): boolean {
  return (
    isSeed(input.seed) && isEngineVersion(input.engineVersion) && isInt(input.turnMs, 1, INT32_MAX)
  );
}

function isRules(rules: QueueRules): boolean {
  return (
    isInt(rules.window, 0, INT32_MAX) &&
    isInt(rules.windowStep, 0, INT32_MAX) &&
    isInt(rules.stepMs, 1, INT32_MAX) &&
    isInt(rules.seenMs, 0, INT32_MAX)
  );
}

function isSide(side: SideBooking, wins: boolean): boolean {
  return (
    isInt(side.eloDelta, -INT32_MAX, INT32_MAX) &&
    isInt(side.arena, FIRST_ARENA, LAST_ARENA) &&
    isInt(side.gold, 0, INT32_MAX) &&
    typeof side.withPack === 'boolean' &&
    (wins || !side.withPack)
  );
}

export function createMemoryOnline(host: MemoryOnlineHost): MemoryOnline {
  const matches = new Map<string, OnlineMatch>();
  /** When each finished match ended, by the clock of the store. */
  const finishedAt = new Map<string, number>();
  const invites = new Map<string, Invite>();
  const queue = new Map<string, QueueEntry>();

  function rowOf(m: OnlineMatch): OnlineMatchRow {
    const { deadlineAt, draftAt, ...row } = m;
    const now = host.now();
    return {
      ...row,
      setups: [copySetup(m.setups[0]), copySetup(m.setups[1])],
      picks: [...m.picks],
      missed: [...m.missed],
      bookings: m.bookings === null ? null : [{ ...m.bookings[0] }, { ...m.bookings[1] }],
      deadline_ms: m.result === 'pending' ? deadlineAt - now : null,
      draft_ms: draftAt - now,
    };
  }

  function openMatchOf(user: string): OnlineMatch | null {
    for (const m of matches.values()) {
      if (m.result === 'pending' && sideOf(m, user) !== null) return m;
    }
    return null;
  }

  function isBusy(user: string): boolean {
    return host.hasOpenBotMatch(user) || openMatchOf(user) !== null;
  }

  function ownMatch(user: string, id: string): OnlineMatch | null {
    const m = matches.get(id);
    return m !== undefined && sideOf(m, user) !== null ? m : null;
  }

  function matchStarts(players: readonly string[]): void {
    for (const user of players) queue.delete(user);
    for (const invite of invites.values()) {
      if (players.includes(invite.host)) invites.delete(invite.id);
    }
  }

  function createMatch(
    kind: OnlineMatchKind,
    players: [string, string],
    setups: [PlayerConfig, PlayerConfig],
    input: NewMatchInput,
  ): string {
    const now = host.now();
    const id = host.freshId();
    matchStarts(players);
    matches.set(id, {
      id,
      kind,
      seed: input.seed,
      engine_version: input.engineVersion,
      player_a: players[0],
      player_b: players[1],
      setups,
      picks: [],
      result: 'pending',
      missed: [0, 0],
      bookings: null,
      deadlineAt: now + input.turnMs,
      draftAt: now,
    });
    return id;
  }

  function dropExpiredInvites(): void {
    const now = host.now();
    for (const invite of invites.values()) {
      if (invite.expiresAt <= now) invites.delete(invite.id);
    }
  }

  function inviteInfo(invite: Invite): InviteInfo {
    const nameOf = (user: string): string => host.profileOf(user)?.username ?? '';
    return {
      id: invite.id,
      code: invite.code,
      hostId: invite.host,
      hostName: nameOf(invite.host),
      toId: invite.to,
      toName: invite.to === null ? null : nameOf(invite.to),
      expiresMs: invite.expiresAt - host.now(),
    };
  }

  /** Whether the input of `finishOnline` fits the match and can be booked on both profiles. */
  function isFinish(m: OnlineMatch, input: FinishOnlineInput): boolean {
    const { picks, result, missed, sides, pairLimit } = input;
    if (!isInt(pairLimit, 0, INT32_MAX)) return false;
    if (!isPicks(picks) || picks.length < m.picks.length || !isMissed(missed)) return false;
    if (!FINAL_RESULTS.includes(result)) return false;
    if (m.kind === 'friendly' || result === 'abandoned') return sides === null;
    if (sides === null) return false;
    const fits = (user: string, side: SideBooking, wins: boolean): boolean => {
      const p = host.profileOf(user);
      return p !== null && isSide(side, wins) && p.gold + side.gold <= INT32_MAX;
    };
    return (
      fits(m.player_a, sides[0], result === 'a_won') &&
      fits(m.player_b, sides[1], result === 'b_won')
    );
  }

  /** Ranked matches of these two that were finished on the current day (UTC). */
  function rankedToday(a: string, b: string): number {
    const today = Math.floor(host.now() / DAY_MS);
    let count = 0;
    for (const m of matches.values()) {
      const at = finishedAt.get(m.id);
      if (m.kind !== 'ranked' || at === undefined || m.result === 'abandoned') continue;
      if (sideOf(m, a) === null || sideOf(m, b) === null) continue;
      if (Math.floor(at / DAY_MS) === today) count++;
    }
    return count;
  }

  const store: OnlineStore = {
    // --- Reads ---

    async getOnlineMatch(user, matchId) {
      const m = ownMatch(user, matchId);
      return m === null ? null : rowOf(m);
    },

    async getOpenOnlineMatch(user) {
      const m = openMatchOf(user);
      return m === null ? null : rowOf(m);
    },

    // --- Running match ---

    async appendPick(user, matchId, input) {
      const { expected, slot, missed, draftMs, turnMs } = input;
      const m = ownMatch(user, matchId);
      if (m === null) return fail('match_not_found');
      if (m.result !== 'pending') return fail('match_not_pending');
      if (expected !== m.picks.length) return fail('stale');
      if (
        !isInt(slot, 0, OFFER_SIZE - 1) ||
        !isMissed(missed) ||
        (draftMs !== null && !isInt(draftMs, 0, INT32_MAX)) ||
        !isInt(turnMs, 1, INT32_MAX)
      ) {
        return fail('bad_request');
      }
      const now = host.now();
      m.picks.push(slot);
      m.missed = [missed[0], missed[1]];
      if (draftMs !== null) m.draftAt = now + draftMs;
      m.deadlineAt = Math.max(now, m.draftAt) + turnMs;
      return done(rowOf(m));
    },

    async finishOnline(user, matchId, input) {
      const m = ownMatch(user, matchId);
      if (m === null) return fail('match_not_found');
      if (m.result !== 'pending') return fail('match_not_pending');
      if (input.expected !== m.picks.length) return fail('stale');
      if (!isFinish(m, input)) return fail('bad_request');
      const { sides } = input;
      if (sides !== null) {
        const pairLimit = rankedToday(m.player_a, m.player_b) >= input.pairLimit;
        const book = (user: string, side: SideBooking): OnlineBooking => {
          const booked: SideBooking = pairLimit
            ? { eloDelta: 0, arena: FIRST_ARENA, gold: side.gold, withPack: false }
            : side;
          return { ...host.book(user, m.id, booked), pairLimit };
        };
        m.bookings = [book(m.player_a, sides[0]), book(m.player_b, sides[1])];
      }
      m.picks = [...input.picks];
      m.result = input.result;
      m.missed = [input.missed[0], input.missed[1]];
      finishedAt.set(m.id, host.now());
      return done(rowOf(m));
    },

    // --- Invitations ---

    async createInvite(user, input) {
      const { to, code, engineVersion, ttlMs } = input;
      const profile = host.profileOf(user);
      if (profile === null) return fail('not_found');
      if (profile.username === null) return fail('username_missing');
      if (isBusy(user)) return fail('match_pending');
      if (to !== null && !host.areFriends(user, to)) return fail('player_not_found');
      dropExpiredInvites();
      // The caller's own older invitation is replaced, so its code does not count.
      for (const other of invites.values()) {
        if (other.host !== user && other.code === code) return fail('stale');
      }
      if (
        typeof code !== 'string' ||
        normalizeInviteCode(code) !== code ||
        !isEngineVersion(engineVersion) ||
        !isInt(ttlMs, 1, INT32_MAX)
      ) {
        return fail('bad_request');
      }
      const invite: Invite = {
        id: host.freshId(),
        code,
        host: user,
        to,
        engineVersion,
        expiresAt: host.now() + ttlMs,
      };
      for (const other of invites.values()) if (other.host === user) invites.delete(other.id);
      invites.set(invite.id, invite);
      return done(inviteInfo(invite));
    },

    async cancelInvite(user, inviteId) {
      dropExpiredInvites();
      const invite = invites.get(inviteId);
      if (invite === undefined || (invite.host !== user && invite.to !== user)) {
        return fail('invite_not_found');
      }
      invites.delete(inviteId);
      return done({ id: inviteId });
    },

    async acceptInvite(user, code, input) {
      const profile = host.profileOf(user);
      if (profile === null) return fail('not_found');
      if (profile.username === null) return fail('username_missing');
      dropExpiredInvites();
      const invite = [...invites.values()].find((i) => i.code === code);
      if (invite === undefined) return fail('invite_not_found');
      // The host always learns that it is his own, also for a challenge to somebody else.
      if (invite.host === user) return fail('invite_self');
      if (invite.to !== null && invite.to !== user) return fail('invite_not_found');
      if (invite.engineVersion !== input.engineVersion) return fail('engine_mismatch');
      if (isBusy(user)) return fail('match_pending');
      if (isBusy(invite.host)) return fail('opponent_busy');
      const setups = [host.setupOf(invite.host), host.setupOf(user)] as const;
      if (setups[0] === null || setups[1] === null) return fail('deck_invalid');
      if (!isNewMatch(input)) return fail('bad_request');
      // The invitation is one of the host's, so creating the match deletes it.
      const players: [string, string] = [invite.host, user];
      return done({ matchId: createMatch('friendly', players, [setups[0], setups[1]], input) });
    },

    // --- Matchmaking ---

    async queuePoll(user, rules, input) {
      const profile = host.profileOf(user);
      if (profile === null) return fail('not_found');
      if (profile.username === null) return fail('username_missing');
      if (host.hasOpenBotMatch(user)) return fail('match_pending');
      const open = openMatchOf(user);
      if (open !== null) return done({ matchId: open.id, waitedMs: 0 });
      const setup = host.setupOf(user);
      if (setup === null) return fail('deck_invalid');
      if (!isRules(rules) || !isNewMatch(input)) return fail('bad_request');

      const now = host.now();
      const isWaiting = (e: QueueEntry): boolean => now - e.seenAt <= rules.seenMs;
      // Who was away for too long starts waiting again.
      const old = queue.get(user);
      const joinedAt = old !== undefined && isWaiting(old) ? old.joinedAt : now;
      queue.set(user, { engineVersion: input.engineVersion, joinedAt, seenAt: now });

      let best: { user: string; joinedAt: number; setup: PlayerConfig } | null = null;
      for (const [other, entry] of queue) {
        if (other === user || entry.engineVersion !== input.engineVersion) continue;
        if (!isWaiting(entry) || (best !== null && entry.joinedAt >= best.joinedAt)) continue;
        const theirs = host.profileOf(other);
        const theirSetup = host.setupOf(other);
        if (theirs === null || theirSetup === null || isBusy(other)) continue;
        const waited = now - Math.min(joinedAt, entry.joinedAt);
        const window = rules.window + Math.floor(waited / rules.stepMs) * rules.windowStep;
        if (Math.abs(theirs.elo - profile.elo) > window) continue;
        best = { user: other, joinedAt: entry.joinedAt, setup: theirSetup };
      }
      const waitedMs = now - joinedAt;
      if (best === null) return done({ matchId: null, waitedMs });
      const matchId = createMatch('ranked', [best.user, user], [best.setup, setup], input);
      return done({ matchId, waitedMs });
    },

    async queueLeave(user) {
      if (host.profileOf(user) === null) return fail('not_found');
      queue.delete(user);
      return done({ matchId: openMatchOf(user)?.id ?? null });
    },
  };

  return {
    store,
    hasId: (id) => matches.has(id) || invites.has(id),
    hasOpenMatch: (user) => openMatchOf(user) !== null,
    matchStarts,
  };
}
