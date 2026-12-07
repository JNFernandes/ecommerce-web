import { adminCredentials, catalog, newCustomer, pickProducts } from '../support/platform';
import { PLATFORM_TIMEOUT_MS } from '../support/poll';
import {
  ADMIN_SKIP_REASON,
  expect,
  LLM_SKIP_REASON,
  llmEnabled,
  navLink,
  orderRow,
  placeOrderInCart,
  submitSignIn,
  test,
  type Page,
} from '../support/stack';

/**
 * The five-minute demo script (docs/demo.md) as a paced, recorded walkthrough on the real stack:
 * sign in, shop, add to cart, place an order, watch it confirm, ask the assistant, approve a
 * cancellation, and the admin AI usage. Run only by `npm run e2e:demo` (project `stack-demo`:
 * slowMo, 1280×720); the video is written to e2e/artifacts/demo.webm, never committed. It needs
 * the whole platform: ADMIN_EMAIL/ADMIN_PASSWORD, E2E_LLM=true and E2E_COMPOSE_DIR (Payments is
 * paused so the second order stays cancellable).
 */

const VIDEO_PATH = 'e2e/artifacts/demo.webm';
const SIZE = { width: 1280, height: 720 };

/** The assistant composer, and a sent question's finished answer. */
const composer = (page: Page) => page.getByRole('textbox', { name: 'Message the assistant' });
const answered = (page: Page) =>
  expect(page.getByRole('button', { name: 'Send' })).toBeVisible({ timeout: PLATFORM_TIMEOUT_MS });

test('should_walk_through_the_demo_script @demo', async ({ browser, stackReady, services }) => {
  test.skip(!stackReady, 'The stack is not reachable; see docs/e2e.md.');
  test.skip(!llmEnabled, LLM_SKIP_REASON);
  const admin = adminCredentials();
  test.skip(admin === null, ADMIN_SKIP_REASON);
  if (admin === null) return;

  const [first, second] = pickProducts(await catalog(), 2);
  if (!first || !second) throw new Error('No orderable products');
  const customer = await newCustomer('Demo');

  const context = await browser.newContext({
    viewport: SIZE,
    recordVideo: { dir: 'e2e/artifacts/results/demo-raw', size: SIZE },
  });
  const page = await context.newPage();
  const video = page.video();
  try {
    // 1. Sign in.
    await page.goto('/sign-in');
    await submitSignIn(page, customer.credentials);
    await expect(page.getByRole('heading', { level: 1, name: 'Shop' })).toBeVisible();

    // 2. Shop: search, then back to everything.
    const search = page.getByRole('searchbox', { name: 'Search products' });
    await search.pressSequentially(first.name.slice(0, 5), { delay: 80 });
    await expect(page.getByRole('heading', { level: 2, name: first.name })).toBeVisible();
    await search.fill('');

    // 3. Add to cart.
    await page.getByRole('button', { name: `Add ${first.name} to cart` }).click();
    await page.getByRole('button', { name: `Add ${second.name} to cart` }).click();
    await page.getByRole('link', { name: 'Cart, 2 items' }).click();
    await expect(page.getByRole('heading', { level: 1, name: 'Your cart' })).toBeVisible();

    // 4. Place the order and 5. watch it confirm.
    await placeOrderInCart(page);
    await expect(page.getByRole('heading', { level: 1, name: 'Order placed' })).toBeVisible();
    await expect(page.getByText('Confirmed', { exact: true })).toBeVisible({
      timeout: PLATFORM_TIMEOUT_MS,
    });

    // 6. Ask the assistant.
    await page.getByRole('link', { name: 'Ask assistant' }).click();
    await page.getByRole('button', { name: 'What is the status of my last order?' }).click();
    await expect(
      page.getByRole('list', { name: 'What the assistant did' }).getByRole('listitem').first(),
    ).toBeVisible({ timeout: PLATFORM_TIMEOUT_MS });
    await answered(page);

    // 7. Approve a cancellation: with Payments paused the next order stays PENDING.
    await services.stop(['payments']);
    await navLink(page, 'Shop').click();
    await page.getByRole('button', { name: `Add ${first.name} to cart` }).click();
    await page.getByRole('link', { name: 'Cart, 1 item' }).click();
    const pendingId = await placeOrderInCart(page);
    await expect(page.getByText('Pending', { exact: true })).toBeVisible();
    await page.getByRole('link', { name: 'Ask assistant' }).click();
    await composer(page).pressSequentially(`Please cancel my pending order ${pendingId}.`, {
      delay: 20,
    });
    await composer(page).press('Enter');
    const card = page.getByRole('region', { name: 'Cancel order' }).last();
    await expect(card).toBeVisible({ timeout: PLATFORM_TIMEOUT_MS });
    await answered(page);
    await card.getByRole('button', { name: 'Approve cancellation' }).click();
    await expect(page.getByText('Order cancelled.', { exact: true })).toBeVisible({
      timeout: PLATFORM_TIMEOUT_MS,
    });
    await navLink(page, 'Orders').click();
    await expect(orderRow(page, pendingId, 'Cancelled')).toBeVisible({
      timeout: PLATFORM_TIMEOUT_MS,
    });
    await services.start(['payments']);

    // 8. The administrator's view of the assistant's usage.
    await page.getByRole('button', { name: /^Account menu/ }).click();
    await page.getByRole('menuitem', { name: 'Sign out' }).click();
    await page.getByRole('link', { name: 'Sign in' }).click();
    await submitSignIn(page, admin);
    await page.getByRole('link', { name: 'Admin', exact: true }).click();
    await page
      .getByRole('navigation', { name: 'Admin' })
      .getByRole('link', { name: 'AI usage' })
      .click();
    await expect(page.getByRole('table', { name: 'Usage by day' })).toBeVisible();
  } finally {
    await context.close();
  }
  await video?.saveAs(VIDEO_PATH);
});
