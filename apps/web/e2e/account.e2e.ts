/** The account when the server fails: a stored guest session must never be replaced (SPEC 9.2). */
import { expect, test } from '@playwright/test';
import {
  ACCOUNT_APP_PORT,
  fakeAccountServer,
  NEW_ID,
  OLD_ID,
  storedUser,
  storeOldSession,
} from './accountServer.ts';
import { openTab } from './helpers.ts';

test.use({ baseURL: `http://127.0.0.1:${ACCOUNT_APP_PORT}`, serviceWorkers: 'block' });

const signUps = (calls: string[]): string[] => calls.filter((c) => c === 'POST /auth/v1/signup');

for (const [name, state] of [
  ['ohne Netz', 'down'],
  ['bei einem Serverfehler', 'broken'],
] as const) {
  test(`Start ${name}: nur "Erneut versuchen", danach ist das alte Konto da`, async ({
    page,
    context,
  }) => {
    const server = await fakeAccountServer(context);
    server.state = state;
    await storeOldSession(page);
    await page.goto('/');
    await expect(page.getByTestId('offline-screen')).toBeVisible();
    await expect(page.getByRole('button')).toHaveCount(1);
    await expect(page.getByTestId('welcome-play')).toHaveCount(0);

    // Still down: the same screen again, and nothing is lost
    const before = server.calls.length;
    await page.getByTestId('offline-retry').click();
    await expect.poll(() => server.calls.length).toBeGreaterThan(before);
    await expect(page.getByTestId('offline-screen')).toBeVisible();
    expect(await storedUser(page)).toBe(OLD_ID);

    server.state = 'up';
    await page.getByTestId('offline-retry').click();
    await expect(page.getByTestId('stat-name')).toHaveText('AltesKonto');
    expect(await storedUser(page)).toBe(OLD_ID);
    expect(signUps(server.calls)).toEqual([]);
  });
}

test('Abgelaufene Anmeldung ohne Netz: lädt von selbst, sobald das Netz zurück ist', async ({
  page,
  context,
}) => {
  const server = await fakeAccountServer(context);
  server.state = 'down';
  await storeOldSession(page, -100);
  await page.goto('/');
  await expect(page.getByTestId('offline-screen')).toBeVisible();
  expect(await storedUser(page)).toBe(OLD_ID);
  server.state = 'up';
  await page.evaluate(() => window.dispatchEvent(new Event('online')));
  await expect(page.getByTestId('stat-name')).toHaveText('AltesKonto', { timeout: 30_000 });
  expect(signUps(server.calls)).toEqual([]);
});

test('Gelöschtes Konto: zurück zur Anmeldung, der Einladungslink bleibt gemerkt', async ({
  page,
  context,
}) => {
  const server = await fakeAccountServer(context);
  server.deleted = true;
  await storeOldSession(page);
  await page.goto('/join/ABCDEFGH');
  await expect(page.getByTestId('welcome-screen')).toBeVisible();
  expect(await storedUser(page)).toBeNull();
  await page.getByTestId('welcome-play').click();
  await page.getByTestId('signin-guest').click();
  await expect(page.getByTestId('username-screen')).toBeVisible();
  expect(await storedUser(page)).toBe(NEW_ID);
  expect(await page.evaluate(() => localStorage.getItem('rr.join.v1'))).toContain('ABCDEFGH');
});

test('Profil: Fehler beim Sichern und Abmelden sind zu sehen, das Konto bleibt', async ({
  page,
  context,
}) => {
  const server = await fakeAccountServer(context);
  await storeOldSession(page);
  await page.goto('/');
  await openTab(page, 'profile');
  await page.getByTestId('link-email').click();
  await page.getByTestId('email-input').fill('anna@example.com');
  await page.getByTestId('email-submit').click();
  await expect(page.getByTestId('account-error')).toContainText('nicht geklappt');

  server.state = 'down';
  await page.getByTestId('sign-out').click();
  await expect(page.getByTestId('sign-out-text')).toContainText('für immer verloren');
  await page.getByTestId('sign-out-yes').click();
  await expect(page.getByTestId('account-error')).toContainText('Keine Verbindung');
  await expect(page.getByTestId('profile-username')).toHaveText('AltesKonto');
  expect(await storedUser(page)).toBe(OLD_ID);

  server.state = 'up';
  await page.getByTestId('sign-out').click();
  await page.getByTestId('sign-out-yes').click();
  await expect(page.getByTestId('welcome-screen')).toBeVisible();
  expect(await storedUser(page)).toBeNull();
});
