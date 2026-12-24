import type { ApiResponse } from '@rumble-realms/shared';
import { ENGINE_VERSION } from '@rumble-realms/engine';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { setBackendForTests } from '../backend/index.ts';
import { createLocalBackend } from '../backend/local.ts';
import type { StateStorage } from 'zustand/middleware';
import {
  BackendUnavailableError,
  RequestRefusedError,
  SignedOutError,
  type AuthUser,
  type Backend,
  type PlayerState,
} from '../backend/types.ts';
import {
  currentArena,
  deckLevels,
  deckUpgrades,
  ownedCard,
  resetAccountStoreForTests,
  useAccountStore,
} from './accountStore.ts';
import { START_PATIENCE_MS } from './config.ts';

function memoryStorage(): StateStorage {
  const m = new Map<string, string>();
  return {
    getItem: (k) => m.get(k) ?? null,
    setItem: (k, v) => void m.set(k, v),
    removeItem: (k) => void m.delete(k),
  };
}

const GUEST: AuthUser = { id: 'u1', isGuest: true, email: null };

function player(over: Partial<PlayerState> = {}): PlayerState {
  return {
    userId: 'u1',
    username: null,
    usernameChanges: 0,
    elo: 1000,
    highestArena: 1,
    gold: 0,
    jokers: 0,
    gamesPlayed: 0,
    cards: { musketeer: { level: 3, copies: 2, unlockedUpgrades: 5 } },
    deck: ['musketeer'],
    packs: [],
    pendingMatch: null,
    ...over,
  };
}

interface Fake extends Backend {
  state: { user: AuthUser | null; player: PlayerState; down: boolean };
  /** The server does not know the account of the stored session any more. */
  dead: boolean;
  signUps: number;
  calls: unknown[];
  loads: number;
  emit(user: AuthUser | null): void;
  gate: Promise<void> | null;
  reply: ApiResponse<unknown>;
}

function fake(initialUser: AuthUser | null): Fake {
  let listener: ((u: AuthUser | null) => void) | null = null;
  const f: Fake = {
    mode: 'local',
    social: null,
    online: null,
    authMethods: { guest: true, google: false, email: false },
    state: { user: initialUser, player: player(), down: false },
    dead: false,
    signUps: 0,
    calls: [],
    loads: 0,
    gate: null,
    reply: { ok: true, data: {} },
    emit: (u) => listener?.(u),
    async getUser() {
      if (f.state.down) throw new BackendUnavailableError();
      return f.state.user;
    },
    async checkSession() {
      if (f.state.down) throw new BackendUnavailableError();
      if (f.dead) f.state.user = null;
      return f.state.user;
    },
    onAuthChange(l) {
      listener = l;
      return () => {
        listener = null;
      };
    },
    async signInAsGuest() {
      f.signUps++;
      f.state.user = GUEST;
      return GUEST;
    },
    async signInWithGoogle() {},
    async signInWithEmail() {},
    async linkGoogle() {},
    async linkEmail() {},
    async signOut() {
      f.state.user = null;
    },
    async loadPlayer() {
      f.loads++;
      if (f.state.down) throw new BackendUnavailableError();
      if (f.dead) {
        f.state.user = null;
        throw new SignedOutError();
      }
      return f.state.player;
    },
    async isUsernameFree() {
      return true;
    },
    async call(action, request) {
      f.calls.push({ action, ...request });
      if (f.gate) await f.gate;
      if (f.state.down) throw new BackendUnavailableError();
      return f.reply as never;
    },
  };
  return f;
}

beforeEach(() => resetAccountStoreForTests());
afterEach(() => {
  setBackendForTests(null);
  resetAccountStoreForTests();
});

