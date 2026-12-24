/**
 * The Store port (store.ts) in memory: for the handler tests and for the client's local mode
 * without a server. It follows the SQL functions `rr_*` of the database (supabase/migrations)
 * rule by rule: the same guards, the same error codes in the same order, and every write
 * method changes all of its rows or none (all checks run before the first change).
 *
 * The state can be saved as plain JSON (`snapshot`) and loaded again
 * (`createMemoryStore({ data })`); loading checks every row like the table constraints and
 * drops what does not fit, unusable data gives an empty store.
 *
 * The online part (OnlineStore) is in memoryOnline.ts. Its rows (matches between humans,
 * invitations, queue) are NOT part of the snapshot: the local mode has only one player.
 *
 * No runtime dependencies besides the engine; runs in the browser, in Node and in Deno.
 */
import {
  ALL_UPGRADES_MASK,
  ARENAS,
  BOT_LEVELS,
  DECK_SIZE,
  ELO,
  MAX_LEVEL,
  STARTER_CARDS,
  STARTER_COPIES,
  STARTER_DECK,
  UPGRADES_PER_CARD,
} from '../../../engine/src/index.ts';
import type { BotLevelId, CardId, PlayerConfig } from '../../../engine/src/index.ts';
import type {
  DeckRow,
  FriendshipStatus,
  PackReward,
  PackRow,
  PlayerCardRow,
  ProfileRow,
} from '../protocol.ts';
import { USERNAME_PATTERN } from '../username.ts';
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
import { createMemoryOnline } from './memoryOnline.ts';
import type { OnlineStore, SideBooking } from './onlineStore.ts';
import type { FinishMatchInput, FinishMatchOutput, MatchResult, MatchRow, Store } from './store.ts';

// ---------------------------------------------------------------------------
// Limits of the database columns (supabase/migrations, section 1)
// ---------------------------------------------------------------------------

/** `player_cards.card_id` and every deck slot: format only, like the table constraint. */
const CARD_ID_PATTERN = /^[a-z][a-z0-9_]{0,31}$/;
/** `matches.bot_profile`. */
const BOT_PROFILE_PATTERN = /^[a-z][a-z0-9-]{0,47}$/;
const FIRST_ARENA = ARENAS[0]?.id ?? 1;
const LAST_ARENA = ARENAS[ARENAS.length - 1]?.id ?? FIRST_ARENA;
const MATCH_RESULTS: readonly MatchResult[] = ['pending', 'a_won', 'b_won', 'draw', 'abandoned'];
/** How often a new id is drawn when the generator returns one that is already in use. */
const ID_ATTEMPTS = 100;

/** Version of the JSON layout of `MemoryStoreData`. */
export const MEMORY_STORE_FORMAT = 1;

// ---------------------------------------------------------------------------
// Data
// ---------------------------------------------------------------------------

export interface MemoryCardRow extends PlayerCardRow {
  user_id: string;
}

export interface MemoryDeckRow extends DeckRow {
  user_id: string;
}

export interface MemoryMatchRow extends MatchRow {
  player_a: string;
  /** All picks of both players as booked; [] while pending. */
  picks: number[];
  /** By the clock of the store in milliseconds; 0 in snapshots from before this field. */
  created_at: number;
}

export interface MemoryPackRow extends PackRow {
  user_id: string;
}

/** A row of `friendships` (without `created_at`, which nobody reads here). */
export interface MemoryFriendshipRow {
  /** The player who sent the request. */
  user_id: string;
  friend_id: string;
  status: FriendshipStatus;
}

/** The state without the online part as plain JSON (`snapshot`). Rows are in the order they were created. */
export interface MemoryStoreData {
  format: typeof MEMORY_STORE_FORMAT;
  /** Counter of the default id generator. */
  nextId: number;
  profiles: ProfileRow[];
  cards: MemoryCardRow[];
  decks: MemoryDeckRow[];
  matches: MemoryMatchRow[];
  packs: MemoryPackRow[];
  /** Missing in snapshots from before M5a; loaded as no rows. */
  friendships: MemoryFriendshipRow[];
}

export interface MemoryStoreOptions {
  /** A former `snapshot()`, e.g. from browser storage. Checked and cleaned (see file comment). */
  data?: unknown;
  /**
   * Generator of match and pack ids. It should return lower-case UUIDs, so that
   * `parseApiCall` accepts them (e.g. `() => crypto.randomUUID()`). Default:
   * `sequentialId` of a counter that is part of the snapshot (deterministic for tests).
   */
  newId?: () => string;
  /**
   * Clock in milliseconds since 1970 UTC, must never go back (the database's `now()`): age of
   * bot matches, calls per minute, everything of the online part. Tests pass their own to move
   * time forward. Default: `Date.now`.
   */
  now?: () => number;
}

