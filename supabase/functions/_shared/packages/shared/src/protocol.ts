/**
 * Contract between the client and the server (SPEC 14.2, D-082 ff.).
 *
 * Reads: the client selects its own rows directly (Row Level Security: own rows only).
 * Writes: never directly. Every change goes through ONE Edge Function, `api`, as a POST with
 * a JSON body `{ action, ...parameters }` and the player's access token. The function answers
 * `{ ok: true, data }` or `{ ok: false, error }`, both with HTTP 200; only a missing or
 * invalid token (401) and unexpected failures (500) use other status codes, with the same body.
 *
 * This file has no runtime dependencies besides the engine and runs unchanged in the browser,
 * in Node and in Deno. Imports across packages are relative on purpose: Deno resolves them
 * without an import map (D-083).
 */
import type {
  BotLevelId,
  CardId,
  PlayerConfig,
  PlayerIndex,
  UpgradeIndex,
} from '../../engine/src/index.ts';

/** Name of the Edge Function behind all actions. */
export const API_FUNCTION = 'api';

// ---------------------------------------------------------------------------
// Errors
// ---------------------------------------------------------------------------

export const API_ERROR_CODES = [
  /** No or invalid access token. */
  'unauthorized',
  /** The body is not a valid request of the given action. */
  'bad_request',
  /** Unexpected server failure; nothing was changed. */
  'internal',
  /** Too many calls of this account in this minute; nothing was done. Try again later. */
  'rate_limited',

  /** Not 3-16 characters of a-z A-Z 0-9 _ (SPEC 9). */
  'username_invalid',
  /** Another player has this name (ignoring case). */
  'username_taken',
  /** Rejected by the word filter. */
  'username_blocked',
  /** The free change is used up (SPEC 9). */
  'username_locked',
  /** The action needs a username first (onboarding not finished). */
  'username_missing',

  /** The card is not in the player's collection. */
  'card_not_owned',
  /** The card belongs to an arena the player has not reached yet. */
  'card_not_in_pool',
  /** Not exactly four different owned cards. */
  'deck_invalid',

  /** The card is already at the highest level. */
  'max_level',
  'not_enough_copies',
  'not_enough_gold',
  'not_enough_jokers',
  /** The card level is too low for this upgrade (SPEC 7.3). */
  'level_too_low',
  'upgrade_already_unlocked',

  /** Client and server run different engine versions; the client must update first. */
  'engine_mismatch',
  /** No such match of this player. */
  'match_not_found',
  /**
   * The reported picks do not form a complete, valid match, or the bot's picks are not the
   * bot's; `detail` names the reason. 'incomplete' leaves the match open. 'bot_mismatch',
   * 'bad_picks' and 'leftover' book it as a loss without consolation gold (like giving up).
   * 'abandoned' answers a repeated report of a match that was dropped without booking.
   */
  'match_rejected',
  /**
   * The match was reported sooner than the app can have shown it. It stays open; the same
   * report is accepted later.
   */
  'report_too_early',

  /** No such pack of this player. */
  'pack_not_found',
  /** Only if the content is unknown; else `open_pack` answers with it again. */
  'pack_already_opened',

  /** No player with this username (friend_request), or no such friendship row (respond/remove). */
  'player_not_found',
  /** A friend request to oneself. */
  'friend_self',
  /** The two players are friends already. */
  'already_friends',
  /** The caller has already sent a request to this player that is still open. */
  'request_pending',
  /**
   * The caller or the other player has reached MAX_FRIENDSHIPS friends plus sent requests, or
   * the other player has as many unanswered requests, so no new request is possible.
   */
  'friend_limit',

  // --- Online matches (D-099) ---
  /** The player has an open match of another kind; it must be finished or given up first. */
  'match_pending',
  /** The other player is in a match right now. */
  'opponent_busy',
  /** Unknown, expired, used or withdrawn invitation, or one meant for somebody else. */
  'invite_not_found',
  /** One's own invitation. */
  'invite_self',
  /** It is not this player's turn, or the pick index is not the next one; read the state again. */
  'not_your_turn',
  /** The slot is not on offer. */
  'bad_slot',
  /** The turn clock of the player whose pick is due is still running. */
  'too_early',
  /** The match is over already. */
  'match_over',
] as const;

export type ApiErrorCode = (typeof API_ERROR_CODES)[number];

export interface ApiError {
  code: ApiErrorCode;
  /** Technical detail for logs and tests (English). The UI shows its own text per code. */
  detail?: string;
}

export type ApiResponse<T> = { ok: true; data: T } | { ok: false; error: ApiError };

// ---------------------------------------------------------------------------
// Shared value types
// ---------------------------------------------------------------------------

