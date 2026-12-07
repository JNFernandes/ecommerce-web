import { defineConfig, devices } from '@playwright/test';

/**
 * End-to-end tests against the real platform (constitution XII: PR runs use the mocked network of
 * `playwright.config.ts`; nightly runs use the real compose stack). Nothing is mocked: the
 * ecommerce-infra gateway at E2E_BASE_URL (default http://localhost:8090) serves the web app and
 * the APIs on one origin. There is no `webServer`: start the stack first (docs/e2e.md).
 *
 * - `stack`: every spec in e2e/stack except the demo walkthrough (`npm run e2e:stack`).
 * - `stack-demo`: the paced, recorded walkthrough tagged @demo (`npm run e2e:demo`).
 *
 * One worker, in file order: the compose specs stop shared services, and the gateway's auth rate
 * limit (10 a minute per client IP) is shared by every test anyway, so parallel workers would only
 * wait on each other. Artifacts go to e2e/artifacts (git-ignored).
 */

const BASE_URL = process.env.E2E_BASE_URL ?? 'http://localhost:8090';
const ARTIFACTS = 'e2e/artifacts';

export default defineConfig({
  testDir: './e2e/stack',
  outputDir: `${ARTIFACTS}/results`,
  fullyParallel: false,
  workers: 1,
  forbidOnly: Boolean(process.env.CI),
  retries: process.env.CI ? 1 : 0,
  // A test registers its user and may wait out the auth rate limit, then a 60 s platform outcome.
  timeout: 5 * 60_000,
  expect: { timeout: 15_000 },
  reporter: [
    [process.env.CI ? 'github' : 'list'],
    ['html', { open: 'never', outputFolder: `${ARTIFACTS}/report` }],
  ],
  globalTeardown: './e2e/support/global-teardown.ts',
  use: {
    ...devices['Desktop Chrome'],
    baseURL: BASE_URL,
    trace: 'on-first-retry',
    screenshot: 'only-on-failure',
    video: 'retain-on-failure',
  },
  projects: [
    {
      name: 'stack',
      grepInvert: /@demo/,
    },
    {
      name: 'stack-demo',
      grep: /@demo/,
      timeout: 15 * 60_000,
      use: {
        viewport: { width: 1280, height: 720 },
        launchOptions: { slowMo: 250 },
        // The walkthrough records its own video at e2e/artifacts/demo.webm (demo.spec.ts).
        video: 'off',
        trace: 'off',
      },
    },
  ],
});
