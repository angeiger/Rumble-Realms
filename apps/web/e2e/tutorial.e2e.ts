/** Tutorial (SPEC 9.4 to 9.6, D-102): practice fight, welcome pack, hints, start screen. */
import { expect, test, type Page } from '@playwright/test';
import {
  collectErrors,
  enterGame,
  handleWelcomePack,
  lives,
  openTab,
  signUp,
  skipPracticeFight,
  stat,
  uniqueName,
} from './helpers.ts';

const MATCH_KEY = 'rr.match.v1';

/** No open match in the browser, and the server has not counted a game. */
async function expectNothingBooked(page: Page): Promise<void> {
  expect(await page.evaluate((key) => localStorage.getItem(key), MATCH_KEY)).toBeNull();
  await openTab(page, 'profile');
  await expect(page.getByTestId('profile-games')).toHaveText('0');
  expect(await stat(page, 'elo')).toBe(1000);
  expect(await stat(page, 'gold')).toBe(0);
}

/**
 * The speech bubble covers neither the offered cards nor the lives and the round. New cards fly
 * in from below, right through the place of the bubble, so their flight is awaited first.
 */
async function expectBubbleClear(page: Page): Promise<void> {
  const overlaps = await page.evaluate(async () => {
    const flights = document
      .getAnimations()
      .filter((a) => (a as CSSAnimation).animationName === 'card-in');
    await Promise.all(flights.map((a) => a.finished.catch(() => undefined)));
    const box = (id: string) =>
      document.querySelector(`[data-testid="${id}"]`)?.getBoundingClientRect() ?? null;
    const bubble = box('coach');
    if (bubble === null) return [];
    const others = ['offer-card-0', 'offer-card-1', 'offer-card-2', 'draft-status'];
    return [...others, 'lives-me', 'lives-opponent', 'round-number', 'tutorial-skip'].filter(
      (id) => {
        const o = box(id);
        return (
          o !== null &&
          o.left < bubble.right &&
          o.right > bubble.left &&
          o.top < bubble.bottom &&
          o.bottom > bubble.top
        );
      },
    );
  });
  expect(overlaps).toEqual([]);
}

/** Plays the practice fight, noting which lines the mascot says. */
async function playPracticeFight(page: Page): Promise<string[]> {
  const lines: string[] = [];
  const end = page.getByTestId('tutorial-end');
  await page.getByTestId('speed-toggle').click();
  while (!(await end.isVisible())) {
    const line = await page.getByTestId('tutorial').getAttribute('data-line');
    if (line !== null && line !== '' && lines.at(-1) !== line) {
      lines.push(line);
      await page.waitForTimeout(450); // past the entry animation
      await expectBubbleClear(page);
    }
    const card = page.getByTestId('offer-card-1');
    if (await card.isVisible()) await card.click({ timeout: 2_000 }).catch(() => undefined);
    await page.waitForTimeout(100);
  }
  return lines;
}

test('Neuer Spieler: Übungskampf, Pack, Hinweise, Startbildschirm', async ({ page }) => {
  test.setTimeout(4 * 60_000);
  const errors = collectErrors(page);
  await page.goto('/');
  await signUp(page, uniqueName('tut'));

  // The practice fight comes first; the pack waits.
  await expect(page.getByTestId('tutorial')).toBeVisible();
  expect(await lives(page)).toEqual({ me: 4, opp: 2 });
  await expect(page.getByTestId('coach')).toHaveAttribute('data-line', 'pick');
  await expect(page.getByTestId('pack-modal')).toHaveCount(0);
  const skip = await page.getByTestId('tutorial-skip').boundingBox();
  expect(skip?.height).toBeGreaterThanOrEqual(44);
  expect(skip?.width).toBeGreaterThanOrEqual(44);

  const lines = await playPracticeFight(page);
  for (const line of ['pick', 'auto', 'lives', 'bonusFoe']) expect(lines).toContain(line);
  await expect(page.getByTestId('tutorial-end')).toHaveAttribute('data-won', 'true');
  await expect(page.getByTestId('result-screen')).toHaveCount(0);
  await page.getByTestId('tutorial-end-next').click();

  expect(await handleWelcomePack(page, 'open')).toBe('musketeer');

  // Hint 1: to the deck. Hint 2: swap a card. Hint 3: back to the fight.
  const hints = page.getByTestId('menu-hints');
  const ring = page.getByTestId('hint-ring');
  await expect(hints).toHaveAttribute('data-step', 'deck');
  await expect(ring).toBeVisible();
  await openTab(page, 'deck');
  await expect(hints).toHaveAttribute('data-step', 'swap');
  await expect(page.getByTestId('hint-text')).toContainText('Musketier');
  await page.getByTestId('deck-slot-3').click();
  await page.getByTestId('deck-card-musketeer').click();
  await expect(page.getByTestId('deck-slot-3')).toHaveAttribute('data-card', 'musketeer');
  await expect(hints).toHaveAttribute('data-step', 'fight');
  await page.getByTestId('tab-battle').click();
  await expect(hints).toHaveCount(0);
  await expect(page.getByTestId('play-button')).toBeVisible();

  await expectNothingBooked(page);

  // It does not come back.
  await page.reload();
  await expect(page.getByTestId('play-button')).toBeVisible();
  await expect(page.getByTestId('tutorial')).toHaveCount(0);
  await expect(hints).toHaveCount(0);
  expect(errors).toEqual([]);
});

test('Neuladen im Übungskampf beginnt von vorn, Überspringen und "Weiter" führen ans Ziel', async ({
  page,
}) => {
  await page.goto('/');
  await signUp(page, uniqueName('tut'));
  await page.getByTestId('offer-card-0').click();
  await expect(page.getByTestId('coach')).toHaveAttribute('data-line', 'turns');
  await page.reload();
  await expect(page.getByTestId('coach')).toHaveAttribute('data-line', 'pick');
  await expect(page.getByTestId('pack-modal')).toHaveCount(0);

  await skipPracticeFight(page);
  await handleWelcomePack(page, 'later');
  const hints = page.getByTestId('menu-hints');
  for (const step of ['deck', 'swap', 'fight']) {
    await expect(hints).toHaveAttribute('data-step', step);
    await page.getByTestId('hints-next').click();
  }
  await expect(hints).toHaveCount(0);
  await expect(page.getByTestId('tab-pager')).toHaveAttribute('data-tab', 'battle');
});

test('Profil: Tutorial wiederholen, ohne Pack und ohne Hinweise', async ({ page }) => {
  await enterGame(page);
  await openTab(page, 'profile');
  await page.getByTestId('tutorial-replay').click();
  await expect(page.getByTestId('coach')).toHaveAttribute('data-line', 'pick');
  await skipPracticeFight(page);
  await expect(page.getByTestId('tab-pager')).toHaveAttribute('data-tab', 'profile');
  await expect(page.getByTestId('pack-modal')).toHaveCount(0);
  await expect(page.getByTestId('menu-hints')).toHaveCount(0);
  await expectNothingBooked(page);
});
