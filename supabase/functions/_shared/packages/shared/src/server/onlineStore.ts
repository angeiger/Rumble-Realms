/**
 * The part of the data store for online matches (D-099); same rules as store.ts: every write
 * is one atomic step, an error means nothing was changed, SupabaseStore and MemoryStore must
 * behave identically.
 *
 * The clock is the store's (the database's `now()`): times go in and come out as milliseconds
 * relative to now, never as timestamps.
 *
 * One player has at most ONE open match, whatever its kind and side. Every method that creates
 * a match checks that for both players (`match_pending` for the caller, `opponent_busy` for the
 * other) and removes both from the queue; it also deletes the open invites of both.
 */
import type { PlayerConfig, PlayerIndex } from '../../../engine/src/index.ts';
import type { InviteInfo, OnlineBooking, OnlineMatchKind } from '../protocol.ts';
import type { MatchResult, StoreResult } from './store.ts';

/** A row of `matches` between two humans. `player_a` is engine player 0, `player_b` 1. */
export interface OnlineMatchRow {
  id: string;
  kind: OnlineMatchKind;
  seed: number;
  engine_version: number;
  player_a: string;
  player_b: string;
  /** Snapshots of both decks when the match was created. */
  setups: [PlayerConfig, PlayerConfig];
  picks: number[];
  result: MatchResult;
  /** Missed picks in a row per side. */
  missed: [number, number];
  /** Time left for the pick that is due, grace included; negative = overdue. null when over. */
  deadline_ms: number | null;
  /** Time until the current draft is visible (the battle before it is over); <= 0: open. */
  draft_ms: number;
  /** null until booked. */
  bookings: [OnlineBooking, OnlineBooking] | null;
}

export interface AppendPickInput {
  /** Number of picks the caller has seen; the pick is appended at this index. */
  expected: number;
  slot: number;
  /** New counters of missed picks. */
  missed: [number, number];
  /**
   * The pick ended the draft: time until the next draft is visible. null inside a draft (the
   * stored time stays).
   */
  draftMs: number | null;
  /** Time for the next pick, counted from the later of now and the opening of the draft. */
  turnMs: number;
}

export interface SideBooking {
  eloDelta: number;
  /** Arena the new Elo reaches (1..5); the store keeps the highest one ever reached. */
  arena: number;
  gold: number;
  withPack: boolean;
}

export interface FinishOnlineInput {
  /** Number of picks the caller has seen, as in AppendPickInput. */
  expected: number;
  /** All picks of the match. */
  picks: number[];
  /** Never 'pending'. 'abandoned' only closes the match (no bookings, both sides null). */
  result: Exclude<MatchResult, 'pending'>;
  missed: [number, number];
  /** Only for ranked matches; null for friendly and abandoned ones (profiles untouched). */
  sides: [SideBooking, SideBooking] | null;
  /**
   * If the two have finished this many ranked matches on the same day (UTC, clock of the store)
   * already, this one books no Elo, arena or pack, whatever `sides` says (`pairLimit` in both
   * bookings). Games played and gold are booked as usual. Counted in the same atomic step.
   */
  pairLimit: number;
}

export interface QueueRules {
  window: number;
  windowStep: number;
  stepMs: number;
  seenMs: number;
}

export interface NewMatchInput {
  seed: number;
  engineVersion: number;
  /** Time for the first pick. */
  turnMs: number;
}

export interface OnlineStore {
  // --- Reads ---
  /** A match between humans in which `user` plays, whatever its state. */
  getOnlineMatch(user: string, matchId: string): Promise<OnlineMatchRow | null>;
  /** The open match between humans of `user`, if any. */
  getOpenOnlineMatch(user: string): Promise<OnlineMatchRow | null>;

  // --- Running match ---
  /**
   * Appends one pick and sends the new state to both players (channel `match:<id>`).
   * Errors: match_not_found (also: `user` does not play in it), match_not_pending,
   * stale (another pick came first), bad_request.
   */
  appendPick(
    user: string,
    matchId: string,
    input: AppendPickInput,
  ): Promise<StoreResult<OnlineMatchRow>>;
  /**
   * Ends the match exactly once and books both sides: Elo (never below 0), games played,
   * highest arena, gold, reward pack. Sends the new state to both players.
   * Errors: as appendPick.
   */
  finishOnline(
    user: string,
    matchId: string,
    input: FinishOnlineInput,
  ): Promise<StoreResult<OnlineMatchRow>>;

  // --- Invitations ---
  /**
   * Opens an invitation and replaces an older one of the same host. With `to` it is a challenge
   * to this friend (player_not_found unless they are friends) and the friend is notified on
   * channel `user:<id>`. Errors: not_found, username_missing, match_pending, player_not_found,
   * stale (the code is in use: try another one), bad_request.
   */
  createInvite(
    user: string,
    input: { to: string | null; code: string; engineVersion: number; ttlMs: number },
  ): Promise<StoreResult<InviteInfo>>;
  /** The host withdraws it, or the challenged friend declines. Errors: invite_not_found. */
  cancelInvite(user: string, inviteId: string): Promise<StoreResult<{ id: string }>>;
  /**
   * Accepts the open invitation with this code: creates the friendly match (host = player A)
   * and notifies the host on channel `user:<id>`. Errors: not_found, username_missing,
   * invite_not_found (unknown, expired, used or meant for somebody else), invite_self,
   * engine_mismatch (host has another version), match_pending, opponent_busy, deck_invalid.
   */
  acceptInvite(
    user: string,
    code: string,
    input: NewMatchInput,
  ): Promise<StoreResult<{ matchId: string }>>;

  // --- Matchmaking ---
  /**
   * Enters the queue or renews the entry, then looks for the longest waiting other player with
   * the same engine version, seen within `seenMs`, whose Elo difference is within the window of
   * the longer waiting of the two. Creates the ranked match if there is one (the other player =
   * player A). A player who was matched by the other one's call gets that match.
   * Errors: not_found, username_missing, match_pending (an open bot match; an open online match
   * is returned as `matchId` instead), deck_invalid, bad_request.
   */
  queuePoll(
    user: string,
    rules: QueueRules,
    input: NewMatchInput,
  ): Promise<StoreResult<{ matchId: string | null; waitedMs: number }>>;
  /** Leaves the queue. `matchId`: a match was found in the meantime. */
  queueLeave(user: string): Promise<StoreResult<{ matchId: string | null }>>;
}

/** Index of `user` in the match, or null if the account does not play in it. */
export function sideOf(
  row: Pick<OnlineMatchRow, 'player_a' | 'player_b'>,
  user: string,
): PlayerIndex | null {
  if (row.player_a === user) return 0;
  return row.player_b === user ? 1 : null;
}
