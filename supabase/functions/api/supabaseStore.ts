/**
 * The Store and OnlineStore ports (packages/shared/src/server/store.ts and onlineStore.ts) on
 * the Supabase database.
 *
 * - Reads: plain selects with the admin client. The admin client bypasses Row Level Security,
 *   so EVERY read filters on the account id itself (user_id / player_a / id).
 * - Writes: exactly one SQL function `rr_*` per method (PostgREST RPC, supabase/migrations).
 *   A guard failure of the function (SQLSTATE P0001, message `rr:<code>`) becomes
 *   `{ ok: false, code }` if `<code>` is one of STORE_ERROR_CODES. Everything else (network,
 *   unknown SQL errors, unexpected rows) is thrown; the function answers it with 500.
 * - Matches between humans are read with functions, too: their remaining times come from the
 *   clock of the database.
 *
 * The client type is the small part of supabase-js this file uses, so tests can fake it.
 */
import { STORE_ERROR_CODES } from '../_shared/packages/shared/src/index.ts';
import type { BotLevelId, PlayerConfig } from '../_shared/packages/engine/src/index.ts';
import type {
  AppendPickInput,
  FinishMatchInput,
  FinishMatchOutput,
  FinishOnlineInput,
  FriendInfo,
  FriendshipStatus,
  InviteInfo,
  MatchResult,
  MatchRow,
  NewMatchInput,
  OnlineBooking,
  OnlineMatchRow,
  OnlineStore,
  PackReward,
  PackRow,
  PlayerCardRow,
  ProfileRow,
  QueueRules,
  Store,
  StoreErrorCode,
  StoreResult,
} from '../_shared/packages/shared/src/index.ts';

// ---------------------------------------------------------------------------
// The client (subset of supabase-js)
// ---------------------------------------------------------------------------

export interface DbError {
  code?: string;
  message: string;
}

export interface DbResult {
  data: unknown;
  error: DbError | null;
}

export interface DbFilter extends PromiseLike<DbResult> {
  eq(column: string, value: string): DbFilter;
  maybeSingle(): PromiseLike<DbResult>;
}

export interface DbClient {
  from(table: string): { select(columns: string): DbFilter };
  rpc(fn: string, args: Record<string, unknown>): PromiseLike<DbResult>;
}

// ---------------------------------------------------------------------------
// Columns and row mapping
// ---------------------------------------------------------------------------

const PROFILE_COLUMNS =
  'id, username, username_changes, elo, highest_arena, gold, jokers, games_played';
const CARD_COLUMNS = 'card_id, level, copies, unlocked_upgrades';
const MATCH_COLUMNS =
  'id, seed, engine_version, bot_level, bot_profile, setup, result, elo_delta_a';
const PACK_COLUMNS = 'id, kind, match_id, opened, contents, card_unlocked';

const MATCH_RESULTS: readonly MatchResult[] = ['pending', 'a_won', 'b_won', 'draw', 'abandoned'];
const FRIENDSHIP_STATES: readonly FriendshipStatus[] = ['pending', 'accepted'];

type Row = Record<string, unknown>;

function unexpected(what: string): Error {
  return new Error(`SupabaseStore: unexpected ${what}`);
}

