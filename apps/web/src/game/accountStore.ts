/**
 * Account and progress state (M4): who is signed in and what the player owns. Not persisted
 * here; the backend keeps the session and the server keeps the data. All writes are API
 * actions; after a successful one the player state is reloaded from the backend.
 */
import {
  ENGINE_VERSION,
  type BotLevelId,
  type CardId,
  type UpgradeIndex,
} from '@rumble-realms/engine';
import {
  arenaForElo,
  type ApiAction,
  type ApiErrorCode,
  type ApiRequestOf,
  type ApiResponse,
  type ApiResponseOf,
  type OwnedCard,
} from '@rumble-realms/shared';
import { create } from 'zustand';
import { getBackend } from '../backend/index.ts';
import {
  RequestRefusedError,
  SignedOutError,
  type AuthUser,
  type PlayerState,
} from '../backend/types.ts';
import { START_PATIENCE_MS } from './config.ts';
import { onPageReturn } from './pageEvents.ts';

/**
 * `signedOut`: there is certainly no session, a new account may be created. `offline`: the player
 * could not be loaded, a session may well be stored; the only way on is to try again.
 */
export type AccountStatus = 'loading' | 'offline' | 'signedOut' | 'onboarding' | 'ready';

export interface AccountError {
  code: ApiErrorCode | 'unavailable';
}

type Result<A extends ApiAction> = Promise<ApiResponse<ApiResponseOf<A>>>;

export interface AccountStore {
  status: AccountStatus;
  user: AuthUser | null;
  player: PlayerState | null;
  /** An action is running; further actions are refused until it ends (except `refresh`). */
  busy: boolean;
  /** The last failure, for display; cleared when the next action starts. */
  error: AccountError | null;

  /** Restores the session and loads the player. Harmless to call more than once. */
  init: () => Promise<void>;
  /** Tries to load again (status `offline`); never signs in or out by itself. */
  retry: () => Promise<void>;
  /** The sign-in and link actions resolve to true if the backend accepted them. */
  signInAsGuest: () => Promise<boolean>;
  signInWithGoogle: () => Promise<boolean>;
  signInWithEmail: (email: string) => Promise<boolean>;
  linkGoogle: () => Promise<boolean>;
  linkEmail: (email: string) => Promise<boolean>;
  /** True if the session has ended; else it goes on as before and `error` says why. */
  signOut: () => Promise<boolean>;
  /** Reloads the player; never blocked by `busy`. */
  refresh: () => Promise<void>;

  setUsername: (username: string) => Result<'set_username'>;
  setDeck: (cards: CardId[]) => Result<'set_deck'>;
  levelUp: (card: CardId) => Result<'level_up_card'>;
  unlockUpgrade: (card: CardId, upgrade: UpgradeIndex) => Result<'unlock_upgrade'>;
  spendJokers: (card: CardId, copies: number) => Result<'spend_jokers'>;
  openPack: (packId: string) => Result<'open_pack'>;
  createMatch: (botLevel: BotLevelId, pending?: 'resume' | 'forfeit') => Result<'create_match'>;
  reportMatch: (matchId: string, picks: number[]) => Result<'report_match'>;
}

const BUSY: ApiResponse<never> = { ok: false, error: { code: 'internal', detail: 'busy' } };
const UNAVAILABLE: ApiResponse<never> = {
  ok: false,
  error: { code: 'internal', detail: 'unavailable' },
};

function statusFor(player: PlayerState): AccountStatus {
  return player.username === null ? 'onboarding' : 'ready';
}

let started = false;
let unsubscribe: (() => void) | null = null;
/** Bumped by every load, so that a slow older load cannot overwrite a newer state. */
let epoch = 0;
/** Counts the attempts to restore the session; only the newest one decides. */
let attempt = 0;
/** The network came back while an attempt was still running: if it fails, try once more. */
let onceMore = false;

