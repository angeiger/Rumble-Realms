/**
 * Matches between two humans against the LOCAL Supabase stack (SPEC 8.2, 14.3, D-099): two
 * browser contexts with their own guest accounts, real Realtime, real Edge Function. Start with
 * `pnpm test:e2e:server`. Two software-rendered battles run at the same time here, so the
 * matches are as short as the case allows; only the ranked one is played to the end.
 */
import { expect, test, type Browser, type BrowserContext, type Page } from '@playwright/test';
import {
  battle,
  collectErrors,
  enterGame,
  handleWelcomePack,
  lives,
  openTab,
  parseEloLine,
  reloadToMenu,
  signUp,
  uniqueName,
} from './helpers.ts';
import { missingMessage, missingSettings } from './serverEnv.ts';
import {
  befriend,
  grant,
  onlineMatchesOf,
  packsOf,
  profileById,
  profileByName,
} from './serverHelpers.ts';

const missing = missingSettings();
test.skip(missing.length > 0, missingMessage(missing));

interface Player {
  page: Page;
  name: string;
  id: string;
  errors: string[];
}

function newContext(browser: Browser, baseURL: string | undefined): Promise<BrowserContext> {
  return browser.newContext({
    ...(baseURL === undefined ? {} : { baseURL }),
    viewport: { width: 412, height: 915 },
    hasTouch: true,
    isMobile: true,
  });
}

async function enterAs(page: Page, prefix: string): Promise<Player> {
  const errors = collectErrors(page);
  const { name } = await enterGame(page, { name: uniqueName(prefix) });
  return { page, name, id: (await profileByName(name)).id, errors };
}

async function myTurn(page: Page): Promise<boolean> {
  const bar = page.getByTestId('draft-bar');
  return bar.evaluateAll((els) => els[0]?.getAttribute('data-my-turn') === 'true');
}

/**
 * Plays the first card for whoever is on turn until `done` says stop. Two software-rendered
 * battles leave about 8 frames per second, where one click takes 3 s: it gets most of a turn.
 */
async function playUntil(pages: readonly Page[], done: () => Promise<boolean>): Promise<void> {
  while (!(await done())) {
    const over = await Promise.all(pages.map((p) => p.getByTestId('result-title').isVisible()));
    if (over.every(Boolean) && !(await done())) {
      throw new Error('The match ended before the test got to the point it was waiting for.');
    }
    for (const page of pages) {
      if (!(await myTurn(page))) continue;
      const card = page.getByTestId('offer-card-0');
      if (await card.isVisible()) await card.click({ timeout: 12_000 }).catch(() => undefined);
    }
    await (pages[0] as Page).waitForTimeout(100);
  }
}

async function round(page: Page): Promise<number> {
  return Number(await battle(page).getAttribute('data-round'));
}

async function bothInRound(a: Page, b: Page, n: number): Promise<boolean> {
  return (await round(a)) >= n && (await round(b)) >= n;
}

/** Both screens show the same match, each from its own side. */
async function expectMirrored(a: Page, b: Page): Promise<void> {
  const [la, lb] = [await lives(a), await lives(b)];
  expect(lb).toEqual({ me: la.opp, opp: la.me });
}

async function giveUp(page: Page): Promise<void> {
  await page.getByTestId('leave-button').click();
  await page.getByTestId('leave-giveup').click();
  await expect(page.getByTestId('result-title')).toHaveAttribute('data-outcome', 'loss');
}

