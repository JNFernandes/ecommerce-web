import { expect, test as base, type Locator, type Page } from '@playwright/test';
import { composeSkipReason, startServices, stopServices, type StoppableService } from './compose';
import { BASE_URL, stackIsReady, type Credentials } from './platform';
import { poll, retryUntilPasses } from './poll';

/**
 * Playwright's `test` for the real stack (`playwright.stack.config.ts`). Unlike `support/test.ts`
 * nothing is mocked: every request reaches the gateway at E2E_BASE_URL (default
 * http://localhost:8090), which serves the web app and the APIs on one origin.
 *
 * - Every test skips with a clear message when the stack is not reachable.
 * - `services.stop([...])` stops compose services for one test and always starts them again in
 *   the fixture's teardown (which runs even after a failure or a timeout), then waits until they
 *   answer through the gateway.
 */

const NOT_READY = `The stack is not reachable at ${BASE_URL} (GET /healthz and GET /api/inventory/products must answer 200). Start ecommerce-infra with \`docker compose --profile apps up -d --build\` and wait for healthy services; see docs/e2e.md.`;

export interface Services {
  /** Stops these services until the end of the test (or an explicit `start`). */
  readonly stop: (names: readonly StoppableService[]) => Promise<void>;
  /** Starts them again now and waits until they answer through the gateway. */
  readonly start: (names: readonly StoppableService[]) => Promise<void>;
}

/** A path behind the gateway that answers anything but 502–504 once the service is up. */
const PROBE: Record<StoppableService, string | null> = {
  inventory: '/api/inventory/products?limit=1',
  notifications: '/api/notifications',
  ai: '/api/ai/health',
  // A worker with no HTTP endpoint: the tests wait for the outcome it produces instead.
  payments: null,
};

async function waitUntilAnswering(names: readonly StoppableService[]) {
  for (const name of names) {
    const path = PROBE[name];
    if (path === null) continue;
    await poll(
      async () => {
        try {
          const response = await fetch(`${BASE_URL}${path}`, {
            signal: AbortSignal.timeout(5_000),
          });
          return response.status < 502 || response.status > 504;
        } catch {
          return false;
        }
      },
      `${name} did not answer through the gateway after restarting`,
      120_000,
    ).toBe(true);
  }
}

export const test = base.extend<{ services: Services }, { stackReady: boolean }>({
  stackReady: [
    // eslint-disable-next-line no-empty-pattern -- Playwright fixtures must destructure their (no) dependencies.
    async ({}, use) => {
      await use(await stackIsReady());
    },
    { scope: 'worker' },
  ],
  page: async ({ page, stackReady }, use, testInfo) => {
    testInfo.skip(!stackReady, NOT_READY);
    await use(page);
  },
  services: async ({ stackReady }, use, testInfo) => {
    testInfo.skip(!stackReady, NOT_READY);
    testInfo.skip(composeSkipReason !== null, composeSkipReason ?? '');
    const stopped = new Set<StoppableService>();
    const services: Services = {
      stop: async (names) => {
        for (const name of names) stopped.add(name);
        await stopServices(names);
      },
      start: async (names) => {
        await startServices(names);
        await waitUntilAnswering(names);
        for (const name of names) stopped.delete(name);
      },
    };
    try {
      await use(services);
    } finally {
      if (stopped.size > 0) await services.start([...stopped]);
    }
  },
});

export { expect };
export type { Locator, Page } from '@playwright/test';

/** Skips the test unless ADMIN_EMAIL and ADMIN_PASSWORD are set. */
export const ADMIN_SKIP_REASON =
  'ADMIN_EMAIL and ADMIN_PASSWORD are not set: the admin specs need the seeded administrator.';

/** Skips the test unless the real LLM is on. */
export const LLM_SKIP_REASON =
  'E2E_LLM is not "true": the @llm specs call the real model (they need ANTHROPIC_API_KEY in the stack).';
export const llmEnabled = process.env.E2E_LLM === 'true';

/** The short id the app shows: the first 8 characters, upper-cased. */
export const shortId = (orderId: string) => orderId.slice(0, 8).toUpperCase();

/**
 * Types a secret into a field without it appearing in the report: Playwright titles a `fill` step
 * with its value (`Fill "…"`), so the value is set through `evaluate` (titled "Evaluate") with the
 * native setter and an `input` event, which React's change handling listens for. Used for every
 * password and for the administrator's email.
 */
export async function fillPrivately(field: Locator, value: string) {
  await field.evaluate((element, text) => {
    if (!(element instanceof HTMLInputElement)) throw new Error('Not an input');
    // The prototype's own setter (with the element as receiver), so React sees a real change.
    Reflect.set(HTMLInputElement.prototype, 'value', text, element);
    element.dispatchEvent(new Event('input', { bubbles: true }));
  }, value);
}