/**
 * Everything both sides need to run one bot match identically (D-084). Created by the
 * server; the human is always engine player 0, the bot player 1.
 */
export interface MatchTicket {
  matchId: string;
  /** Server-generated match seed, 0 .. 2^53 - 1. Also seeds the bot's decisions. */
  seed: number;
  engineVersion: number;
  botLevel: BotLevelId;
  /** Id of a profile in the engine's BOT_PROFILES. Deck, levels and upgrades follow from it. */
  botProfile: string;
  /** Snapshot of the player's deck with the levels and unlocked upgrades of its four cards. */
  player: PlayerConfig;
}

/** 'friendly' = by invitation, books nothing; 'ranked' = matchmaking, Elo and rewards. */
export type OnlineMatchKind = 'friendly' | 'ranked';

/**
 * Everything both apps need to run one match between two humans identically (D-099). The same
 * for both players except `me`. Players are indexed by engine player: 0 = player A.
 */
export interface OnlineTicket {
  matchId: string;
  kind: OnlineMatchKind;
  seed: number;
  engineVersion: number;
  /** Snapshots of both decks when the match was created. */
  players: [PlayerConfig, PlayerConfig];
  names: [string, string];
  /** The side of the reader. */
  me: PlayerIndex;
}

/**
 * The running state of an online match. Sent to both players on the private Realtime channel
 * `match:<id>` (event `state`) after every change, and readable from the view `online_matches`.
 * It always contains ALL picks, so a lost message is repaired by the next one.
 */
export interface OnlineMatchState {
  picks: number[];
  result: 'pending' | 'a_won' | 'b_won' | 'draw' | 'abandoned';
  /** Missed picks in a row per side; MISSED_PICKS_LIMIT ends the match. */
  missed: [number, number];
  /**
   * Milliseconds left for the pick that is due, counted from now, PICK_GRACE_MS included
   * (negative = overdue). null when the match is over.
   */
  deadlineMs: number | null;
  /** Milliseconds until the current draft opens (the battle before it is shown); <= 0: open. */
  draftMs: number;
}

/** What was booked for one side of a finished ranked match. */
export interface OnlineBooking {
  eloDelta: number;
  gold: number;
  arenaUnlocked: boolean;
  packId: string | null;
  /** The two have played PAIR_DAILY_MATCHES ranked matches today: no Elo change, no pack. */
  pairLimit: boolean;
}

/**
 * Why a ranked match gave less than usual:
 * - `early_end`: it ended before PACK_MIN_ROUNDS rounds, so the winner gets no pack.
 * - `pair_limit`: see `OnlineBooking.pairLimit`.
 */
export type NoRewardReason = 'early_end' | 'pair_limit';

/** An open invitation as its host and the challenged friend see it. */
export interface InviteInfo {
  id: string;
  /** For the link `/join/<code>`; the challenged friend accepts with it as well. */
  code: string;
  hostId: string;
  hostName: string;
  /** null = invitation link for anybody. */
  toId: string | null;
  toName: string | null;
  expiresMs: number;
}

/** Content of an opened pack (SPEC 7.4); stored in `packs.contents`. */
export type PackReward =
  | { kind: 'cards'; card: CardId; copies: number }
  | { kind: 'gold'; gold: number }
  | { kind: 'jokers'; jokers: number };

/** State of a friendship row (SPEC 14.1). A declined request or a removed friend has no row. */
export type FriendshipStatus = 'pending' | 'accepted';

/** Public fields of another player (the view `public_profiles`). */
export interface FriendInfo {
  id: string;
  username: string;
  elo: number;
  highestArena: number;
}

/** Result of a match from the point of view of the reporting player. */
export type MatchOutcome = 'win' | 'loss' | 'draw';

// ---------------------------------------------------------------------------
// Actions
// ---------------------------------------------------------------------------