test('Herausforderung: Freund nimmt an, erste Runde auf beiden Seiten gleich, Aufgeben ohne Wertung', async ({
  page,
  browser,
  baseURL,
}) => {
  test.setTimeout(5 * 60_000);
  const contextB = await newContext(browser, baseURL);
  try {
    const a = await enterAs(page, 'host');
    const b = await enterAs(await contextB.newPage(), 'gast');
    await befriend(a.id, b.id);
    const before = [await profileById(a.id), await profileById(b.id)];

    await reloadToMenu(a.page);
    await openTab(a.page, 'friends');
    await a.page.getByTestId(`friend-challenge-${b.id}`).click();
    await expect(a.page.getByTestId('host-dialog')).toHaveAttribute('data-kind', 'friend');

    await expect(b.page.getByTestId('challenge-text')).toContainText(a.name, { timeout: 25_000 });
    await b.page.getByTestId('challenge-accept').click();
    for (const p of [a, b]) {
      await expect(battle(p.page)).toBeVisible({ timeout: 25_000 });
      await expect(p.page.getByTestId('turn-clock')).toBeVisible();
    }
    await expect(battle(a.page)).toContainText(b.name);
    await expect(battle(b.page)).toContainText(a.name);

    for (const p of [a, b]) await p.page.getByTestId('speed-toggle').click();
    await playUntil([a.page, b.page], () => bothInRound(a.page, b.page, 2));
    await expectMirrored(a.page, b.page);

    await giveUp(b.page);
    await expect(a.page.getByTestId('result-title')).toHaveAttribute('data-outcome', 'win', {
      timeout: 25_000,
    });
    for (const p of [a, b]) await expect(p.page.getByTestId('result-friendly')).toBeVisible();

    const [match, ...others] = await onlineMatchesOf(a.id, b.id);
    expect(others).toEqual([]);
    expect(match).toMatchObject({ kind: 'friendly', player_a: a.id, result: 'a_won' });
    expect(match?.picks.length).toBeGreaterThanOrEqual(6);
    expect([await profileById(a.id), await profileById(b.id)]).toEqual(before);
    expect(a.errors).toEqual([]);
    expect(b.errors).toEqual([]);
  } finally {
    await contextB.close();
  }
});

test('Einladungslink: neuer Spieler meldet sich an, nimmt an und spielt nach Neuladen weiter', async ({
  page,
  browser,
  baseURL,
}) => {
  test.setTimeout(5 * 60_000);
  const contextB = await newContext(browser, baseURL);
  try {
    const a = await enterAs(page, 'host');
    await openTab(a.page, 'friends');
    await a.page.getByTestId('invite-link-button').click();
    await expect(a.page.getByTestId('host-dialog')).toHaveAttribute('data-kind', 'link');
    const link = /https?:\/\/\S+\/join\/([A-Z0-9]{8})/.exec(
      (await a.page.getByTestId('host-link').textContent()) ?? '',
    );
    expect(link).not.toBeNull();

    // A new player opens the link: guest account and name come first, then the question.
    const pageB = await contextB.newPage();
    const errorsB = collectErrors(pageB);
    const nameB = uniqueName('gast');
    await pageB.goto(`/join/${link?.[1] ?? ''}`);
    await signUp(pageB, nameB);
    await handleWelcomePack(pageB, 'open');
    await expect(pageB.getByTestId('join-ask')).toBeVisible();
    await pageB.getByTestId('join-accept').click();
    for (const p of [a.page, pageB]) await expect(battle(p)).toBeVisible({ timeout: 25_000 });
    const idB = (await profileByName(nameB)).id;

    // Two picks, then B loses the app and comes back into the same match.
    const picks = async (): Promise<number> =>
      (await onlineMatchesOf(a.id, idB))[0]?.picks.length ?? 0;
    await playUntil([a.page, pageB], async () => (await picks()) >= 2);
    await reloadToMenu(pageB);
    await pageB.getByTestId('online-open-resume').click();
    await expect(battle(pageB)).toBeVisible({ timeout: 25_000 });
    const resumedAt = await picks();
    await playUntil([a.page, pageB], async () => (await picks()) > resumedAt);
    expect(await round(pageB)).toBe(await round(a.page));

    await giveUp(a.page);
    await expect(pageB.getByTestId('result-title')).toHaveAttribute('data-outcome', 'win', {
      timeout: 25_000,
    });
    expect((await onlineMatchesOf(a.id, idB)).map((m) => [m.kind, m.result])).toEqual([
      ['friendly', 'b_won'],
    ]);
    expect(a.errors).toEqual([]);
    expect(errorsB).toEqual([]);
  } finally {
    await contextB.close();
  }
});