export interface MemoryStore extends Store, OnlineStore {
  /**
   * Creates an account like the database trigger for new users: profile (Elo `ELO.start`,
   * no gold, no jokers, arena 1, no name), the start cards at level 1 with `STARTER_COPIES`
   * copies and the start deck. Throws if the id is empty or exists already.
   */
  addUser(id: string): void;
  hasUser(id: string): boolean;
  /** The player's deck, or null. */
  getDeck(user: string): Promise<DeckRow | null>;
  /** All packs of the player, opened or not, oldest first. */
  listPacks(user: string): Promise<PackRow[]>;
  /** The `friendships` rows of the player (both directions, both states), oldest first. */
  listFriendships(user: string): Promise<MemoryFriendshipRow[]>;
  /** The state without the online part (see file comment) as plain JSON (a fresh copy). */
  snapshot(): MemoryStoreData;
  /**
   * TEST HELPER (also for a local cheat menu, never for game logic): overwrites fields of the
   * profile. Throws on an unknown user or a value the database would reject.
   */
  patchProfile(user: string, patch: Partial<Omit<ProfileRow, 'id' | 'username'>>): void;
  /**
   * TEST HELPER: overwrites fields of a card of the player; a card the player does not own
   * yet is created first (level 1, no copies, no upgrades). Throws on an unknown user or a
   * value the database would reject.
   */
  patchCard(user: string, card: string, patch: Partial<Omit<PlayerCardRow, 'card_id'>>): void;
}

/** The default id for counter value `n`: a UUID (version 4 layout) holding `n` in hex. */
export function sequentialId(n: number): string {
  return `00000000-0000-4000-8000-${n.toString(16).padStart(12, '0')}`;
}

export function emptyMemoryStoreData(): MemoryStoreData {
  return {
    format: MEMORY_STORE_FORMAT,
    nextId: 0,
    profiles: [],
    cards: [],
    decks: [],
    matches: [],
    packs: [],
    friendships: [],
  };
}

// ---------------------------------------------------------------------------
// Checks (shared by the write methods, the test helpers and loading)
// ---------------------------------------------------------------------------

type Obj = Record<string, unknown>;

