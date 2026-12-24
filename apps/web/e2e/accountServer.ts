/**
 * A stand-in for the server, answered inside the browser by Playwright: just enough of Supabase
 * for signing in and loading the player, and it can fail. The app under test is a build of its own
 * with this address (playwright.config.ts); nothing listens there.
 */
import type { BrowserContext, Page } from '@playwright/test';

export const FAKE_SERVER = 'http://127.0.0.1:59999';
export const ACCOUNT_APP_PORT = 4175;
/** Where the auth client keeps the session for this address. */
const SESSION_KEY = 'sb-127-auth-token';

export const OLD_ID = '11111111-1111-4111-8111-111111111111';
export const NEW_ID = '22222222-2222-4222-8222-222222222222';

function session(id: string, expiresIn: number): object {
  const part = (o: object): string => Buffer.from(JSON.stringify(o)).toString('base64url');
  const exp = Math.floor(Date.now() / 1000) + expiresIn;
  return {
    access_token: `${part({ alg: 'HS256', typ: 'JWT' })}.${part({ sub: id, exp })}.c2ln`,
    refresh_token: `r-${id}`,
    token_type: 'bearer',
    expires_in: expiresIn,
    expires_at: exp,
    user: { id, is_anonymous: true, aud: 'authenticated', app_metadata: {}, user_metadata: {} },
  };
}

export interface FakeAccountServer {
  /** 'up', no network at all, or HTTP 500 for everything. */
  state: 'up' | 'down' | 'broken';
  /** The account of the stored session has been deleted. */
  deleted: boolean;
  /** Method and path of every request, also of those that got no answer. */
  calls: string[];
}

export async function fakeAccountServer(context: BrowserContext): Promise<FakeAccountServer> {
  const server: FakeAccountServer = { state: 'up', deleted: false, calls: [] };
  const headers = {
    'access-control-allow-origin': '*',
    'access-control-allow-headers': '*',
    'access-control-allow-methods': '*',
  };
  await context.route(`${FAKE_SERVER}/**`, (route) => {
    const request = route.request();
    const url = new URL(request.url());
    const answer = (status: number, json: unknown) => route.fulfill({ status, headers, json });
    server.calls.push(`${request.method()} ${url.pathname}`);
    if (server.state === 'down') return route.abort('internetdisconnected');
    if (request.method() === 'OPTIONS') return route.fulfill({ status: 204, headers });
    if (server.state === 'broken') return answer(500, { message: 'x' });
    if (url.pathname === '/auth/v1/signup') return answer(200, session(NEW_ID, 3600));
    if (url.pathname === '/auth/v1/user') return answer(422, { error_code: 'email_exists' });
    if (url.pathname === '/auth/v1/token') {
      return server.deleted
        ? answer(400, { error_code: 'refresh_token_not_found', msg: 'not found' })
        : answer(200, session(OLD_ID, 3600));
    }
    if (url.pathname === '/rest/v1/profiles') {
      const id = (url.searchParams.get('id') ?? '').replace('eq.', '');
      if (id === OLD_ID && server.deleted) return answer(200, []);
      const profile = {
        id,
        username: id === OLD_ID ? 'AltesKonto' : null,
        username_changes: 0,
        elo: 1300,
        highest_arena: 3,
        gold: 900,
        jokers: 4,
        games_played: 50,
      };
      return answer(200, [profile]);
    }
    return answer(200, []);
  });
  return server;
}

/** Puts a stored session of the old guest account into the browser before the app starts. */
export async function storeOldSession(page: Page, expiresIn = 3600): Promise<void> {
  await page.addInitScript(
    ([key, value]) => {
      if (sessionStorage.getItem('seeded') !== null) return;
      sessionStorage.setItem('seeded', '1');
      localStorage.setItem(key ?? '', value ?? '');
    },
    [SESSION_KEY, JSON.stringify(session(OLD_ID, expiresIn))],
  );
}

export function storedUser(page: Page): Promise<string | null> {
  return page.evaluate((key) => {
    const saved = JSON.parse(localStorage.getItem(key) ?? 'null') as {
      user: { id: string };
    } | null;
    return saved?.user.id ?? null;
  }, SESSION_KEY);
}