test('Rangliste: zwei Spieler finden sich, ganzes Match, Elo und Pack auf beiden Seiten', async ({
  page,
  browser,
  baseURL,
}) => {
  test.setTimeout(20 * 60_000); // up to 7 rounds; 11 min in the VM, much less in the CI
  const contextB = await newContext(browser, baseURL);
  try {
    const a = await enterAs(page, 'erste');
    const b = await enterAs(await contextB.newPage(), 'zweit');
    // An Elo of their own, so that no other waiting test account is within the window.
    await grant(a.id, { elo: 3010 });
    await grant(b.id, { elo: 3000 });

    await a.page.getByTestId('search-button').click();
    await expect(a.page.getByTestId('search-dialog')).toBeVisible();
    await b.page.getByTestId('search-button').click();
    for (const p of [a, b]) await expect(battle(p.page)).toBeVisible({ timeout: 25_000 });
    for (const p of [a, b]) await p.page.getByTestId('speed-toggle').click();

    const results = [a, b].map((p) => p.page.getByTestId('result-title'));
    await playUntil([a.page, b.page], async () => {
      const seen = await Promise.all(results.map((r) => r.isVisible()));
      return seen.every(Boolean);
    });
    await expectMirrored(a.page, b.page);

    const summary = await Promise.all(
      [a, b].map(async (p) => {
        await expect(p.page.getByTestId('result-report-state')).toHaveAttribute(
          'data-state',
          'done',
          { timeout: 30_000 },
        );
        const outcome = await p.page.getByTestId('result-title').getAttribute('data-outcome');
        const line = (await p.page.getByTestId('result-elo').textContent()) ?? '';
        const db = await profileById(p.id);
        const packs = (await packsOf(p.id)).filter((k) => k.kind === 'match').length;
        return { outcome, ...parseEloLine(line), dbElo: db.elo, games: db.games_played, packs };
      }),
    );
    for (const s of summary) {
      expect(s.elo).toBe(s.dbElo);
      expect(s.games).toBe(1);
      expect(s.packs).toBe(s.outcome === 'win' ? 1 : 0);
    }
    const outcomes = summary.map((s) => s.outcome).sort();
    expect([
      ['loss', 'win'],
      ['draw', 'draw'],
    ]).toContainEqual(outcomes);
    const [match] = await onlineMatchesOf(a.id, b.id);
    expect(match?.kind).toBe('ranked');
    expect(match?.result).not.toBe('pending');
    expect(a.errors).toEqual([]);
    expect(b.errors).toEqual([]);
  } finally {
    await contextB.close();
  }
});

test('Verbindungsabbruch: Gegner verschwindet, nach zwei verpassten Zügen gewinnt der andere', async ({
  page,
  browser,
  baseURL,
}) => {
  test.setTimeout(6 * 60_000);
  const contextB = await newContext(browser, baseURL);
  try {
    const a = await enterAs(page, 'bleib');
    const b = await enterAs(await contextB.newPage(), 'fort');
    await grant(a.id, { elo: 3510 });
    await grant(b.id, { elo: 3500 });
    await a.page.getByTestId('search-button').click();
    await expect(a.page.getByTestId('search-dialog')).toBeVisible();
    await b.page.getByTestId('search-button').click();
    await expect(battle(a.page)).toBeVisible({ timeout: 25_000 });
    await expect(battle(b.page)).toBeVisible({ timeout: 25_000 });
    await b.page.close();

    const result = a.page.getByTestId('result-title');
    await playUntil([a.page], () => result.isVisible());
    await expect(result).toHaveAttribute('data-outcome', 'win');
    await expect(a.page.getByTestId('result-report-state')).toHaveAttribute('data-state', 'done');
    // Two missed picks end the match in round 1: the Elo counts, a pack needs a whole round.
    await expect(a.page.getByTestId('result-pack')).toHaveCount(0);
    await expect(a.page.getByTestId('result-no-reward')).toHaveAttribute(
      'data-reason',
      'early_end',
    );
    const [pa, pb] = [await profileById(a.id), await profileById(b.id)];
    expect(pa.elo).toBeGreaterThan(3510);
    expect(pb.elo).toBeLessThan(3500);
    expect(pb.gold).toBe(0);
    expect(a.errors).toEqual([]);
  } finally {
    await contextB.close();
  }
});