export interface ApiActions {
  /**
   * First call: sets the name and grants the welcome pack (SPEC 9). Later calls rename;
   * one rename is free, after that the name is locked.
   */
  set_username: {
    request: { username: string };
    response: { username: string; welcomePackId: string | null };
  };
  /** Exactly four different owned cards (SPEC 7.1). */
  set_deck: {
    request: { cards: CardId[] };
    response: { cards: CardId[] };
  };
  /** Spends copies and gold to raise the card by one level (SPEC 7.2). */
  level_up_card: {
    request: { card: CardId };
    response: { card: CardId; level: number; copies: number; gold: number };
  };
  /** Spends gold to unlock one upgrade of an owned card (SPEC 7.3). */
  unlock_upgrade: {
    request: { card: CardId; upgrade: UpgradeIndex };
    response: { card: CardId; unlockedUpgrades: number; gold: number };
  };
  /**
   * Turns jokers into `copies` copies of a card from the unlocked arenas; unlocks the card
   * if the player does not own it yet (SPEC 7.4).
   */
  spend_jokers: {
    request: { card: CardId; copies: number };
    response: { card: CardId; copies: number; jokers: number };
  };
  /**
   * Starts a bot match. If the player still has an unfinished match:
   * - `pending: 'resume'` (default) returns that match again (`resumed: true`), unless it was
   *   created by another engine version; then it is dropped without Elo change and a new
   *   match is created.
   * - `pending: 'forfeit'` books it as a loss and creates a new match.
   */
  create_match: {
    request: { botLevel: BotLevelId; engineVersion: number; pending?: 'resume' | 'forfeit' };
    response: { ticket: MatchTicket; resumed: boolean };
  };
  /**
   * Reports a finished match: all picks of both players in order (like the engine's
   * `MatchState.picks`). The server replays the match, checks the bot's picks and books Elo
   * and reward. Reporting a match again returns the booked result (`repeated: true`). A
   * report that can never become valid is answered with `match_rejected` and counts as a loss.
   * A report that comes sooner than the app can show the match gives `report_too_early`.
   *
   * For an online match the server knows the result already: the report only asks for the
   * booking from the caller's side (`repeated: true`, picks ignored; `match_rejected` with
   * 'incomplete' while it is still running).
   */
  report_match: {
    request: { matchId: string; picks: number[] };
    response: {
      outcome: MatchOutcome;
      eloDelta: number;
      /** Elo after booking. */
      elo: number;
      /** Highest arena after booking, and whether this match unlocked it. */
      highestArena: number;
      arenaUnlocked: boolean;
      /** Consolation gold granted (0 after a win). */
      gold: number;
      /** The unopened reward pack after a win, else null. */
      packId: string | null;
      repeated: boolean;
      /** Only if there is a reason to show (ranked matches; missing from older servers). */
      noReward?: NoRewardReason;
    };
  };
  /**
   * Rolls and books the content of an unopened pack (SPEC 7.4). For an opened pack it gives the
   * same answer again and books nothing, because the first answer may have been lost.
   */
  open_pack: {
    request: { packId: string };
    response: { reward: PackReward; cardUnlocked: boolean };
  };
  /**
   * Sends a friend request to the player with this username (ignoring case, SPEC 10, D-094).
   * If that player has already sent the caller a request, it is accepted instead
   * (`status: 'accepted'`). Needs a username of its own (`username_missing`).
   * Errors: player_not_found, friend_self, already_friends, request_pending, friend_limit.
   */
  friend_request: {
    request: { username: string };
    response: { friend: FriendInfo; status: FriendshipStatus };
  };
  /**
   * Answers a request the caller has received from `playerId`: accept makes both friends,
   * decline deletes the request. Errors: player_not_found (no open request from this player).
   */
  friend_respond: {
    request: { playerId: string; accept: boolean };
    response: { playerId: string; status: FriendshipStatus | 'declined' };
  };
  /**
   * Removes a friend, or withdraws a request the caller has sent (deletes the row; the other
   * side is not notified). Errors: player_not_found (no such row).
   */
  friend_remove: {
    request: { playerId: string };
    response: { playerId: string };
  };

  // --- Online matches (SPEC 8.2, 14.3, D-099). Errors all of them can give: engine_mismatch
  // (where a version is sent), username_missing, match_not_found (not a player of this match).
  /**
   * Opens an invitation: a challenge to a friend (`friendId`) or a link for anybody. Replaces
   * the caller's older one. Errors: match_pending, player_not_found (not a friend).
   */
  invite_create: {
    request: { engineVersion: number; friendId?: string };
    response: { invite: InviteInfo };
  };
  /** The host withdraws the invitation, or the challenged friend declines. Errors: invite_not_found. */
  invite_cancel: {
    request: { inviteId: string };
    response: { inviteId: string };
  };
  /**
   * Accepts an invitation by its code and creates the friendly match.
   * Errors: invite_not_found, invite_self, match_pending, opponent_busy.
   */
  invite_accept: {
    request: { engineVersion: number; code: string };
    response: { matchId: string };
  };
  /**
   * Searches a ranked opponent; the client repeats it every QUEUE_POLL_MS. After
   * QUEUE_BOT_AFTER_MS without a human the player gets a bot match (`bot`).
   * Errors: match_pending (open bot match).
   */
  queue_poll: {
    request: { engineVersion: number };
    response:
      | { state: 'waiting'; waitedMs: number }
      | { state: 'matched'; matchId: string }
      | { state: 'bot'; ticket: MatchTicket };
  };
  /** Stops searching. `matchId`: an opponent was found in the meantime, the match is on. */
  queue_leave: {
    request: Record<never, never>;
    response: { matchId: string | null };
  };
  /**
   * Plays the pick number `pickIndex` (0-based over the whole match). Sending the same pick
   * again is answered like the first time. Errors: not_your_turn, bad_slot, match_over.
   */
  match_pick: {
    request: { matchId: string; pickIndex: number; slot: number };
    response: { state: OnlineMatchState };
  };
  /**
   * Claims that the time for pick `pickIndex` is up. The server checks its own clock and plays
   * a random slot for the player whose pick is due, or ends the match (MISSED_PICKS_LIMIT,
   * STALE_MATCH_MS). If that pick has been made meanwhile, it just answers the current state.
   * Errors: too_early.
   */
  match_timeout: {
    request: { matchId: string; pickIndex: number };
    response: { state: OnlineMatchState };
  };
  /** Gives up. On a match that is over it just answers the state. */
  match_forfeit: {
    request: { matchId: string };
    response: { state: OnlineMatchState };
  };
}