export const useAccountStore = create<AccountStore>()((set, get) => {
  /**
   * Loads the player of `user` into the store; user and player change together. False if that
   * failed: the store then already says so.
   */
  async function load(user: AuthUser): Promise<boolean> {
    const mine = ++epoch;
    try {
      const player = await getBackend().loadPlayer();
      if (mine === epoch) set({ user, player, status: statusFor(player), error: null });
      return true;
    } catch (cause) {
      if (mine === epoch) loadFailed(cause, user);
      return false;
    }
  }

  function loadFailed(cause: unknown, user: AuthUser | null): void {
    if (cause instanceof SignedOutError) {
      signedOut();
      return;
    }
    const s = get();
    // Whoever is in the game stays there with the data of a moment ago.
    if (s.player !== null && (user === null || s.user?.id === user.id)) fail(cause);
    else set({ user: null, player: null, status: 'offline', error: { code: 'unavailable' } });
  }

  function signedOut(): void {
    epoch++;
    set({ user: null, player: null, status: 'signedOut', error: null });
  }

  function fail(cause?: unknown): void {
    set({ error: { code: cause instanceof RequestRefusedError ? 'internal' : 'unavailable' } });
  }

  /** Restores the session and loads the player. */
  async function restore(again: boolean): Promise<void> {
    const mine = ++attempt;
    onceMore = false;
    set({ status: 'loading', error: null });
    // The auth client alone tries for almost half a minute. The attempt goes on in the background.
    const patience = setTimeout(() => {
      if (mine === attempt && get().status === 'loading') loadFailed(null, null);
    }, START_PATIENCE_MS);
    try {
      const user = await getBackend().getUser(again);
      if (mine !== attempt) return;
      if (user) await load(user);
      else signedOut();
    } catch (cause) {
      if (mine === attempt) loadFailed(cause, null);
    } finally {
      clearTimeout(patience);
    }
    if (mine === attempt && onceMore && get().status === 'offline') await restore(true);
  }

  function onReturn(): void {
    const { status } = get();
    if (status === 'offline') void restore(true);
    else if (status === 'loading') onceMore = true;
  }

  function onAuth(user: AuthUser | null): void {
    if (!user) {
      signedOut();
      return;
    }
    const s = get();
    if (s.user?.id === user.id && s.player) {
      // Token refresh or repeated event: keep the data, only update flags like isGuest/email.
      set({ user });
      return;
    }
    void load(user);
  }

  /** Runs one exclusive action; a throw becomes `error` (see `fail`). */
  async function exclusive<T>(run: () => Promise<T>, onFail: T): Promise<T> {
    if (get().busy) return onFail;
    set({ busy: true, error: null });
    try {
      return await run();
    } catch (cause) {
      fail(cause);
      return onFail;
    } finally {
      set({ busy: false });
    }
  }

  async function api<A extends ApiAction>(
    action: A,
    request: ApiRequestOf<A>,
  ): Promise<ApiResponse<ApiResponseOf<A>>> {
    if (get().busy) return BUSY;
    return exclusive<ApiResponse<ApiResponseOf<A>>>(async () => {
      const res = await getBackend().call(action, request);
      if (!res.ok) {
        set({ error: { code: res.error.code } });
        // Perhaps only the token was too old: the session ends only if the server says so.
        if (res.error.code === 'unauthorized' && !(await getBackend().checkSession())) signedOut();
        return res;
      }
      const user = get().user;
      if (user) await load(user);
      return res;
    }, UNAVAILABLE);
  }

  /** Sign-in and link calls that do not return a user (redirects, e-mails). */
  function simple(run: () => Promise<void>): Promise<boolean> {
    return exclusive(async () => {
      await run();
      return true;
    }, false);
  }

  return {
    status: 'loading',
    user: null,
    player: null,
    busy: false,
    error: null,

    async init() {
      if (started) return;
      started = true;
      const stopAuth = getBackend().onAuthChange(onAuth);
      const stopReturn = onPageReturn(onReturn);
      unsubscribe = () => {
        stopAuth();
        stopReturn();
      };
      await restore(false);
    },

    async retry() {
      if (get().status === 'offline') await restore(true);
    },

    signInAsGuest() {
      return exclusive(async () => {
        return load(await getBackend().signInAsGuest());
      }, false);
    },
    signInWithGoogle: () => simple(() => getBackend().signInWithGoogle()),
    signInWithEmail: (email) => simple(() => getBackend().signInWithEmail(email)),
    linkGoogle: () => simple(() => getBackend().linkGoogle()),
    linkEmail: (email) => simple(() => getBackend().linkEmail(email)),

    signOut() {
      return exclusive(async () => {
        await getBackend().signOut();
        signedOut();
        return true;
      }, false);
    },

    async refresh() {
      const user = get().user;
      if (user) await load(user);
    },

    setUsername: (username) => api('set_username', { username }),
    setDeck: (cards) => api('set_deck', { cards }),
    levelUp: (card) => api('level_up_card', { card }),
    unlockUpgrade: (card, upgrade) => api('unlock_upgrade', { card, upgrade }),
    spendJokers: (card, copies) => api('spend_jokers', { card, copies }),
    async openPack(packId) {
      const res = await api('open_pack', { packId });
      // The pack may be open although the answer got lost: show what the server has. Trying
      // again gives the same content.
      if (!res.ok && res !== BUSY) void get().refresh();
      return res;
    },
    createMatch: (botLevel, pending) =>
      api('create_match', {
        botLevel,
        engineVersion: ENGINE_VERSION,
        ...(pending ? { pending } : {}),
      }),
    reportMatch: (matchId, picks) => api('report_match', { matchId, picks }),
  };
});

/** Tests: forget the subscription and the init flag together with the state. */
export function resetAccountStoreForTests(): void {
  unsubscribe?.();
  unsubscribe = null;
  started = false;
  epoch++;
  attempt++;
  onceMore = false;
  useAccountStore.setState(
    { status: 'loading', user: null, player: null, busy: false, error: null },
    false,
  );
}

// ---------------------------------------------------------------------------
// Selectors (pure)
// ---------------------------------------------------------------------------

export function ownedCard(player: PlayerState, card: CardId): OwnedCard | undefined {
  return player.cards[card];
}

/** Levels of the four deck cards, in the form of `PlayerConfig.levels`. */
export function deckLevels(player: PlayerState): Partial<Record<CardId, number>> {
  const levels: Partial<Record<CardId, number>> = {};
  for (const card of player.deck) levels[card] = player.cards[card]?.level ?? 1;
  return levels;
}

/** Unlocked upgrade masks of the four deck cards, in the form of `PlayerConfig.upgrades`. */
export function deckUpgrades(player: PlayerState): Partial<Record<CardId, number>> {
  const upgrades: Partial<Record<CardId, number>> = {};
  for (const card of player.deck) upgrades[card] = player.cards[card]?.unlockedUpgrades ?? 0;
  return upgrades;
}

export function currentArena(player: PlayerState): number {
  return arenaForElo(player.elo);
}