/**
 * Empties these fields if they are still on screen. A failure's error context (error-context.md,
 * an aria snapshot) records input values, password fields included, so every form that takes a
 * secret is emptied in a `finally` before a failure can be recorded.
 */
export async function clearSecrets(...fields: readonly Locator[]) {
  for (const field of fields) {
    if (await field.isVisible()) await fillPrivately(field, '');
  }
}

const WRONG_DETAILS = "That email and password don't match. Check them and try again.";

/**
 * Fills and submits the sign-in form that is on screen and waits until the app leaves it. A rate
 * limit ("Too many attempts", expected on a full run: see platform.ts) is waited out and the form
 * sent again; refused details fail at once (for the administrator: check ADMIN_EMAIL and
 * ADMIN_PASSWORD).
 */
export async function submitSignIn(page: Page, { email, password }: Credentials) {
  await expect(page).toHaveURL(/\/sign-in/);
  await expect(page.getByRole('heading', { level: 1, name: 'Sign in' })).toBeVisible();
  const emailField = page.getByLabel('Email');
  const passwordField = page.getByLabel('Password');
  const refusedMessage = page.getByText(WRONG_DETAILS);
  const outcome = { refused: false };
  try {
    await retryUntilPasses(
      async () => {
        // An earlier attempt went through after its check timed out: nothing left to do.
        if (!new URL(page.url()).pathname.startsWith('/sign-in')) return;
        await fillPrivately(emailField, email);
        await fillPrivately(passwordField, password);
        await page.getByRole('button', { name: 'Sign in' }).click();
        // Signed in, or refused: either ends the retries. On a rate limit neither shows within
        // 10 s (the form keeps its "Too many attempts" message) and the attempt is repeated.
        const signedIn = page.getByRole('button', { name: /^Account menu/ });
        await expect(signedIn.or(refusedMessage)).toBeVisible({ timeout: 10_000 });
        outcome.refused = await refusedMessage.isVisible();
      },
      'sign-in kept being rate limited',
      120_000,
    );
  } finally {
    await clearSecrets(emailField, passwordField);
  }
  if (outcome.refused) throw new Error('Sign-in was refused: the email and password do not match.');
  await expect(page).not.toHaveURL(/\/sign-in/);
}

/** Opens `path` signed out, is sent to sign-in, signs in and comes back to `path`. */
export async function signInAt(page: Page, path: string, credentials: Credentials) {
  await page.goto(`/sign-in?returnTo=${encodeURIComponent(path)}`);
  await submitSignIn(page, credentials);
  await expect(page).toHaveURL(path);
}

/** The header's notifications link (its name carries the unread count). */
export const bell = (page: Page) =>
  page.getByRole('banner').getByRole('link', { name: /^Notifications/ });

/** The main navigation link `name`. */
export const navLink = (page: Page, name: string) =>
  page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name, exact: true });

/** An order's row on the Orders page: "Order ABCDEF12, <Status>, …". */
export const orderRow = (page: Page, orderId: string, status?: string) =>
  page
    .getByRole('tabpanel')
    .getByRole('link', { name: new RegExp(`^Order ${shortId(orderId)}, ${status ?? '[^,]+'},`) });

/** Every order row on the Orders page. */
export const orderRows = (page: Page) =>
  page.getByRole('tabpanel').getByRole('link', { name: /^Order [0-9A-F]{8},/ });

const ACCOUNT_SETTING_UP = 'Your account is still being set up. Please try again in a minute.';

/**
 * Presses "Place order" in the cart and waits for the placed screen; returns the new order's id.
 * Orders learns about a new account from an event, so right after registering it may refuse the
 * order with "Your account is still being set up" (nothing was placed): only then, as the message
 * asks, the button is pressed again. Any other outcome fails the test.
 */
export async function placeOrderInCart(page: Page): Promise<string> {
  const placeOrder = page
    .getByRole('region', { name: 'Order summary' })
    .getByRole('button', { name: 'Place order' });
  const placed = /\/orders\/placed\/([0-9a-f-]{36})$/;
  await placeOrder.click();
  await retryUntilPasses(async () => {
    if (placed.test(page.url())) return;
    if (await page.getByText(ACCOUNT_SETTING_UP).isVisible()) {
      await placeOrder.click();
    }
    await expect(page).toHaveURL(placed, { timeout: 5_000 });
  }, 'the order was never placed');
  return placed.exec(page.url())?.[1] ?? '';
}