export type ApiAction = keyof ApiActions;
export type ApiRequestOf<A extends ApiAction> = ApiActions[A]['request'];
export type ApiResponseOf<A extends ApiAction> = ApiActions[A]['response'];

/** The JSON body of a call. */
export type ApiCall = { [A in ApiAction]: { action: A } & ApiRequestOf<A> }[ApiAction];

export const API_ACTIONS: readonly ApiAction[] = [
  'set_username',
  'set_deck',
  'level_up_card',
  'unlock_upgrade',
  'spend_jokers',
  'create_match',
  'report_match',
  'open_pack',
  'friend_request',
  'friend_respond',
  'friend_remove',
  'invite_create',
  'invite_cancel',
  'invite_accept',
  'queue_poll',
  'queue_leave',
  'match_pick',
  'match_timeout',
  'match_forfeit',
];

// ---------------------------------------------------------------------------
// Rows the client reads directly (snake_case like the database columns)
// ---------------------------------------------------------------------------

export interface ProfileRow {
  id: string;
  /** null until chosen during onboarding. */
  username: string | null;
  username_changes: number;
  elo: number;
  highest_arena: number;
  gold: number;
  jokers: number;
  games_played: number;
}

export interface PlayerCardRow {
  card_id: string;
  level: number;
  copies: number;
  /** Bit mask 0..7, bit i = upgrade i. */
  unlocked_upgrades: number;
}

export interface DeckRow {
  cards: string[];
}

export interface PackRow {
  id: string;
  /** 'match' = reward for a win, 'welcome' = the onboarding pack. */
  kind: 'match' | 'welcome';
  match_id: string | null;
  opened: boolean;
  contents: PackReward | null;
  /** Whether opening it unlocked the card; null while unopened and for packs opened long ago. */
  card_unlocked: boolean | null;
}

/** A row of `friendships` (readable by both sides). `user_id` sent the request. */
export interface FriendshipRow {
  user_id: string;
  friend_id: string;
  status: FriendshipStatus;
  created_at: string;
}

/** A row of the view `public_profiles` (readable by every signed-in player). */
export interface PublicProfileRow {
  id: string;
  /** null until chosen during onboarding; such players are left out of lists. */
  username: string | null;
  elo: number;
  highest_arena: number;
}

/** The columns of `matches` a client needs to resume its unfinished match. */
export interface PendingMatchRow {
  id: string;
  seed: number;
  engine_version: number;
  bot_level: BotLevelId;
  bot_profile: string;
  setup: PlayerConfig;
}

/** A row of the view `online_matches` (own matches only); see OnlineTicket, OnlineMatchState. */
export interface OnlineMatchViewRow {
  id: string;
  kind: OnlineMatchKind;
  seed: number;
  engine_version: number;
  player_a: string;
  player_b: string;
  name_a: string;
  name_b: string;
  setup_a: PlayerConfig;
  setup_b: PlayerConfig;
  picks: number[];
  result: OnlineMatchState['result'];
  missed_a: number;
  missed_b: number;
  deadline_ms: number | null;
  draft_ms: number;
}

/** A row of the view `open_invites`: open invitations of the reader and challenges to them. */
export interface OpenInviteRow {
  id: string;
  code: string;
  host_id: string;
  host_name: string;
  to_id: string | null;
  to_name: string | null;
  expires_ms: number;
}

/**
 * Private Realtime channels, broadcast by the database only. Clients may listen to their own.
 * `match:<matchId>`: event `state` with an OnlineMatchState. `user:<accountId>`: event `invite`
 * (a challenge was sent or withdrawn; read `open_invites` again) and event `match` with
 * `{ matchId }` (the invitation was accepted).
 */
export const matchChannel = (matchId: string): string => `match:${matchId}`;
export const userChannel = (accountId: string): string => `user:${accountId}`;
