import { defineConfig, devices } from '@playwright/test';

const DEFAULT_URL = 'http://localhost:4173';
const DEMO_URL = 'http://localhost:4174';

/**
 * End-to-end tests run against production builds served by `vite preview`, which sends the
 * security headers (security-headers.config.ts). Three projects (specs/008 contracts/quality-ci.md):
 *
 * - `e2e`: the default build (demo mode off), every spec except the demo guide and the sweep.
 * - `demo`: a demo-mode build (`VITE_DEMO_MODE=true`) on its own port, for `demo.spec.ts`.
 * - `sweep`: the accessibility, layout and title sweep of every route (the demo row uses 4174).
 */
export default defineConfig({
  testDir: './e2e',
  fullyParallel: true,
  forbidOnly: Boolean(process.env.CI),
  retries: process.env.CI ? 2 : 0,
  reporter: process.env.CI ? [['github'], ['html', { open: 'never' }]] : 'list',
  use: {
    trace: 'retain-on-failure',
  },
  projects: [
    {
      name: 'e2e',
      testIgnore: ['**/demo.spec.ts', '**/sweep.spec.ts'],
      use: { ...devices['Desktop Chrome'], baseURL: DEFAULT_URL },
    },
    {
      name: 'demo',
      testMatch: '**/demo.spec.ts',
      use: { ...devices['Desktop Chrome'], baseURL: DEMO_URL },
    },
    {
      name: 'sweep',
      testMatch: '**/sweep.spec.ts',
      use: { ...devices['Desktop Chrome'], baseURL: DEFAULT_URL },
    },
  ],
  webServer: [
    {
      // The shipped build, with the bundle budgets checked.
      command: 'npm run build && npx vite preview --port 4173 --strictPort',
      url: DEFAULT_URL,
      reuseExistingServer: !process.env.CI,
      timeout: 120_000,
    },
    {
      // A demo-mode build in its own folder. It is never shipped, so it skips the size budgets
      // but keeps the password check. Vite allows one `preview` per project by default; this one
      // serves another folder on another port, so it bypasses that lock.
      command:
        'npx vite build --outDir dist-demo && node scripts/check-bundle-size.mjs --dist dist-demo --skip-budgets && npx vite preview --outDir dist-demo --port 4174 --strictPort --bypass-lock',
      url: DEMO_URL,
      env: { VITE_DEMO_MODE: 'true' },
      reuseExistingServer: !process.env.CI,
      timeout: 120_000,
    },
  ],
});
