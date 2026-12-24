/**
 * The stored session against the real auth client of supabase-js: a guest must never lose the
 * account because the network or the server fails, and nobody may be stuck with a dead session.
 */
import { createClient } from '@supabase/supabase-js';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createSessionFetch } from './sessionFetch.ts';
import { createSupabaseBackend } from './supabase.ts';
import {
  BackendUnavailableError,
  RequestRefusedError,
  SignedOutError,
  type AuthUser,
  type Backend,
} from './types.ts';

const URL_ = 'http://server.test';
const KEY = 'sb-server-auth-token';
const PROFILE = {
  id: 'old',
  username: 'Anna',
  username_changes: 0,
  elo: 1300,
  highest_arena: 3,
  gold: 9,
  jokers: 4,
  games_played: 50,
};

const seconds = (): number => Math.floor(Date.now() / 1000);

function session(id: string, expiresIn: number, refresh = `r-${id}`) {
  const part = (o: object): string => btoa(JSON.stringify(o)).replace(/=+$/, '');
  const exp = seconds() + expiresIn;
  return {
    access_token: `${part({ alg: 'HS256', typ: 'JWT' })}.${part({ sub: id, exp })}.c2ln`,
    refresh_token: refresh,
    token_type: 'bearer',
    expires_in: expiresIn,
    expires_at: exp,
    user: { id, is_anonymous: true, aud: 'authenticated', app_metadata: {}, user_metadata: {} },
  };
}

const json = (status: number, body: unknown): Response =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
const REFUSED = (): Response =>
  json(400, { code: 400, error_code: 'refresh_token_not_found', msg: 'Invalid Refresh Token' });

type Answer = () => Response;

let store: Map<string, string>;
let calls: string[];
/** 'down': no network; else the answers by the last part of the path. */
let server: 'down' | Record<string, Answer>;
let backend: Backend;
let stop: () => Promise<void>;

function open(stored: object | null): void {
  store = new Map(stored === null ? [] : [[KEY, JSON.stringify(stored)]]);
  calls = [];
  const client = createClient(URL_, 'key', {
    auth: {
      persistSession: true,
      autoRefreshToken: true,
      detectSessionInUrl: true,
      storage: {
        getItem: (k) => store.get(k) ?? null,
        setItem: (k, v) => void store.set(k, v),
        removeItem: (k) => void store.delete(k),
      },
    },
    global: {
      fetch: createSessionFetch(async (input) => {
        const name = new URL(String(input)).pathname.split('/').at(-1) ?? '';
        calls.push(name);
        if (server === 'down') throw new TypeError('Failed to fetch');
        return server[name]?.() ?? json(200, []);
      }),
    },
  });
  backend = createSupabaseBackend({ url: URL_, key: 'key', google: false, email: false }, client);
  stop = () => client.auth.dispose();
}

const storedUser = (): string | undefined =>
  (JSON.parse(store.get(KEY) ?? 'null') as { user: { id: string } } | null)?.user.id;

/** Runs the timers of the client's own repetitions until the promise is settled. */
async function done<T>(promise: Promise<T>): Promise<T> {
  let settled = false;
  promise.then(
    () => (settled = true),
    () => (settled = true),
  );
  for (let i = 0; i < 200 && !settled; i++) await vi.advanceTimersByTimeAsync(500);
  return promise;
}

const count = (name: string): number => calls.filter((c) => c === name).length;

beforeEach(() => {
  vi.useFakeTimers();
  server = {};
});
afterEach(async () => {
  await stop();
  vi.useRealTimers();
});