describe('status transitions', () => {
  it('loading -> signedOut without a session', async () => {
    setBackendForTests(fake(null));
    expect(useAccountStore.getState().status).toBe('loading');
    await useAccountStore.getState().init();
    expect(useAccountStore.getState().status).toBe('signedOut');
  });

  it('guest sign-in -> onboarding -> ready after the username', async () => {
    const f = fake(null);
    setBackendForTests(f);
    const s = useAccountStore.getState();
    await s.init();
    expect(await s.signInAsGuest()).toBe(true);
    expect(useAccountStore.getState().status).toBe('onboarding');
    expect(useAccountStore.getState().user).toEqual(GUEST);
    f.state.player = player({ username: 'Anna' });
    const r = await s.setUsername('Anna');
    expect(r.ok).toBe(true);
    expect(f.calls).toEqual([{ action: 'set_username', username: 'Anna' }]);
    expect(useAccountStore.getState().status).toBe('ready');
    expect(useAccountStore.getState().player?.username).toBe('Anna');
  });

  it('restores a session with a username straight to ready; init twice loads once', async () => {
    const f = fake(GUEST);
    f.state.player = player({ username: 'Anna' });
    setBackendForTests(f);
    await useAccountStore.getState().init();
    await useAccountStore.getState().init();
    expect(useAccountStore.getState().status).toBe('ready');
    expect(f.loads).toBe(1);
  });

  it('signOut and auth events lead to signedOut', async () => {
    const f = fake(GUEST);
    f.state.player = player({ username: 'Anna' });
    setBackendForTests(f);
    await useAccountStore.getState().init();
    await useAccountStore.getState().signOut();
    expect(useAccountStore.getState().status).toBe('signedOut');
    expect(useAccountStore.getState().player).toBeNull();
    f.emit(GUEST);
    await new Promise((r) => setTimeout(r, 0));
    expect(useAccountStore.getState().status).toBe('ready');
  });
});

