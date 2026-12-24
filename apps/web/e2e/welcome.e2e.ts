import { expect, test } from '@playwright/test';

test.describe('englischer Browser', () => {
  test.use({ locale: 'en-US' });

  test('Sprache: startet englisch, die Wahl auf dem Willkommensbildschirm bleibt', async ({
    page,
  }) => {
    const html = page.locator('html');
    await page.goto('/');
    await expect(page.getByTestId('welcome-play')).toHaveText('Play');
    await expect(html).toHaveAttribute('lang', 'en');
    for (const id of ['de', 'en']) {
      const box = await page.getByTestId(`welcome-lang-${id}`).boundingBox();
      expect(Math.min(box?.width ?? 0, box?.height ?? 0)).toBeGreaterThanOrEqual(44);
    }
    await page.getByTestId('welcome-lang-de').click();
    await expect(page.getByTestId('welcome-play')).toHaveText('Spielen');
    await expect(html).toHaveAttribute('lang', 'de');
    await page.reload();
    await expect(page.getByTestId('welcome-play')).toHaveText('Spielen');
    await expect(html).toHaveAttribute('lang', 'de');
  });
});
