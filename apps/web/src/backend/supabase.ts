/** Backend on a real Supabase project: direct reads (RLS) and writes through the `api` function. */
import { CARD_IDS, type CardId } from '@rumble-realms/engine';
import {
  API_ERROR_CODES,
  API_FUNCTION,
  type ApiAction,
  type ApiErrorCode,
  type ApiRequestOf,
  type ApiResponse,
  type ApiResponseOf,
  type DeckRow,
  type FriendshipRow,
  type OnlineMatchViewRow,
  type OpenInviteRow,
  type OwnedCard,
  type PackRow,
  type PendingMatchRow,
  type PlayerCardRow,
  type ProfileRow,
  type PublicProfileRow,
  matchChannel,
  userChannel,
} from '@rumble-realms/shared';
import {
  createClient,
  FunctionsHttpError,
  isAuthRefreshDiscardedError,
  isAuthRetryableFetchError,
  type SupabaseClient,
  type User,
} from '@supabase/supabase-js';
import { buildFriends, toPublicPlayer } from './friendsMapping.ts';
import { toInvite, toOnlineMatch, toOnlineState } from './onlineMapping.ts';
import { createListener } from './realtime.ts';
import { createSessionFetch } from './sessionFetch.ts';
import {
  BackendUnavailableError,
  RequestRefusedError,
  SignedOutError,
  type AuthUser,
  type Backend,
  type OnlineBackend,
  type OnlineMatchView,
  type PlayerState,
  type SocialBackend,
} from './types.ts';

export interface SupabaseBackendConfig {
  url: string;
  key: string;
  google: boolean;
  email: boolean;
}

const KNOWN_CARDS = new Set<string>(CARD_IDS);
const ERROR_CODES = new Set<string>(API_ERROR_CODES);

function isCard(value: unknown): value is CardId {
  return typeof value === 'string' && KNOWN_CARDS.has(value);
}

function toAuthUser(user: User | null | undefined): AuthUser | null {
  if (!user) return null;
  return { id: user.id, isGuest: user.is_anonymous === true, email: user.email || null };
}

/** The auth server has given no verdict on the session: no connection, or another tab was faster. */
function isUndecided(error: unknown): boolean {
  return isAuthRetryableFetchError(error) || isAuthRefreshDiscardedError(error);
}

/** For sign-in and linking: tells "not reached" from "refused". */
function checkAuth(error: unknown, what: string): void {
  if (!error) return;
  if (isUndecided(error)) throw new BackendUnavailableError(`${what} failed`, { cause: error });
  throw new RequestRefusedError(`${what} was refused`, { cause: error });
}

function redirectTo(): string {
  return globalThis.location?.origin ?? '';
}

/** Escapes the LIKE wildcards so that `ilike` compares the whole name literally. */
export function escapeLike(name: string): string {
  return name.replace(/[\\%_]/g, (c) => `\\${c}`);
}

/** Selects return `{ data, error }`; an error means the server is not usable right now. */
function rows<T>(result: { data: T[] | null; error: unknown }, what: string): T[] {
  if (result.error || !result.data) {
    throw new BackendUnavailableError(`reading ${what} failed`, { cause: result.error });
  }
  return result.data;
}

const MATCH_COLUMNS =
  'id, kind, seed, engine_version, player_a, player_b, name_a, name_b, setup_a, setup_b, ' +
  'picks, result, missed_a, missed_b, deadline_ms, draft_ms';
const INVITE_COLUMNS = 'id, code, host_id, host_name, to_id, to_name, expires_ms';

export interface PlayerRows {
  profile: ProfileRow;
  cards: PlayerCardRow[];
  deck: DeckRow | null;
  packs: Pick<PackRow, 'id' | 'kind'>[];
  pending: PendingMatchRow | null;
}