describe('actions', () => {
  it('reload the player after success, but not after a domain error', async () => {
    const f = fake(GUEST);
    f.state.player = player({ username: 'Anna' });
    setBackendForTests(f);
    await useAccountStore.getState().init();
    expect(f.loads).toBe(1);
    await useAccountStore.getState().levelUp('musketeer');
    expect(f.loads).toBe(2);
    f.reply = { ok: false, error: { code: 'not_enough_gold' } };
    const r = await useAccountStore.getState().levelUp('musketeer');
    expect(r).toEqual({ ok: false, error: { code: 'not_enough_gold' } });
    expect(f.loads).toBe(2);
    expect(useAccountStore.getState().error).toEqual({ code: 'not_enough_gold' });
  });

  it('createMatch sends the engine version and optional pending mode', async () => {
    const f = fake(GUEST);
    f.state.player = player({ username: 'Anna' });
    setBackendForTests(f);
    await useAccountStore.getState().init();
    await useAccountStore.getState().createMatch('easy');
    await useAccountStore.getState().createMatch('easy', 'forfeit');
    expect(f.calls).toEqual([
      { action: 'create_match', botLevel: 'easy', engineVersion: ENGINE_VERSION },
      {
        action: 'create_match',
        botLevel: 'easy',
        engineVersion: ENGINE_VERSION,
        pending: 'forfeit',
      },
    ]);
  });

  it('refuses a second action while busy, but refresh still works', async () => {
    const f = fake(GUEST);
    f.state.player = player({ username: 'Anna' });
    setBackendForTests(f);
    await useAccountStore.getState().init();
    let open!: () => void;
    f.gate = new Promise<void>((r) => (open = r));
    const first = useAccountStore.getState().openPack('p1');
    expect(useAccountStore.getState().busy).toBe(true);
    const second = await useAccountStore.getState().openPack('p2');
    expect(second).toEqual({ ok: false, error: { code: 'internal', detail: 'busy' } });
    const loads = f.loads;
    await useAccountStore.getState().refresh();
    expect(f.loads).toBe(loads + 1);
    open();
    await first;
    expect(useAccountStore.getState().busy).toBe(false);
    expect(f.calls).toHaveLength(1);
  });

  it('a lost answer to open_pack: the pack disappears, and trying again shows its content', async () => {
    const backend = createLocalBackend(memoryStorage());
    let lose = true;
    setBackendForTests({
      ...backend,
      async call(action, request) {
        const res = await backend.call(action, request);
        if (action === 'open_pack' && lose) throw new BackendUnavailableError();
        return res;
      },
    });
    await useAccountStore.getState().signInAsGuest();
    await useAccountStore.getState().setUsername('Anna_1');
    const pack = useAccountStore.getState().player?.packs[0];
    if (pack === undefined) throw new Error('no pack');
    expect((await useAccountStore.getState().openPack(pack.id)).ok).toBe(false);
    await vi.waitFor(() => expect(useAccountStore.getState().player?.packs).toEqual([]));
    const copies = useAccountStore.getState().player?.cards.musketeer?.copies;
    expect(copies).toBeGreaterThan(0);

    lose = false;
    expect(await useAccountStore.getState().openPack(pack.id)).toEqual({
      ok: true,
      data: { reward: { kind: 'cards', card: 'musketeer', copies }, cardUnlocked: true },
    });
    expect(useAccountStore.getState().player?.cards.musketeer?.copies).toBe(copies);
  });

  it('reports an unavailable backend without throwing', async () => {
    const f = fake(GUEST);
    f.state.player = player({ username: 'Anna' });
    setBackendForTests(f);
    await useAccountStore.getState().init();
    f.state.down = true;
    const r = await useAccountStore.getState().setDeck(['musketeer']);
    expect(r).toEqual({ ok: false, error: { code: 'internal', detail: 'unavailable' } });
    expect(useAccountStore.getState().error).toEqual({ code: 'unavailable' });
    expect(useAccountStore.getState().busy).toBe(false);
    expect(useAccountStore.getState().status).toBe('ready');
  });

  it('an unauthorized answer signs the player out only if the session is really gone', async () => {
    const f = fake(GUEST);
    f.state.player = player({ username: 'Anna' });
    setBackendForTests(f);
    await useAccountStore.getState().init();
    f.reply = { ok: false, error: { code: 'unauthorized' } };
    await useAccountStore.getState().levelUp('musketeer');
    expect(useAccountStore.getState().status).toBe('ready');
    f.dead = true;
    await useAccountStore.getState().levelUp('musketeer');
    expect(useAccountStore.getState().status).toBe('signedOut');
  });

  it('a failed sign-out keeps the session and says why', async () => {
    const f = fake(GUEST);
    f.state.player = player({ username: 'Anna' });
    f.signOut = async () => {
      throw new BackendUnavailableError();
    };
    setBackendForTests(f);
    await useAccountStore.getState().init();
    expect(await useAccountStore.getState().signOut()).toBe(false);
    expect(useAccountStore.getState()).toMatchObject({
      status: 'ready',
      busy: false,
      error: { code: 'unavailable' },
    });
  });

  it('tells a refused link from a missing connection', async () => {
    const f = fake(GUEST);
    f.linkEmail = async () => {
      throw new RequestRefusedError();
    };
    setBackendForTests(f);
    await useAccountStore.getState().init();
    expect(await useAccountStore.getState().linkEmail('a@b.de')).toBe(false);
    expect(useAccountStore.getState().error).toEqual({ code: 'internal' });
  });
});