describe('expired token', () => {
  it('without a network is a stored session that cannot be used, not "signed out"', async () => {
    server = 'down';
    open(session('old', -100));
    const events: (AuthUser | null)[] = [];
    backend.onAuthChange((user) => events.push(user));
    await expect(done(backend.getUser())).rejects.toBeInstanceOf(BackendUnavailableError);
    await vi.advanceTimersByTimeAsync(1000);
    expect(events).toEqual([]);
    expect(storedUser()).toBe('old');
  });

  it('"play" without a network, or with a failing server, never signs up', async () => {
    server = 'down';
    open(session('old', -100));
    await expect(done(backend.signInAsGuest())).rejects.toBeInstanceOf(BackendUnavailableError);
    server = { token: () => json(500, { message: 'x' }) };
    await expect(done(backend.signInAsGuest())).rejects.toBeInstanceOf(BackendUnavailableError);
    expect(count('signup')).toBe(0);
    expect(storedUser()).toBe('old');
  });

  it('a new attempt asks the server at once, although the client remembers the failure', async () => {
    server = 'down';
    open(session('old', -100));
    await expect(done(backend.getUser())).rejects.toBeInstanceOf(BackendUnavailableError);
    server = { token: () => json(200, session('old', 3600, 'r-2')) };
    await expect(backend.getUser()).rejects.toBeInstanceOf(BackendUnavailableError);
    expect((await backend.getUser(true))?.id).toBe('old');
  });

  it('refused by the server: signed out, and a guest account can be created', async () => {
    server = { token: REFUSED, signup: () => json(200, session('new', 3600)) };
    open(session('old', -100));
    expect(await done(backend.getUser())).toBeNull();
    expect(storedUser()).toBeUndefined();
    expect((await done(backend.signInAsGuest())).id).toBe('new');
  });

  it.each([
    ['too many requests', () => json(429, { error_code: 'over_request_rate_limit' })],
    ['a wrong app key', () => json(401, { message: 'Invalid API key' })],
    ['a proxy that blocks', () => new Response('<html>no</html>', { status: 403 })],
  ])('%s is no verdict: the session stays', async (_name, answer) => {
    server = { token: answer };
    open(session('old', -100));
    await expect(done(backend.getUser())).rejects.toBeInstanceOf(BackendUnavailableError);
    expect(storedUser()).toBe('old');
  });
});

describe('token that has not expired', () => {
  it('"play" returns the stored session without asking anybody', async () => {
    server = 'down';
    open(session('old', 3600));
    expect(await done(backend.signInAsGuest())).toMatchObject({ id: 'old', isGuest: true });
    expect(calls).toEqual([]);
  });

  it('loadPlayer: network and server errors keep the session', async () => {
    server = 'down';
    open(session('old', 3600));
    await expect(done(backend.loadPlayer())).rejects.toBeInstanceOf(BackendUnavailableError);
    server = { profiles: () => json(500, { message: 'x' }) };
    const failure = await done(backend.loadPlayer()).catch((e: unknown) => e);
    expect(failure).toBeInstanceOf(BackendUnavailableError);
    expect(failure).not.toBeInstanceOf(SignedOutError);
    expect(count('token')).toBe(0);
    expect(storedUser()).toBe('old');
  });

  it('loadPlayer: a deleted account ends the session', async () => {
    server = { token: REFUSED, logout: () => json(403, { error_code: 'user_not_found' }) };
    open(session('old', 3600));
    const events: (AuthUser | null)[] = [];
    backend.onAuthChange((user) => events.push(user));
    await expect(done(backend.loadPlayer())).rejects.toBeInstanceOf(SignedOutError);
    await vi.advanceTimersByTimeAsync(10);
    expect(storedUser()).toBeUndefined();
    expect(events.at(-1)).toBeNull();
  });

  it('loadPlayer: a missing profile alone does not end it (the account still exists)', async () => {
    server = { token: () => json(200, session('old', 3600, 'r-2')) };
    open(session('old', 3600));
    const failure = await done(backend.loadPlayer()).catch((e: unknown) => e);
    expect(failure).not.toBeInstanceOf(SignedOutError);
    expect(storedUser()).toBe('old');
  });

  it('loadPlayer: a token the database refuses is renewed (clock of the device is wrong)', async () => {
    let renewed = false;
    server = {
      token: () => {
        renewed = true;
        return json(200, session('old', 3600, 'r-2'));
      },
      profiles: () => (renewed ? json(200, [PROFILE]) : json(401, { code: 'PGRST303' })),
    };
    open(session('old', 3600));
    expect((await done(backend.loadPlayer())).username).toBe('Anna');
  });

  it('signOut fails without a network and keeps the session', async () => {
    server = 'down';
    open(session('old', 3600));
    await expect(done(backend.signOut())).rejects.toBeInstanceOf(BackendUnavailableError);
    expect(storedUser()).toBe('old');
    server = {};
    await done(backend.signOut());
    expect(storedUser()).toBeUndefined();
  });

  it('linking tells "refused" from "not reached"', async () => {
    server = { user: () => json(422, { error_code: 'email_exists', msg: 'x' }) };
    open(session('old', 3600));
    await expect(done(backend.linkEmail('a@b.de'))).rejects.toBeInstanceOf(RequestRefusedError);
    server = 'down';
    await expect(done(backend.linkEmail('a@b.de'))).rejects.toBeInstanceOf(BackendUnavailableError);
  });
});

it('without a session: none, and "play" creates the guest account', async () => {
  server = { signup: () => json(200, session('new', 3600)) };
  open(null);
  expect(await done(backend.getUser())).toBeNull();
  expect((await done(backend.signInAsGuest())).id).toBe('new');
  expect(storedUser()).toBe('new');
});