function isPlainObject(value: unknown): value is Obj {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function isCardIdFormat(value: unknown): value is string {
  return typeof value === 'string' && CARD_ID_PATTERN.test(value);
}

function isBotLevel(value: unknown): value is BotLevelId {
  return typeof value === 'string' && Object.hasOwn(BOT_LEVELS, value);
}

function isBotProfileFormat(value: unknown): value is string {
  return typeof value === 'string' && BOT_PROFILE_PATTERN.test(value);
}

function lowerName(name: string): string {
  return name.toLowerCase();
}

/** A profile row with exactly the known fields, or null (table `profiles`). */
function profileOf(v: unknown): ProfileRow | null {
  if (!isPlainObject(v)) return null;
  const { id, username } = v;
  if (typeof id !== 'string' || id.length === 0) return null;
  if (username !== null && (typeof username !== 'string' || !USERNAME_PATTERN.test(username))) {
    return null;
  }
  const row: ProfileRow = {
    id,
    username,
    username_changes: v.username_changes as number,
    elo: v.elo as number,
    highest_arena: v.highest_arena as number,
    gold: v.gold as number,
    jokers: v.jokers as number,
    games_played: v.games_played as number,
  };
  return profileNumbersValid(row) ? row : null;
}

function profileNumbersValid(p: ProfileRow): boolean {
  return (
    isInt(p.username_changes, 0, INT32_MAX) &&
    isInt(p.elo, 0, INT32_MAX) &&
    isInt(p.highest_arena, FIRST_ARENA, LAST_ARENA) &&
    isInt(p.gold, 0, INT32_MAX) &&
    isInt(p.jokers, 0, INT32_MAX) &&
    isInt(p.games_played, 0, INT32_MAX)
  );
}

function cardNumbersValid(c: PlayerCardRow): boolean {
  return (
    isInt(c.level, 1, MAX_LEVEL) &&
    isInt(c.copies, 0, INT32_MAX) &&
    isInt(c.unlocked_upgrades, 0, ALL_UPGRADES_MASK)
  );
}

/** A card row (table `player_cards`), or null. */
function cardOf(v: unknown): MemoryCardRow | null {
  if (!isPlainObject(v) || typeof v.user_id !== 'string' || !isCardIdFormat(v.card_id)) {
    return null;
  }
  const row: MemoryCardRow = {
    user_id: v.user_id,
    card_id: v.card_id,
    level: v.level as number,
    copies: v.copies as number,
    unlocked_upgrades: v.unlocked_upgrades as number,
  };
  return cardNumbersValid(row) ? row : null;
}

/** DECK_SIZE different card ids of valid format, or null (table `decks`). */
function deckCardsOf(v: unknown): string[] | null {
  if (!Array.isArray(v) || v.length !== DECK_SIZE) return null;
  const cards = v as unknown[];
  if (!cards.every(isCardIdFormat)) return null;
  return new Set(cards).size === DECK_SIZE ? [...(cards as string[])] : null;
}

/** A record of card id -> integer in [min, max], or null. */
function cardNumbersOf(
  v: unknown,
  min: number,
  max: number,
): Partial<Record<CardId, number>> | null {
  if (!isPlainObject(v)) return null;
  const out: Partial<Record<CardId, number>> = {};
  for (const [key, value] of Object.entries(v)) {
    if (!isCardIdFormat(key) || !isInt(value, min, max)) return null;
    // Only the format is known here, like in the database (`setup` is plain jsonb).
    out[key as CardId] = value;
  }
  return out;
}

/** The snapshot of a player config (`matches.setup`), or null. */
function setupOf(v: unknown): PlayerConfig | null {
  if (!isPlainObject(v)) return null;
  const deck = deckCardsOf(v.deck);
  const levels = cardNumbersOf(v.levels, 1, MAX_LEVEL);
  if (deck === null || levels === null) return null;
  const setup: PlayerConfig = { deck: deck as CardId[], levels };
  if (v.upgrades !== undefined) {
    const upgrades = cardNumbersOf(v.upgrades, 0, ALL_UPGRADES_MASK);
    if (upgrades === null) return null;
    setup.upgrades = upgrades;
  }
  return setup;
}

/** A match row (table `matches`), or null. */
function matchOf(v: unknown): MemoryMatchRow | null {
  if (!isPlainObject(v)) return null;
  const { id, player_a, seed, engine_version, bot_level, bot_profile, result, elo_delta_a } = v;
  const createdAt = v.created_at ?? 0;
  const setup = setupOf(v.setup);
  if (
    typeof id !== 'string' ||
    id.length === 0 ||
    typeof player_a !== 'string' ||
    !isSeed(seed) ||
    !isEngineVersion(engine_version) ||
    !isBotLevel(bot_level) ||
    !isBotProfileFormat(bot_profile) ||
    setup === null ||
    !isPicks(v.picks) ||
    !isInt(createdAt, 0, Number.MAX_SAFE_INTEGER) ||
    typeof result !== 'string' ||
    !(MATCH_RESULTS as readonly string[]).includes(result) ||
    (elo_delta_a !== null && !isInt(elo_delta_a, -INT32_MAX, INT32_MAX))
  ) {
    return null;
  }
  return {
    id,
    player_a,
    seed,
    engine_version,
    bot_level,
    bot_profile,
    setup,
    picks: [...v.picks],
    created_at: createdAt,
    result: result as MatchResult,
    elo_delta_a,
  };
}

/**
 * The checked and normalized pack content, or null, by the rules of `rr_open_pack`: one of
 * the three shapes with exactly its keys and a whole amount 1..INT32_MAX. Like the database,
 * only the format of a card id is checked (by the caller, when the card is unlocked).
 */
function contentsOf(v: unknown): PackReward | null {
  if (!isPlainObject(v)) return null;
  const keys = Object.keys(v).sort().join(',');
  switch (v.kind) {
    case 'cards':
      return keys === 'card,copies,kind' &&
        typeof v.card === 'string' &&
        isInt(v.copies, 1, INT32_MAX)
        ? { kind: 'cards', card: v.card as CardId, copies: v.copies }
        : null;
    case 'gold':
      return keys === 'gold,kind' && isInt(v.gold, 1, INT32_MAX)
        ? { kind: 'gold', gold: v.gold }
        : null;
    case 'jokers':
      return keys === 'jokers,kind' && isInt(v.jokers, 1, INT32_MAX)
        ? { kind: 'jokers', jokers: v.jokers }
        : null;
    default:
      return null;
  }
}

/** A pack row (table `packs`), or null. */
function packOf(v: unknown): MemoryPackRow | null {
  if (!isPlainObject(v)) return null;
  const { id, user_id, kind, match_id, opened } = v;
  if (typeof id !== 'string' || id.length === 0 || typeof user_id !== 'string') return null;
  if (kind !== 'match' && kind !== 'welcome') return null;
  if (match_id !== null && (typeof match_id !== 'string' || kind === 'welcome')) return null;
  if (typeof opened !== 'boolean') return null;
  let contents: PackReward | null = null;
  if (v.contents !== null) {
    contents = contentsOf(v.contents);
    if (contents === null) return null;
  }
  if (opened && contents === null) return null;
  // Missing in snapshots from before this field.
  const card_unlocked = typeof v.card_unlocked === 'boolean' ? v.card_unlocked : null;
  return { id, user_id, kind, match_id, opened, contents, card_unlocked };
}

function copyContents(c: PackReward | null): PackReward | null {
  return c === null ? null : { ...c };
}

function copyPack(p: MemoryPackRow): PackRow {
  return {
    id: p.id,
    kind: p.kind,
    match_id: p.match_id,
    opened: p.opened,
    contents: copyContents(p.contents),
    card_unlocked: p.card_unlocked,
  };
}

function copyMatch(m: MemoryMatchRow): MatchRow {
  return {
    id: m.id,
    seed: m.seed,
    engine_version: m.engine_version,
    bot_level: m.bot_level,
    bot_profile: m.bot_profile,
    setup: copySetup(m.setup),
    result: m.result,
    elo_delta_a: m.elo_delta_a,
  };
}

/** A friendship row (table `friendships`), or null. */
function friendshipOf(v: unknown): MemoryFriendshipRow | null {
  if (!isPlainObject(v)) return null;
  const { user_id, friend_id, status } = v;
  if (typeof user_id !== 'string' || typeof friend_id !== 'string' || user_id === friend_id) {
    return null;
  }
  if (status !== 'pending' && status !== 'accepted') return null;
  return { user_id, friend_id, status };
}

/** Key of the pair regardless of direction, like the unique index `friendships_pair_key`. */
function pairKey(a: string, b: string): string {
  return a < b ? `${a}\n${b}` : `${b}\n${a}`;
}

function copyCard(c: PlayerCardRow): PlayerCardRow {
  return {
    card_id: c.card_id,
    level: c.level,
    copies: c.copies,
    unlocked_upgrades: c.unlocked_upgrades,
  };
}

// ---------------------------------------------------------------------------
// Loading
// ---------------------------------------------------------------------------

/**
 * Checks and cleans a former snapshot. Not an object of this format, or one of the row lists
 * missing: an empty store. Otherwise every row is checked like the table constraints and
 * dropped if it does not fit, or if its owner, its id or its "only one" rule is taken by an
 * earlier row; references follow the foreign keys (`packs.match_id` becomes null when the
 * match is gone). In detail:
 * - a second profile with the same name (ignoring case) loses its name,
 * - a deck that is invalid or uses cards the player does not own is replaced by the start
 *   deck if the player owns it, else the player has no deck,
 * - a second pending match of a player is closed as 'abandoned',
 * - a second welcome pack of a player and a second pack of the same match are dropped,
 * - a second friendship row of the same pair (either direction) is dropped; a missing list of
 *   friendships (snapshots from before M5a) gives none.
 */
export function loadMemoryStoreData(input: unknown): MemoryStoreData {
  const out = emptyMemoryStoreData();
  if (!isPlainObject(input) || input.format !== MEMORY_STORE_FORMAT) return out;
  const { profiles, cards, decks, matches, packs } = input;
  if (
    !Array.isArray(profiles) ||
    !Array.isArray(cards) ||
    !Array.isArray(decks) ||
    !Array.isArray(matches) ||
    !Array.isArray(packs)
  ) {
    return out;
  }
  out.nextId = isInt(input.nextId, 0, Number.MAX_SAFE_INTEGER) ? input.nextId : 0;

  const names = new Set<string>();
  const users = new Set<string>();
  for (const raw of profiles as unknown[]) {
    const p = profileOf(raw);
    if (p === null || users.has(p.id)) continue;
    if (p.username !== null) {
      if (names.has(lowerName(p.username))) p.username = null;
      else names.add(lowerName(p.username));
    }
    users.add(p.id);
    out.profiles.push(p);
  }

  const owned = new Map<string, Set<string>>();
  for (const raw of cards as unknown[]) {
    const c = cardOf(raw);
    if (c === null || !users.has(c.user_id)) continue;
    const set = owned.get(c.user_id) ?? new Set<string>();
    if (set.has(c.card_id)) continue;
    set.add(c.card_id);
    owned.set(c.user_id, set);
    out.cards.push(c);
  }

  const ownsAll = (user: string, list: readonly string[]) =>
    list.every((card) => owned.get(user)?.has(card) === true);
  const deckOf = new Map<string, string[]>();
  for (const raw of decks as unknown[]) {
    if (!isPlainObject(raw) || typeof raw.user_id !== 'string') continue;
    const list = deckCardsOf(raw.cards);
    if (list === null || !users.has(raw.user_id) || deckOf.has(raw.user_id)) continue;
    if (ownsAll(raw.user_id, list)) deckOf.set(raw.user_id, list);
  }
  for (const p of out.profiles) {
    const list = deckOf.get(p.id) ?? (ownsAll(p.id, STARTER_DECK) ? [...STARTER_DECK] : null);
    if (list !== null) out.decks.push({ user_id: p.id, cards: list });
  }

  const matchIds = new Set<string>();
  const pendingOf = new Set<string>();
  for (const raw of matches as unknown[]) {
    const m = matchOf(raw);
    if (m === null || !users.has(m.player_a) || matchIds.has(m.id)) continue;
    if (m.result === 'pending') {
      if (pendingOf.has(m.player_a)) {
        m.result = 'abandoned';
        m.elo_delta_a = 0;
      } else {
        pendingOf.add(m.player_a);
      }
    }
    matchIds.add(m.id);
    out.matches.push(m);
  }

  const packIds = new Set<string>();
  const packOfMatch = new Set<string>();
  const welcomeOf = new Set<string>();
  const matchOwner = new Map(out.matches.map((m) => [m.id, m.player_a]));
  for (const raw of packs as unknown[]) {
    const k = packOf(raw);
    if (k === null || !users.has(k.user_id) || packIds.has(k.id)) continue;
    if (k.match_id !== null && matchOwner.get(k.match_id) !== k.user_id) k.match_id = null;
    if (k.match_id !== null) {
      if (packOfMatch.has(k.match_id)) continue;
      packOfMatch.add(k.match_id);
    }
    if (k.kind === 'welcome') {
      if (welcomeOf.has(k.user_id)) continue;
      welcomeOf.add(k.user_id);
    }
    packIds.add(k.id);
    out.packs.push(k);
  }

  const pairs = new Set<string>();
  const friendships = Array.isArray(input.friendships) ? (input.friendships as unknown[]) : [];
  for (const raw of friendships) {
    const f = friendshipOf(raw);
    if (f === null || !users.has(f.user_id) || !users.has(f.friend_id)) continue;
    const key = pairKey(f.user_id, f.friend_id);
    if (pairs.has(key)) continue;
    pairs.add(key);
    out.friendships.push(f);
  }
  return out;
}

// ---------------------------------------------------------------------------
// The store
// ---------------------------------------------------------------------------

interface UserState {
  profile: ProfileRow;
  /** By card id, in the order the cards were unlocked. */
  cards: Map<string, PlayerCardRow>;
  deck: string[] | null;
}

export function createMemoryStore(options: MemoryStoreOptions = {}): MemoryStore {
  const data = loadMemoryStoreData(options.data);
  const now = options.now ?? (() => Date.now());
  const users = new Map<string, UserState>();
  const matches = new Map<string, MemoryMatchRow>();
  const packs = new Map<string, MemoryPackRow>();
  let nextId = data.nextId;

  for (const p of data.profiles) users.set(p.id, { profile: p, cards: new Map(), deck: null });
  for (const { user_id, ...card } of data.cards) users.get(user_id)?.cards.set(card.card_id, card);
  for (const d of data.decks) {
    const u = users.get(d.user_id);
    if (u !== undefined) u.deck = d.cards;
  }
  for (const m of data.matches) {
    // The clock of the device was set back in the meantime: the match must not wait for it.
    m.created_at = Math.min(m.created_at, now());
    matches.set(m.id, m);
  }
  for (const k of data.packs) packs.set(k.id, k);
  /** In the order the rows were created. */
  let friendships: MemoryFriendshipRow[] = data.friendships;
  /** Calls per account in its last minute; not part of the snapshot. */
  const calls = new Map<string, { minute: number; count: number }>();

  const generate = options.newId ?? (() => sequentialId(nextId++));

  /** A fresh id that no match, pack or invitation uses yet. */
  function freshId(): string {
    for (let i = 0; i < ID_ATTEMPTS; i++) {
      const id = generate();
      const used = matches.has(id) || packs.has(id) || online.hasId(id);
      if (typeof id === 'string' && id.length > 0 && !used) return id;
    }
    throw new Error('MemoryStore: the id generator gives no unused id');
  }

  function nameTaken(user: string, name: string): boolean {
    const lower = lowerName(name);
    for (const [id, u] of users) {
      if (id !== user && u.profile.username !== null && lowerName(u.profile.username) === lower) {
        return true;
      }
    }
    return false;
  }

  function pendingOf(user: string): MemoryMatchRow | null {
    for (const m of matches.values()) if (m.player_a === user && m.result === 'pending') return m;
    return null;
  }

  function ownMatch(user: string, id: string): MemoryMatchRow | null {
    const m = matches.get(id);
    return m !== undefined && m.player_a === user ? m : null;
  }

  function ownPack(user: string, id: string): MemoryPackRow | null {
    const k = packs.get(id);
    return k !== undefined && k.user_id === user ? k : null;
  }

  /** The row between a and b in either direction, if any. */
  function friendshipOfPair(a: string, b: string): MemoryFriendshipRow | undefined {
    return friendships.find(
      (f) => (f.user_id === a && f.friend_id === b) || (f.user_id === b && f.friend_id === a),
    );
  }

  /** Friends plus sent requests of a player; requests he has received are not his doing. */
  function ownFriendships(user: string): number {
    return friendships.filter(
      (f) => f.user_id === user || (f.friend_id === user && f.status === 'accepted'),
    ).length;
  }

  /** Open requests to a player. */
  function receivedRequests(user: string): number {
    return friendships.filter((f) => f.friend_id === user && f.status === 'pending').length;
  }

  function dropFriendship(row: MemoryFriendshipRow): void {
    friendships = friendships.filter((f) => f !== row);
  }

  function userOrThrow(id: string): UserState {
    const u = users.get(id);
    if (u === undefined) throw new Error(`MemoryStore: unknown user ${id}`);
    return u;
  }

  /** Snapshot of the player's deck for a new match; null if the deck is broken. */
  function setupOfUser(user: string): PlayerConfig | null {
    const u = users.get(user);
    if (u === undefined || u.deck === null) return null;
    const levels: Partial<Record<CardId, number>> = {};
    const upgrades: Partial<Record<CardId, number>> = {};
    for (const id of u.deck) {
      const c = u.cards.get(id);
      if (c === undefined) return null;
      levels[id as CardId] = c.level;
      upgrades[id as CardId] = c.unlocked_upgrades;
    }
    return { deck: [...u.deck] as CardId[], levels, upgrades };
  }

  /** Books one player's side of a finished match: profile and reward pack. */
  function book(user: string, matchId: string, side: SideBooking) {
    const p = userOrThrow(user).profile;
    const { elo: oldElo, highest_arena: oldArena } = p;
    p.elo = Math.max(0, p.elo + side.eloDelta);
    p.games_played++;
    p.highest_arena = Math.max(p.highest_arena, side.arena);
    p.gold += side.gold;
    let packId: string | null = null;
    if (side.withPack) {
      packId = freshId();
      packs.set(packId, {
        id: packId,
        user_id: user,
        kind: 'match',
        match_id: matchId,
        opened: false,
        contents: null,
        card_unlocked: null,
      });
    }
    return {
      eloDelta: p.elo - oldElo,
      gold: side.gold,
      arenaUnlocked: p.highest_arena > oldArena,
      packId,
    };
  }

  const online = createMemoryOnline({
    now,
    freshId,
    profileOf: (user) => users.get(user)?.profile ?? null,
    setupOf: setupOfUser,
    hasOpenBotMatch: (user) => pendingOf(user) !== null,
    areFriends: (a, b) => friendshipOfPair(a, b)?.status === 'accepted',
    book,
  });

  const store: MemoryStore = {
    ...online.store,

    async countCall(user, limit) {
      if (!users.has(user)) return true;
      const minute = Math.floor(now() / 60_000);
      const old = calls.get(user);
      const count = old?.minute === minute ? old.count + 1 : 1;
      calls.set(user, { minute, count });
      return count <= limit;
    },

    // --- Reads ---

    async getProfile(user) {
      const u = users.get(user);
      return u === undefined ? null : { ...u.profile };
    },

    async getCards(user) {
      const u = users.get(user);
      return u === undefined ? [] : [...u.cards.values()].map(copyCard);
    },

    async getPendingMatch(user) {
      const m = pendingOf(user);
      return m === null ? null : copyMatch(m);
    },

    async getMatch(user, matchId) {
      const m = ownMatch(user, matchId);
      return m === null ? null : copyMatch(m);
    },

    async getPack(user, packId) {
      const k = ownPack(user, packId);
      return k === null ? null : copyPack(k);
    },

    async getPackOfMatch(user, matchId) {
      for (const k of packs.values()) {
        if (k.user_id === user && k.match_id === matchId) return copyPack(k);
      }
      return null;
    },

    // --- Writes (rr_* in supabase/migrations) ---

    async setUsername(user, username, freeRenames) {
      if (typeof username !== 'string') return fail('username_invalid');
      if (!isInt(freeRenames, 0, INT32_MAX)) return fail('bad_request');
      const u = users.get(user);
      if (u === undefined) return fail('not_found');
      const current = u.profile.username;
      if (current === username) return done({ username: current, welcomePackId: null });
      if (current !== null && u.profile.username_changes >= freeRenames) {
        return fail('username_locked');
      }
      // The table checks the format before the unique index.
      if (!USERNAME_PATTERN.test(username)) return fail('username_invalid');
      if (nameTaken(user, username)) return fail('username_taken');

      let welcomePackId: string | null = null;
      if (current === null) {
        const hasWelcome = [...packs.values()].some(
          (k) => k.user_id === user && k.kind === 'welcome',
        );
        if (!hasWelcome) {
          welcomePackId = freshId();
          packs.set(welcomePackId, {
            id: welcomePackId,
            user_id: user,
            kind: 'welcome',
            match_id: null,
            opened: false,
            contents: null,
            card_unlocked: null,
          });
        }
      } else {
        u.profile.username_changes++;
      }
      u.profile.username = username;
      return done({ username, welcomePackId });
    },

    async setDeck(user, cards) {
      const u = users.get(user);
      if (u === undefined) return fail('not_found');
      const list = deckCardsOf(cards);
      if (list === null || !list.every((c) => u.cards.has(c))) return fail('deck_invalid');
      u.deck = list;
      return done({ cards: [...list] });
    },

    async levelUpCard(user, card, fromLevel, copies, gold) {
      if (
        typeof card !== 'string' ||
        !isInt(fromLevel, 1, MAX_LEVEL - 1) ||
        !isInt(copies, 0, INT32_MAX) ||
        !isInt(gold, 0, INT32_MAX)
      ) {
        return fail('bad_request');
      }
      const u = users.get(user);
      if (u === undefined) return fail('not_found');
      const c = u.cards.get(card);
      if (c === undefined) return fail('card_not_owned');
      if (c.level !== fromLevel) return fail('stale');
      if (c.copies < copies) return fail('not_enough_copies');
      if (u.profile.gold < gold) return fail('not_enough_gold');
      c.level++;
      c.copies -= copies;
      u.profile.gold -= gold;
      return done({ level: c.level, copies: c.copies, gold: u.profile.gold });
    },

    async unlockUpgrade(user, card, upgrade, minLevel, gold) {
      if (
        typeof card !== 'string' ||
        !isInt(upgrade, 0, UPGRADES_PER_CARD - 1) ||
        !isInt(minLevel, 1, MAX_LEVEL) ||
        !isInt(gold, 0, INT32_MAX)
      ) {
        return fail('bad_request');
      }
      const bit = 1 << upgrade;
      const u = users.get(user);
      if (u === undefined) return fail('not_found');
      const c = u.cards.get(card);
      if (c === undefined) return fail('card_not_owned');
      if ((c.unlocked_upgrades & bit) !== 0) return fail('upgrade_already_unlocked');
      if (c.level < minLevel) return fail('level_too_low');
      if (u.profile.gold < gold) return fail('not_enough_gold');
      c.unlocked_upgrades |= bit;
      u.profile.gold -= gold;
      return done({ unlockedUpgrades: c.unlocked_upgrades, gold: u.profile.gold });
    },

    async spendJokers(user, card, copies, jokers) {
      if (
        typeof card !== 'string' ||
        !isInt(copies, 1, INT32_MAX) ||
        !isInt(jokers, 1, INT32_MAX)
      ) {
        return fail('bad_request');
      }
      const u = users.get(user);
      if (u === undefined) return fail('not_found');
      if (u.profile.jokers < jokers) return fail('not_enough_jokers');
      const c = u.cards.get(card);
      if (c === undefined && !isCardIdFormat(card)) return fail('bad_request');
      if (c !== undefined && c.copies + copies > INT32_MAX) return fail('bad_request');

      let row: PlayerCardRow;
      if (c === undefined) {
        row = { card_id: card, level: 1, copies, unlocked_upgrades: 0 };
        u.cards.set(card, row);
      } else {
        c.copies += copies;
        row = c;
      }
      u.profile.jokers -= jokers;
      return done({ copies: row.copies, jokers: u.profile.jokers, cardUnlocked: c === undefined });
    },

    async createMatch(user, botLevel, botProfile, seed, engineVersion) {
      const u = users.get(user);
      if (u === undefined) return fail('not_found');
      if (u.profile.username === null) return fail('username_missing');
      if (pendingOf(user) !== null || online.hasOpenMatch(user)) return fail('match_pending');
      const setup = setupOfUser(user);
      if (setup === null) return fail('deck_invalid');
      if (
        !isBotLevel(botLevel) ||
        !isBotProfileFormat(botProfile) ||
        !isSeed(seed) ||
        !isEngineVersion(engineVersion)
      ) {
        return fail('bad_request');
      }
      const row: MemoryMatchRow = {
        id: freshId(),
        player_a: user,
        seed,
        engine_version: engineVersion,
        bot_level: botLevel,
        bot_profile: botProfile,
        setup,
        picks: [],
        // Whole milliseconds, also with a clock like performance.now().
        created_at: Math.floor(now()),
        result: 'pending',
        elo_delta_a: null,
      };
      matches.set(row.id, row);
      online.matchStarts([user]);
      return done(copyMatch(row));
    },

    async finishMatch(user, matchId, input: FinishMatchInput) {
      const { result, picks, eloDelta, arena, gold, withPack, minAgeMs } = input;
      if (
        typeof matchId !== 'string' ||
        !isPicks(picks) ||
        !isInt(eloDelta, -INT32_MAX, INT32_MAX) ||
        !isInt(arena, 0, INT32_MAX) ||
        !isInt(gold, 0, INT32_MAX) ||
        !isInt(minAgeMs, 0, INT32_MAX) ||
        typeof withPack !== 'boolean' ||
        !(['a_won', 'b_won', 'draw', 'abandoned'] as const).includes(result) ||
        (result === 'abandoned' && (eloDelta !== 0 || arena !== 0 || gold !== 0 || withPack)) ||
        (result !== 'abandoned' &&
          (arena < FIRST_ARENA || arena > LAST_ARENA || (withPack && result !== 'a_won')))
      ) {
        return fail('bad_request');
      }
      const u = users.get(user);
      if (u === undefined) return fail('not_found');
      const m = ownMatch(user, matchId);
      if (m === null) return fail('match_not_found');
      if (m.result !== 'pending') return fail('match_not_pending');
      if (now() - m.created_at < minAgeMs) return fail('report_too_early');
      const p = u.profile;
      if (result !== 'abandoned' && p.gold + gold > INT32_MAX) return fail('bad_request');

      m.result = result;
      m.picks = [...picks];
      m.elo_delta_a = eloDelta;
      if (result === 'abandoned') {
        return done<FinishMatchOutput>({
          elo: p.elo,
          highestArena: p.highest_arena,
          arenaUnlocked: false,
          gold: p.gold,
          packId: null,
        });
      }
      const { arenaUnlocked, packId } = book(user, matchId, { eloDelta, arena, gold, withPack });
      return done<FinishMatchOutput>({
        elo: p.elo,
        highestArena: p.highest_arena,
        arenaUnlocked,
        gold: p.gold,
        packId,
      });
    },

    async openPack(user, packId, contents) {
      const reward = contentsOf(contents);
      if (reward === null) return fail('bad_request');
      const u = users.get(user);
      if (u === undefined) return fail('not_found');
      const k = ownPack(user, packId);
      if (k === null) return fail('pack_not_found');
      if (k.opened) return fail('pack_already_opened');

      const p = u.profile;
      const owned = reward.kind === 'cards' ? u.cards.get(reward.card) : undefined;
      if (reward.kind === 'cards') {
        if (owned === undefined && !isCardIdFormat(reward.card)) return fail('bad_request');
        if (owned !== undefined && owned.copies + reward.copies > INT32_MAX) {
          return fail('bad_request');
        }
      }
      if (reward.kind === 'gold' && p.gold + reward.gold > INT32_MAX) return fail('bad_request');
      if (reward.kind === 'jokers' && p.jokers + reward.jokers > INT32_MAX) {
        return fail('bad_request');
      }

      k.opened = true;
      k.contents = reward;
      let cardUnlocked = false;
      if (reward.kind === 'cards') {
        if (owned === undefined) {
          u.cards.set(reward.card, {
            card_id: reward.card,
            level: 1,
            copies: reward.copies,
            unlocked_upgrades: 0,
          });
          cardUnlocked = true;
        } else {
          owned.copies += reward.copies;
        }
      } else if (reward.kind === 'gold') {
        p.gold += reward.gold;
      } else {
        p.jokers += reward.jokers;
      }
      k.card_unlocked = cardUnlocked;
      return done({ cardUnlocked });
    },

    async requestFriend(user, username, maxRows) {
      if (typeof username !== 'string' || !isInt(maxRows, 0, INT32_MAX)) {
        return fail('bad_request');
      }
      const u = users.get(user);
      if (u === undefined) return fail('not_found');
      if (u.profile.username === null) return fail('username_missing');
      // Only a name of the valid format can belong to a player (and case folding stays ASCII).
      let target: UserState | undefined;
      if (USERNAME_PATTERN.test(username)) {
        const lower = lowerName(username);
        for (const other of users.values()) {
          const name = other.profile.username;
          if (name !== null && lowerName(name) === lower) target = other;
        }
      }
      if (target === undefined) return fail('player_not_found');
      const t = target.profile;
      if (t.id === user) return fail('friend_self');
      const friend = {
        id: t.id,
        username: t.username as string,
        elo: t.elo,
        highestArena: t.highest_arena,
      };

      const row = friendshipOfPair(user, t.id);
      if (row !== undefined) {
        if (row.status === 'accepted') return fail('already_friends');
        if (row.user_id === user) return fail('request_pending');
        // The other player asked first: this request accepts his.
        row.status = 'accepted';
        return done({ friend, status: 'accepted' as const });
      }
      if (
        ownFriendships(user) >= maxRows ||
        ownFriendships(t.id) >= maxRows ||
        receivedRequests(t.id) >= maxRows
      ) {
        return fail('friend_limit');
      }
      friendships.push({ user_id: user, friend_id: t.id, status: 'pending' });
      return done({ friend, status: 'pending' as const });
    },

    async respondFriend(user, from, accept) {
      if (typeof from !== 'string' || typeof accept !== 'boolean') return fail('bad_request');
      if (!users.has(user)) return fail('not_found');
      const row = friendships.find(
        (f) => f.user_id === from && f.friend_id === user && f.status === 'pending',
      );
      if (row === undefined) return fail('player_not_found');
      if (accept) {
        row.status = 'accepted';
        return done({ status: 'accepted' as const });
      }
      dropFriendship(row);
      return done({ status: 'declined' as const });
    },

    async removeFriend(user, other) {
      if (typeof other !== 'string') return fail('bad_request');
      if (!users.has(user)) return fail('not_found');
      const row = friendshipOfPair(user, other);
      if (row === undefined) return fail('player_not_found');
      dropFriendship(row);
      return done({ status: row.status });
    },

    // --- Helpers ---

    addUser(id) {
      if (typeof id !== 'string' || id.length === 0) throw new Error('MemoryStore: empty user id');
      if (users.has(id)) throw new Error(`MemoryStore: user ${id} exists already`);
      const cards = new Map<string, PlayerCardRow>();
      for (const card of STARTER_CARDS) {
        cards.set(card, { card_id: card, level: 1, copies: STARTER_COPIES, unlocked_upgrades: 0 });
      }
      users.set(id, {
        profile: {
          id,
          username: null,
          username_changes: 0,
          elo: ELO.start,
          highest_arena: FIRST_ARENA,
          gold: 0,
          jokers: 0,
          games_played: 0,
        },
        cards,
        deck: [...STARTER_DECK],
      });
    },

    hasUser(id) {
      return users.has(id);
    },

    async getDeck(user) {
      const deck = users.get(user)?.deck;
      return deck === undefined || deck === null ? null : { cards: [...deck] };
    },

    async listPacks(user) {
      return [...packs.values()].filter((k) => k.user_id === user).map(copyPack);
    },

    async listFriendships(user) {
      return friendships
        .filter((f) => f.user_id === user || f.friend_id === user)
        .map((f) => ({ ...f }));
    },

    snapshot() {
      const out = emptyMemoryStoreData();
      out.nextId = nextId;
      for (const [id, u] of users) {
        out.profiles.push({ ...u.profile });
        for (const c of u.cards.values()) out.cards.push({ user_id: id, ...copyCard(c) });
        if (u.deck !== null) out.decks.push({ user_id: id, cards: [...u.deck] });
      }
      for (const m of matches.values()) {
        out.matches.push({
          ...copyMatch(m),
          player_a: m.player_a,
          picks: [...m.picks],
          created_at: m.created_at,
        });
      }
      for (const k of packs.values()) out.packs.push({ ...copyPack(k), user_id: k.user_id });
      for (const f of friendships) out.friendships.push({ ...f });
      return out;
    },

    patchProfile(user, patch) {
      const u = userOrThrow(user);
      const next: ProfileRow = { ...u.profile, ...patch, id: u.profile.id };
      next.username = u.profile.username;
      if (!profileNumbersValid(next)) throw new Error('MemoryStore.patchProfile: invalid value');
      u.profile = next;
    },

    patchCard(user, card, patch) {
      const u = userOrThrow(user);
      if (!isCardIdFormat(card)) throw new Error(`MemoryStore.patchCard: bad card id ${card}`);
      const old = u.cards.get(card) ?? { card_id: card, level: 1, copies: 0, unlocked_upgrades: 0 };
      const next: PlayerCardRow = { ...old, ...patch, card_id: card };
      if (!cardNumbersValid(next)) throw new Error('MemoryStore.patchCard: invalid value');
      u.cards.set(card, next);
    },
  };
  return store;
}