function isRow(value: unknown): value is Row {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function str(row: Row, key: string): string {
  const value = row[key];
  if (typeof value !== 'string') throw unexpected(`${key}`);
  return value;
}

function strOrNull(row: Row, key: string): string | null {
  const value = row[key];
  if (value === null) return null;
  if (typeof value !== 'string') throw unexpected(`${key}`);
  return value;
}

function int(row: Row, key: string): number {
  const value = row[key];
  if (typeof value !== 'number' || !Number.isSafeInteger(value)) throw unexpected(`${key}`);
  return value;
}

function intOrNull(row: Row, key: string): number | null {
  return row[key] === null ? null : int(row, key);
}

function bool(row: Row, key: string): boolean {
  const value = row[key];
  if (typeof value !== 'boolean') throw unexpected(`${key}`);
  return value;
}

function profileOf(row: Row): ProfileRow {
  return {
    id: str(row, 'id'),
    username: strOrNull(row, 'username'),
    username_changes: int(row, 'username_changes'),
    elo: int(row, 'elo'),
    highest_arena: int(row, 'highest_arena'),
    gold: int(row, 'gold'),
    jokers: int(row, 'jokers'),
    games_played: int(row, 'games_played'),
  };
}

function cardOf(row: Row): PlayerCardRow {
  return {
    card_id: str(row, 'card_id'),
    level: int(row, 'level'),
    copies: int(row, 'copies'),
    unlocked_upgrades: int(row, 'unlocked_upgrades'),
  };
}

/**
 * `matches.setup` as an engine PlayerConfig. Only the shape is checked here; the engine checks
 * the content when the match is replayed (an unusable setup gives `bad_ticket`).
 */
function setupOf(value: unknown): PlayerConfig {
  if (!isRow(value) || !Array.isArray(value.deck) || !isRow(value.levels)) {
    throw unexpected('setup');
  }
  const setup = { deck: value.deck, levels: value.levels } as PlayerConfig;
  if (value.upgrades !== undefined && value.upgrades !== null) {
    if (!isRow(value.upgrades)) throw unexpected('setup.upgrades');
    setup.upgrades = value.upgrades as NonNullable<PlayerConfig['upgrades']>;
  }
  return setup;
}

function resultOf(value: unknown): MatchResult {
  if (typeof value !== 'string' || !(MATCH_RESULTS as readonly string[]).includes(value)) {
    throw unexpected('result');
  }
  return value as MatchResult;
}

function matchOf(row: Row, result?: MatchResult): MatchRow {
  return {
    id: str(row, 'id'),
    seed: int(row, 'seed'),
    engine_version: int(row, 'engine_version'),
    // Checked by the table constraint; a level the engine does not know is handled by the
    // handlers (the match is dropped).
    bot_level: str(row, 'bot_level') as BotLevelId,
    bot_profile: str(row, 'bot_profile'),
    setup: setupOf(row.setup),
    result: result ?? resultOf(row.result),
    elo_delta_a: result === undefined ? intOrNull(row, 'elo_delta_a') : null,
  };
}

function friendshipStatusOf(value: unknown): FriendshipStatus {
  if (typeof value !== 'string' || !(FRIENDSHIP_STATES as readonly string[]).includes(value)) {
    throw unexpected('friendship status');
  }
  return value as FriendshipStatus;
}

function friendOf(row: Row): FriendInfo {
  return {
    id: str(row, 'friend_id'),
    username: str(row, 'username'),
    elo: int(row, 'elo'),
    highestArena: int(row, 'highest_arena'),
  };
}

/** An array of exactly two entries (player A, player B), each read by `read`. */
function pairOf<T>(value: unknown, what: string, read: (entry: unknown) => T): [T, T] {
  if (!Array.isArray(value) || value.length !== 2) throw unexpected(what);
  return [read(value[0]), read(value[1])];
}

function countOf(value: unknown): number {
  if (typeof value !== 'number' || !Number.isSafeInteger(value) || value < 0) {
    throw unexpected('count');
  }
  return value;
}

function bookingOf(value: unknown): OnlineBooking {
  if (!isRow(value)) throw unexpected('booking');
  return {
    eloDelta: int(value, 'eloDelta'),
    gold: int(value, 'gold'),
    arenaUnlocked: bool(value, 'arenaUnlocked'),
    packId: strOrNull(value, 'packId'),
    // Missing in matches booked before this limit existed.
    pairLimit: value.pairLimit === true,
  };
}

/** The JSON object of the SQL function rr_online_match. */
function onlineMatchOf(value: unknown): OnlineMatchRow {
  if (!isRow(value)) throw unexpected('online match');
  const kind = str(value, 'kind');
  if (kind !== 'friendly' && kind !== 'ranked') throw unexpected('match kind');
  if (!Array.isArray(value.picks)) throw unexpected('picks');
  return {
    id: str(value, 'id'),
    kind,
    seed: int(value, 'seed'),
    engine_version: int(value, 'engine_version'),
    player_a: str(value, 'player_a'),
    player_b: str(value, 'player_b'),
    setups: pairOf(value.setups, 'setups', setupOf),
    picks: value.picks.map(countOf),
    result: resultOf(value.result),
    missed: pairOf(value.missed, 'missed', countOf),
    deadline_ms: intOrNull(value, 'deadline_ms'),
    draft_ms: int(value, 'draft_ms'),
    bookings: value.bookings === null ? null : pairOf(value.bookings, 'bookings', bookingOf),
  };
}

/** The same or null (no such match). */
function onlineMatchOrNull(value: unknown): OnlineMatchRow | null {
  return value === null ? null : onlineMatchOf(value);
}

function inviteOf(row: Row): InviteInfo {
  return {
    id: str(row, 'id'),
    code: str(row, 'code'),
    hostId: str(row, 'host_id'),
    hostName: str(row, 'host_name'),
    toId: strOrNull(row, 'to_id'),
    toName: strOrNull(row, 'to_name'),
    expiresMs: int(row, 'expires_ms'),
  };
}

function packOf(row: Row): PackRow {
  const kind = str(row, 'kind');
  if (kind !== 'match' && kind !== 'welcome') throw unexpected('pack kind');
  const contents = row.contents;
  if (contents !== null && !isRow(contents)) throw unexpected('pack contents');
  return {
    id: str(row, 'id'),
    kind,
    match_id: strOrNull(row, 'match_id'),
    opened: bool(row, 'opened'),
    // Written only by rr_open_pack, which stores exactly the PackReward shapes.
    contents: contents as PackReward | null,
    card_unlocked: row.card_unlocked === null ? null : bool(row, 'card_unlocked'),
  };
}

// ---------------------------------------------------------------------------
// Errors
// ---------------------------------------------------------------------------

const RR_ERROR = /^rr:([a-z_]+)$/;

/** The store code of a guard failure of an `rr_*` function, or null for anything else. */
export function storeCodeOf(error: DbError): StoreErrorCode | null {
  if (error.code !== 'P0001') return null;
  const match = RR_ERROR.exec(error.message);
  const code = match?.[1];
  return code !== undefined && (STORE_ERROR_CODES as readonly string[]).includes(code)
    ? (code as StoreErrorCode)
    : null;
}

function dbFailure(what: string, error: DbError): Error {
  // Code and message only: `details` of a SQL error can contain row values.
  return new Error(`SupabaseStore: ${what} failed (${error.code ?? 'no code'}): ${error.message}`);
}

// ---------------------------------------------------------------------------
// The store
// ---------------------------------------------------------------------------

export class SupabaseStore implements Store, OnlineStore {
  readonly #db: DbClient;

  constructor(db: DbClient) {
    this.#db = db;
  }

  countCall(user: string, limit: number): Promise<boolean> {
    const fn = 'rr_count_call';
    return this.#read(fn, { p_user: user, p_limit: limit }, (data) => {
      if (typeof data !== 'boolean') throw unexpected(`result of ${fn}`);
      return data;
    });
  }

  // --- Reads ---

  async #one(table: string, columns: string, filters: [string, string][]): Promise<Row | null> {
    let query = this.#db.from(table).select(columns);
    for (const [column, value] of filters) query = query.eq(column, value);
    const { data, error } = await query.maybeSingle();
    if (error !== null) throw dbFailure(`select ${table}`, error);
    if (data === null) return null;
    if (!isRow(data)) throw unexpected(`${table} row`);
    return data;
  }

  async getProfile(user: string): Promise<ProfileRow | null> {
    const row = await this.#one('profiles', PROFILE_COLUMNS, [['id', user]]);
    return row === null ? null : profileOf(row);
  }

  async getCards(user: string): Promise<PlayerCardRow[]> {
    const { data, error } = await this.#db
      .from('player_cards')
      .select(CARD_COLUMNS)
      .eq('user_id', user);
    if (error !== null) throw dbFailure('select player_cards', error);
    if (!Array.isArray(data)) throw unexpected('player_cards rows');
    return data.map((row: unknown) => {
      if (!isRow(row)) throw unexpected('player_cards row');
      return cardOf(row);
    });
  }

  async getPendingMatch(user: string): Promise<MatchRow | null> {
    const row = await this.#one('matches', MATCH_COLUMNS, [
      ['player_a', user],
      ['kind', 'bot'],
      ['result', 'pending'],
    ]);
    return row === null ? null : matchOf(row);
  }

  async getMatch(user: string, matchId: string): Promise<MatchRow | null> {
    const row = await this.#one('matches', MATCH_COLUMNS, [
      ['id', matchId],
      ['player_a', user],
      ['kind', 'bot'],
    ]);
    return row === null ? null : matchOf(row);
  }

  async getPack(user: string, packId: string): Promise<PackRow | null> {
    const row = await this.#one('packs', PACK_COLUMNS, [
      ['id', packId],
      ['user_id', user],
    ]);
    return row === null ? null : packOf(row);
  }

  async getPackOfMatch(user: string, matchId: string): Promise<PackRow | null> {
    const row = await this.#one('packs', PACK_COLUMNS, [
      ['match_id', matchId],
      ['user_id', user],
    ]);
    return row === null ? null : packOf(row);
  }

  // --- Writes ---

  /** Calls `fn`; a guard failure gives its code, the result is passed to `map`. */
  async #call<T>(
    fn: string,
    args: Record<string, unknown>,
    map: (data: unknown) => T,
  ): Promise<StoreResult<T>> {
    const { data, error } = await this.#db.rpc(fn, args);
    if (error !== null) {
      const code = storeCodeOf(error);
      if (code === null) throw dbFailure(fn, error);
      return { ok: false, code };
    }
    return { ok: true, value: map(data) };
  }

  /** The single row of a `returns table (...)` function. */
  static #single(fn: string, data: unknown): Row {
    if (!Array.isArray(data) || data.length !== 1 || !isRow(data[0])) {
      throw unexpected(`result of ${fn}`);
    }
    return data[0];
  }

  setUsername(user: string, username: string, freeRenames: number) {
    const fn = 'rr_set_username';
    return this.#call(
      fn,
      { p_user: user, p_username: username, p_free_renames: freeRenames },
      (data) => {
        const row = SupabaseStore.#single(fn, data);
        return { username: str(row, 'username'), welcomePackId: strOrNull(row, 'welcome_pack_id') };
      },
    );
  }

  setDeck(user: string, cards: string[]) {
    const fn = 'rr_set_deck';
    return this.#call(fn, { p_user: user, p_cards: cards }, (data) => {
      if (!Array.isArray(data) || !data.every((c) => typeof c === 'string')) {
        throw unexpected(`result of ${fn}`);
      }
      return { cards: data as string[] };
    });
  }

  levelUpCard(user: string, card: string, fromLevel: number, copies: number, gold: number) {
    const fn = 'rr_level_up_card';
    return this.#call(
      fn,
      { p_user: user, p_card: card, p_from_level: fromLevel, p_copies: copies, p_gold: gold },
      (data) => {
        const row = SupabaseStore.#single(fn, data);
        return { level: int(row, 'level'), copies: int(row, 'copies'), gold: int(row, 'gold') };
      },
    );
  }

  unlockUpgrade(user: string, card: string, upgrade: number, minLevel: number, gold: number) {
    const fn = 'rr_unlock_upgrade';
    return this.#call(
      fn,
      { p_user: user, p_card: card, p_upgrade: upgrade, p_min_level: minLevel, p_gold: gold },
      (data) => {
        const row = SupabaseStore.#single(fn, data);
        return { unlockedUpgrades: int(row, 'unlocked_upgrades'), gold: int(row, 'gold') };
      },
    );
  }

  spendJokers(user: string, card: string, copies: number, jokers: number) {
    const fn = 'rr_spend_jokers';
    return this.#call(
      fn,
      { p_user: user, p_card: card, p_copies: copies, p_jokers: jokers },
      (data) => {
        const row = SupabaseStore.#single(fn, data);
        return {
          copies: int(row, 'copies'),
          jokers: int(row, 'jokers'),
          cardUnlocked: bool(row, 'card_unlocked'),
        };
      },
    );
  }

  createMatch(
    user: string,
    botLevel: BotLevelId,
    botProfile: string,
    seed: number,
    engineVersion: number,
  ) {
    const fn = 'rr_create_match';
    return this.#call(
      fn,
      {
        p_user: user,
        p_bot_level: botLevel,
        p_bot_profile: botProfile,
        p_seed: seed,
        p_engine_version: engineVersion,
      },
      // The function returns the new row without result and Elo: a new match is pending.
      (data) => matchOf(SupabaseStore.#single(fn, data), 'pending'),
    );
  }

  finishMatch(
    user: string,
    matchId: string,
    input: FinishMatchInput,
  ): Promise<StoreResult<FinishMatchOutput>> {
    const fn = 'rr_finish_match';
    return this.#call(
      fn,
      {
        p_user: user,
        p_match: matchId,
        p_result: input.result,
        p_picks: input.picks,
        p_elo_delta: input.eloDelta,
        p_arena: input.arena,
        p_gold: input.gold,
        p_with_pack: input.withPack,
        p_min_age_ms: input.minAgeMs,
      },
      (data) => {
        const row = SupabaseStore.#single(fn, data);
        return {
          elo: int(row, 'elo'),
          highestArena: int(row, 'highest_arena'),
          arenaUnlocked: bool(row, 'arena_unlocked'),
          gold: int(row, 'gold'),
          packId: strOrNull(row, 'pack_id'),
        };
      },
    );
  }

  openPack(user: string, packId: string, contents: PackReward) {
    const fn = 'rr_open_pack';
    return this.#call(fn, { p_user: user, p_pack: packId, p_contents: contents }, (data) => {
      const row = SupabaseStore.#single(fn, data);
      return { cardUnlocked: bool(row, 'card_unlocked') };
    });
  }

  requestFriend(user: string, username: string, maxRows: number) {
    const fn = 'rr_friend_request';
    return this.#call(fn, { p_user: user, p_username: username, p_max_rows: maxRows }, (data) => {
      const row = SupabaseStore.#single(fn, data);
      return { friend: friendOf(row), status: friendshipStatusOf(row.status) };
    });
  }

  respondFriend(user: string, from: string, accept: boolean) {
    const fn = 'rr_friend_respond';
    return this.#call(fn, { p_user: user, p_from: from, p_accept: accept }, (data) => {
      // A scalar function: PostgREST returns the text itself.
      if (data !== 'accepted' && data !== 'declined') throw unexpected(`result of ${fn}`);
      const status: 'accepted' | 'declined' = data;
      return { status };
    });
  }

  removeFriend(user: string, other: string) {
    const fn = 'rr_friend_remove';
    return this.#call(fn, { p_user: user, p_other: other }, (data) => ({
      status: friendshipStatusOf(data),
    }));
  }

  // --- Online matches: reads ---

  /** Calls a function that has no guard failures, so every error is thrown. */
  async #read<T>(fn: string, args: Record<string, unknown>, map: (data: unknown) => T): Promise<T> {
    const { data, error } = await this.#db.rpc(fn, args);
    if (error !== null) throw dbFailure(fn, error);
    return map(data);
  }

  getOnlineMatch(user: string, matchId: string): Promise<OnlineMatchRow | null> {
    return this.#read('rr_online_match', { p_user: user, p_match: matchId }, onlineMatchOrNull);
  }

  getOpenOnlineMatch(user: string): Promise<OnlineMatchRow | null> {
    return this.#read('rr_open_online_match', { p_user: user }, onlineMatchOrNull);
  }

  // --- Online matches: writes ---

  appendPick(user: string, matchId: string, input: AppendPickInput) {
    return this.#call(
      'rr_append_pick',
      {
        p_user: user,
        p_match: matchId,
        p_expected: input.expected,
        p_slot: input.slot,
        p_missed: input.missed,
        p_draft_ms: input.draftMs,
        p_turn_ms: input.turnMs,
      },
      onlineMatchOf,
    );
  }

  finishOnline(user: string, matchId: string, input: FinishOnlineInput) {
    const { sides } = input;
    return this.#call(
      'rr_finish_online',
      {
        p_user: user,
        p_match: matchId,
        p_expected: input.expected,
        p_picks: input.picks,
        p_result: input.result,
        p_missed: input.missed,
        // One array per value, player A first; all null if nothing is booked.
        p_elo_deltas: sides?.map((s) => s.eloDelta) ?? null,
        p_arenas: sides?.map((s) => s.arena) ?? null,
        p_golds: sides?.map((s) => s.gold) ?? null,
        p_packs: sides?.map((s) => s.withPack) ?? null,
        p_pair_limit: input.pairLimit,
      },
      onlineMatchOf,
    );
  }

  createInvite(
    user: string,
    input: { to: string | null; code: string; engineVersion: number; ttlMs: number },
  ) {
    const fn = 'rr_invite_create';
    return this.#call(
      fn,
      {
        p_user: user,
        p_to: input.to,
        p_code: input.code,
        p_engine_version: input.engineVersion,
        p_ttl_ms: input.ttlMs,
      },
      (data) => inviteOf(SupabaseStore.#single(fn, data)),
    );
  }

  cancelInvite(user: string, inviteId: string) {
    const fn = 'rr_invite_cancel';
    return this.#call(fn, { p_user: user, p_invite: inviteId }, (data) => {
      if (typeof data !== 'string') throw unexpected(`result of ${fn}`);
      return { id: data };
    });
  }

  acceptInvite(user: string, code: string, input: NewMatchInput) {
    const fn = 'rr_invite_accept';
    return this.#call(
      fn,
      {
        p_user: user,
        p_code: code,
        p_seed: input.seed,
        p_engine_version: input.engineVersion,
        p_turn_ms: input.turnMs,
      },
      (data) => {
        if (typeof data !== 'string') throw unexpected(`result of ${fn}`);
        return { matchId: data };
      },
    );
  }

  queuePoll(user: string, rules: QueueRules, input: NewMatchInput) {
    const fn = 'rr_queue_poll';
    return this.#call(
      fn,
      {
        p_user: user,
        p_window: rules.window,
        p_window_step: rules.windowStep,
        p_step_ms: rules.stepMs,
        p_seen_ms: rules.seenMs,
        p_seed: input.seed,
        p_engine_version: input.engineVersion,
        p_turn_ms: input.turnMs,
      },
      (data) => {
        const row = SupabaseStore.#single(fn, data);
        return { matchId: strOrNull(row, 'match_id'), waitedMs: int(row, 'waited_ms') };
      },
    );
  }

  queueLeave(user: string) {
    const fn = 'rr_queue_leave';
    return this.#call(fn, { p_user: user }, (data) => {
      if (data !== null && typeof data !== 'string') throw unexpected(`result of ${fn}`);
      return { matchId: data };
    });
  }
}