/** Pure mapping of database rows to the client's player state. Unknown cards are skipped. */
export function mapPlayer(r: PlayerRows): PlayerState {
  const cards: Partial<Record<CardId, OwnedCard>> = {};
  for (const row of r.cards) {
    if (!isCard(row.card_id)) continue;
    cards[row.card_id] = {
      level: row.level,
      copies: row.copies,
      unlockedUpgrades: row.unlocked_upgrades,
    };
  }
  return {
    userId: r.profile.id,
    username: r.profile.username,
    usernameChanges: r.profile.username_changes,
    elo: r.profile.elo,
    highestArena: r.profile.highest_arena,
    gold: r.profile.gold,
    jokers: r.profile.jokers,
    gamesPlayed: r.profile.games_played,
    cards,
    deck: (r.deck?.cards ?? []).filter(isCard),
    packs: r.packs.map((p) => ({ id: p.id, kind: p.kind })),
    pendingMatch: r.pending
      ? {
          matchId: r.pending.id,
          seed: r.pending.seed,
          engineVersion: r.pending.engine_version,
          botLevel: r.pending.bot_level,
          botProfile: r.pending.bot_profile,
          player: r.pending.setup,
        }
      : null,
  };
}

/** Strictly checks the body of an answer of the `api` function. */
export function parseApiBody<T>(body: unknown): ApiResponse<T> {
  if (typeof body === 'object' && body !== null) {
    const b = body as Record<string, unknown>;
    if (b['ok'] === true && 'data' in b) return { ok: true, data: b['data'] as T };
    if (b['ok'] === false && typeof b['error'] === 'object' && b['error'] !== null) {
      const e = b['error'] as Record<string, unknown>;
      const code = e['code'];
      if (typeof code === 'string' && ERROR_CODES.has(code)) {
        return {
          ok: false,
          error:
            typeof e['detail'] === 'string'
              ? { code: code as ApiErrorCode, detail: e['detail'] }
              : { code: code as ApiErrorCode },
        };
      }
    }
  }
  throw new BackendUnavailableError('malformed answer of the api function');
}

