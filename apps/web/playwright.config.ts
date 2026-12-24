import { defineConfig, devices } from '@playwright/test';
import { ACCOUNT_APP_PORT, FAKE_SERVER } from './e2e/accountServer.ts';

const PORT = 4173;

export default defineConfig({
  testDir: 'e2e',
  testMatch: '**/*.e2e.ts',
  // Tests against the real stack have their own configuration (playwright.server.config.ts).
  testIgnore: '**/*.server.e2e.ts',
  timeout: 60_000,
  expect: { timeout: 15_000 },
  workers: 1,
  fullyParallel: false,
  retries: process.env['CI'] ? 1 : 0,
  reporter: [['list'], ['html', { open: 'never' }]],
  use: {
    baseURL: `http://127.0.0.1:${PORT}`,
    // The app starts in the language of the browser; the tests expect German texts.
    locale: 'de-DE',
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
  },
  projects: [
    {
      name: 'mobile-chromium',
      use: {
        ...devices['Desktop Chrome'],
        viewport: { width: 412, height: 915 },
        hasTouch: true,
        isMobile: true,
        deviceScaleFactor: 1,
      },
    },
  ],
  // Started one after the other.
  webServer: [
    {
      command: `pnpm build && pnpm exec vite preview --port ${PORT} --strictPort`,
      url: `http://127.0.0.1:${PORT}`,
      reuseExistingServer: !process.env['CI'],
      timeout: 180_000,
    },
    // For account.e2e.ts: the app with a server address, which the tests answer themselves.
    {
      command:
        'pnpm exec vite build --outDir dist-account --emptyOutDir && ' +
        `pnpm exec vite preview --outDir dist-account --port ${ACCOUNT_APP_PORT} --strictPort`,
      url: `http://127.0.0.1:${ACCOUNT_APP_PORT}`,
      reuseExistingServer: !process.env['CI'],
      timeout: 180_000,
      env: {
        VITE_SUPABASE_URL: FAKE_SERVER,
        VITE_SUPABASE_PUBLISHABLE_KEY: 'test',
        VITE_AUTH_EMAIL: '1',
      },
    },
  ],
});