describe('start without a connection', () => {
  const store = () => useAccountStore.getState();
  const settle = () => new Promise((r) => setTimeout(r, 0));

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it.each(['getUser', 'loadPlayer'] as const)(
    'a failing %s gives "offline", never the welcome screen; retry loads the old account',
    async (method) => {
      const f = fake(GUEST);
      f.state.player = player({ username: 'Anna' });
      const works = f[method];
      f[method] = async () => {
        throw new BackendUnavailableError();
      };
      setBackendForTests(f);
      await store().init();
      expect(store()).toMatchObject({ status: 'offline', error: { code: 'unavailable' } });
      await store().retry();
      expect(store().status).toBe('offline');
      Object.assign(f, { [method]: works });
      await store().retry();
      expect(store()).toMatchObject({ status: 'ready', user: GUEST, error: null });
      expect(f.signUps).toBe(0);
    },
  );

  it('retry does nothing in any other status', async () => {
    const f = fake(null);
    setBackendForTests(f);
    await store().init();
    await store().retry();
    expect(store().status).toBe('signedOut');
    expect(f.loads).toBe(0);
  });

  it('a session that is not valid any more leads to the sign-in, not into a loop', async () => {
    const f = fake(GUEST);
    f.dead = true;
    setBackendForTests(f);
    await store().init();
    expect(store()).toMatchObject({ status: 'signedOut', error: null });
  });

  it('that also holds if it only turns out after the network is back', async () => {
    const f = fake(GUEST);
    f.state.down = true;
    setBackendForTests(f);
    await store().init();
    expect(store().status).toBe('offline');
    f.state.down = false;
    f.dead = true;
    await store().retry();
    expect(store().status).toBe('signedOut');
  });

  it('loads by itself when the network comes back, also during a running attempt', async () => {
    const page = new EventTarget();
    vi.stubGlobal('window', page);
    const f = fake(GUEST);
    f.state.player = player({ username: 'Anna' });
    f.state.down = true;
    setBackendForTests(f);
    await store().init();
    f.state.down = false;
    page.dispatchEvent(new Event('online'));
    await settle();
    expect(store().status).toBe('ready');

    resetAccountStoreForTests();
    let fail!: () => void;
    const getUser = f.getUser;
    f.getUser = () => new Promise((_, reject) => (fail = () => reject(new Error('lost'))));
    const started = store().init();
    page.dispatchEvent(new Event('online'));
    f.getUser = getUser;
    fail();
    await started;
    expect(store().status).toBe('ready');
  });

  it('a renewed token while offline loads the player', async () => {
    const f = fake(GUEST);
    f.state.down = true;
    setBackendForTests(f);
    await store().init();
    f.state.down = false;
    f.emit(GUEST);
    await settle();
    expect(store().status).toBe('onboarding');
  });

  it('a server that does not answer: "offline" after a while, and a late answer still counts', async () => {
    vi.useFakeTimers();
    const f = fake(GUEST);
    let answer!: (user: AuthUser) => void;
    f.getUser = () => new Promise((resolve) => (answer = resolve));
    setBackendForTests(f);
    const started = store().init();
    await vi.advanceTimersByTimeAsync(START_PATIENCE_MS - 1);
    expect(store().status).toBe('loading');
    await vi.advanceTimersByTimeAsync(1);
    expect(store().status).toBe('offline');
    answer(GUEST);
    await started;
    expect(store()).toMatchObject({ status: 'onboarding', error: null });
  });

  it('a lost connection later on keeps the player in the game', async () => {
    const f = fake(GUEST);
    f.state.player = player({ username: 'Anna' });
    setBackendForTests(f);
    await store().init();
    f.state.down = true;
    await store().refresh();
    expect(store()).toMatchObject({ status: 'ready', error: { code: 'unavailable' } });
    expect(store().player?.username).toBe('Anna');
  });

  it('guest sign-in without the player data afterwards is "offline", too', async () => {
    const f = fake(null);
    setBackendForTests(f);
    await store().init();
    f.loadPlayer = async () => {
      throw new BackendUnavailableError();
    };
    expect(await store().signInAsGuest()).toBe(false);
    expect(store().status).toBe('offline');
  });
});

describe('selectors', () => {
  it('derive levels, upgrades, card and arena from the player', () => {
    const p = player({ deck: ['musketeer', 'archer'], elo: 1000 });
    expect(ownedCard(p, 'musketeer')?.copies).toBe(2);
    expect(ownedCard(p, 'archer')).toBeUndefined();
    expect(deckLevels(p)).toEqual({ musketeer: 3, archer: 1 });
    expect(deckUpgrades(p)).toEqual({ musketeer: 5, archer: 0 });
    expect(currentArena(p)).toBe(1);
  });
});