export function createSupabaseBackend(
  config: SupabaseBackendConfig,
  client?: SupabaseClient,
): Backend {
  const supabase: SupabaseClient =
    client ??
    createClient(config.url, config.key, {
      auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true },
      global: { fetch: createSessionFetch() },
    });

  async function requireUser(): Promise<AuthUser> {
    const user = await backend.getUser();
    if (!user) throw new SignedOutError('not signed in');
    return user;
  }

  function check(error: unknown, what: string): void {
    if (error) throw new BackendUnavailableError(`${what} failed`, { cause: error });
  }

  const social: SocialBackend = {
    async loadFriends() {
      const user = await requireUser();
      const result = await supabase
        .from('friendships')
        .select('user_id, friend_id, status, created_at');
      const friendRows = rows<FriendshipRow>(result, 'friendships');
      const others = [
        ...new Set(friendRows.map((r) => (r.user_id === user.id ? r.friend_id : r.user_id))),
      ];
      const profiles =
        others.length === 0
          ? []
          : rows<PublicProfileRow>(
              await supabase
                .from('public_profiles')
                .select('id, username, elo, highest_arena')
                .in('id', others),
              'public profiles',
            );
      return buildFriends(user.id, friendRows, profiles);
    },

    async loadTop(limit) {
      const result = await supabase
        .from('public_profiles')
        .select('id, username, elo, highest_arena')
        .not('username', 'is', null)
        .order('elo', { ascending: false })
        .order('id', { ascending: true })
        .limit(limit);
      return rows<PublicProfileRow>(result, 'leaderboard').flatMap((r) => toPublicPlayer(r) ?? []);
    },

    async countAbove(elo) {
      const { count, error } = await supabase
        .from('public_profiles')
        .select('id', { head: true, count: 'exact' })
        .not('username', 'is', null)
        .gt('elo', elo);
      check(error, 'rank count');
      return count ?? 0;
    },
  };

  const listen = createListener(supabase);

  /** The first row as a match; a row that cannot be read is a failure, not "no match". */
  function firstMatch(found: OnlineMatchViewRow[], meId: string): OnlineMatchView | null {
    const row = found[0];
    if (row === undefined) return null;
    const view = toOnlineMatch(row, meId);
    if (view === null) throw new BackendUnavailableError('malformed online match');
    return view;
  }

  const online: OnlineBackend = {
    async loadMatch(matchId) {
      const user = await requireUser();
      const result = await supabase
        .from('online_matches')
        .select(MATCH_COLUMNS)
        .eq('id', matchId)
        .returns<OnlineMatchViewRow[]>();
      return firstMatch(rows<OnlineMatchViewRow>(result, 'online match'), user.id);
    },

    async loadOpenMatch() {
      const user = await requireUser();
      const result = await supabase
        .from('online_matches')
        .select(MATCH_COLUMNS)
        .eq('result', 'pending')
        .limit(1)
        .returns<OnlineMatchViewRow[]>();
      return firstMatch(rows<OnlineMatchViewRow>(result, 'open online match'), user.id);
    },

    async loadInvites() {
      await requireUser();
      const result = await supabase.from('open_invites').select(INVITE_COLUMNS);
      return rows<OpenInviteRow>(result, 'invitations').flatMap((r) => toInvite(r) ?? []);
    },

    watchMatch(matchId, onState, onStatus) {
      return listen({
        topic: matchChannel(matchId),
        events: {
          state: (payload) => {
            const state = toOnlineState(payload);
            if (state !== null) onState(state);
          },
        },
        onStatus,
      });
    },

    watchUser(onEvent) {
      let stopped = false;
      let stop: (() => void) | null = null;
      requireUser().then(
        (user) => {
          if (stopped) return;
          stop = listen({
            topic: userChannel(user.id),
            events: {
              invite: () => onEvent({ kind: 'invite' }),
              match: (payload) => {
                const matchId = (payload as { matchId?: unknown } | null | undefined)?.matchId;
                if (typeof matchId === 'string') onEvent({ kind: 'match', matchId });
              },
            },
          });
        },
        // Not signed in (any more): the caller reads regularly anyway.
        () => undefined,
      );
      return () => {
        stopped = true;
        stop?.();
        stop = null;
      };
    },
  };

  /**
   * After a failed renewal the auth client gives the same answer for a minute without asking the
   * server. Somebody who asks again after the network is back must not get that answer.
   */
  function forgetFailedRenewal(): void {
    supabase.auth['lastRefreshFailure'] = null;
  }

  /** null: the server refuses the token or does not know the account. */
  async function readPlayer(userId: string): Promise<PlayerState | null> {
    const [profiles, cards, decks, packs, matches] = await Promise.all([
      supabase
        .from('profiles')
        .select('id, username, username_changes, elo, highest_arena, gold, jokers, games_played')
        .eq('id', userId),
      supabase
        .from('player_cards')
        .select('card_id, level, copies, unlocked_upgrades')
        .eq('user_id', userId),
      supabase.from('decks').select('cards').eq('user_id', userId),
      supabase
        .from('packs')
        .select('id, kind')
        .eq('user_id', userId)
        .eq('opened', false)
        .order('created_at', { ascending: true }),
      supabase
        .from('matches')
        .select('id, seed, engine_version, bot_level, bot_profile, setup')
        .eq('player_a', userId)
        // Bot matches only. Not `kind`: Vercel ships the app at the merge, the migration that
        // adds that column follows by hand (D-091), and the profile must load in between.
        .not('bot_level', 'is', null)
        .eq('result', 'pending'),
    ]);
    if ([profiles, cards, decks, packs, matches].some((r) => r.status === 401)) return null;
    const profile = rows<ProfileRow>(profiles, 'profile')[0];
    if (!profile) return null;
    return mapPlayer({
      profile,
      cards: rows<PlayerCardRow>(cards, 'cards'),
      deck: rows<DeckRow>(decks, 'deck')[0] ?? null,
      packs: rows<Pick<PackRow, 'id' | 'kind'>>(packs, 'packs'),
      pending: rows<PendingMatchRow>(matches, 'matches')[0] ?? null,
    });
  }

  const backend: Backend = {
    mode: 'supabase',
    social,
    online,
    authMethods: { guest: true, google: config.google, email: config.email },

    async getUser(again = false) {
      if (again) forgetFailedRenewal();
      const { data, error } = await supabase.auth.getSession();
      // Any other error is the server's no to an expired session, which is deleted by now.
      if (isUndecided(error)) check(error, 'restoring the session');
      return toAuthUser(data.session?.user);
    },

    async checkSession() {
      forgetFailedRenewal();
      const before = (await supabase.auth.getSession()).data.session?.refresh_token;
      const { data, error } = await supabase.auth.refreshSession();
      if (!error) return toAuthUser(data.user);
      if (isUndecided(error)) check(error, 'checking the session');
      const now = (await supabase.auth.getSession()).data.session;
      // Another tab has renewed it in the meantime, so only the old token was refused.
      if (now && now.refresh_token !== before) return toAuthUser(now.user);
      // The client keeps a refused session until its access token expires.
      await supabase.auth.signOut({ scope: 'local' });
      return null;
    },

    onAuthChange(listener) {
      const { data } = supabase.auth.onAuthStateChange((event, session) => {
        // Also comes without a session if a stored one could not be renewed for lack of a
        // connection. Whether there is one at the start is for `getUser` to say.
        if (event === 'INITIAL_SESSION' && !session) return;
        // Deferred: awaiting supabase calls inside this callback would deadlock the auth lock.
        const user = toAuthUser(session?.user);
        setTimeout(() => listener(user), 0);
      });
      return () => data.subscription.unsubscribe();
    },

    async signInAsGuest() {
      // A new account would replace the stored session, and a guest has no other way back.
      const existing = await backend.getUser(true);
      if (existing) return existing;
      const { data, error } = await supabase.auth.signInAnonymously();
      checkAuth(error, 'guest sign-in');
      const user = toAuthUser(data.user);
      if (!user) throw new BackendUnavailableError('guest sign-in returned no user');
      return user;
    },

    async signInWithGoogle() {
      const { error } = await supabase.auth.signInWithOAuth({
        provider: 'google',
        options: { redirectTo: redirectTo() },
      });
      checkAuth(error, 'Google sign-in');
    },

    async signInWithEmail(email) {
      const { error } = await supabase.auth.signInWithOtp({
        email,
        options: { emailRedirectTo: redirectTo() },
      });
      checkAuth(error, 'e-mail sign-in');
    },

    async linkGoogle() {
      const { error } = await supabase.auth.linkIdentity({
        provider: 'google',
        options: { redirectTo: redirectTo() },
      });
      checkAuth(error, 'linking Google');
    },

    async linkEmail(email) {
      const { error } = await supabase.auth.updateUser(
        { email },
        { emailRedirectTo: redirectTo() },
      );
      checkAuth(error, 'linking e-mail');
    },

    async signOut() {
      const { error } = await supabase.auth.signOut();
      // A session the server has just refused is gone, too: that is what was asked for.
      if (error && (await backend.getUser()) !== null) checkAuth(error, 'sign-out');
    },

    async loadPlayer() {
      const user = await requireUser();
      const player = await readPlayer(user.id);
      if (player) return player;
      // Deleted account, or just a token the server does not take: the renewal tells.
      const checked = await backend.checkSession();
      if (!checked) throw new SignedOutError('the session is not valid any more');
      const second = await readPlayer(checked.id);
      if (!second) throw new BackendUnavailableError('profile not found');
      return second;
    },

    async isUsernameFree(name) {
      const user = await requireUser();
      const { count, error } = await supabase
        .from('public_profiles')
        .select('id', { head: true, count: 'exact' })
        .ilike('username', escapeLike(name))
        .neq('id', user.id);
      check(error, 'username check');
      return (count ?? 0) === 0;
    },

    async call<A extends ApiAction>(
      action: A,
      request: ApiRequestOf<A>,
    ): Promise<ApiResponse<ApiResponseOf<A>>> {
      let result;
      try {
        result = await supabase.functions.invoke(API_FUNCTION, { body: { action, ...request } });
      } catch (cause) {
        throw new BackendUnavailableError('api call failed', { cause });
      }
      const { data, error } = result;
      if (!error) return parseApiBody<ApiResponseOf<A>>(data);
      if (error instanceof FunctionsHttpError) {
        const res = error.context as Response;
        if (res.status === 401) return { ok: false, error: { code: 'unauthorized' } };
        throw new BackendUnavailableError(`api answered HTTP ${res.status}`, { cause: error });
      }
      throw new BackendUnavailableError('api call failed', { cause: error });
    },
  };
  return backend;
}
