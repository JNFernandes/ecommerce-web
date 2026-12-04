import { expect, test, type Page } from './support/test';
import { GROUNDED_TEXT, mockAssistant } from './support/assistant';
import { CUSTOMER, mockIdentity, signInWithForm } from './support/identity';
import { mockInventory } from './support/inventory';
import { mockOrders, PLACED_ORDER_ID } from './support/orders';

/**
 * US-08 US7 (research R19, FR-070, FR-071, SC-008): after a full mocked demo (sign in, add to cart,
 * place an order, one assistant exchange) the browser keeps nothing, and the console never shows
 * the token, the password, the prompt or the email.
 */

/** The fake values that must never reach storage or the console (e2e/support/identity.ts). */
const FAKE_TOKEN = 'fake-access-token';
const FAKE_PASSWORD = 'fake password';
const PROMPT = 'Fake private question about my last order';

/** What the browser kept for this origin. */
async function storedState(page: Page) {
  return page.evaluate(async () => ({
    // eslint-disable-next-line no-restricted-syntax -- reads only the count, to prove storage is empty (FR-071)
    localStorage: window.localStorage.length,
    // eslint-disable-next-line no-restricted-syntax -- reads only the count, to prove storage is empty (FR-071)
    sessionStorage: window.sessionStorage.length,
    indexedDB: (await window.indexedDB.databases()).length,
    cookie: document.cookie,
    caches: (await window.caches.keys()).length,
  }));
}

test('should_keep_nothing_in_the_browser_and_log_nothing_private_after_a_demo', async ({
  page,
}) => {
  const consoleText: string[] = [];
  page.on('console', (message) => consoleText.push(message.text()));
  page.on('pageerror', (error) => consoleText.push(error.message));

  await mockIdentity(page);
  await mockInventory(page);
  await mockOrders(page, { place: 'created' });
  await mockAssistant(page);

  // Sign in.
  await page.goto('/sign-in');
  await signInWithForm(page);
  await expect(page.getByText('5 products')).toBeVisible();

  // Add to cart and place the order (in-app navigation: the cart lives in memory).
  await page.getByRole('button', { name: 'Add Wireless Mouse to cart' }).click();
  await page.getByRole('link', { name: /^Cart, \d+ items?$/ }).click();
  await page
    .getByRole('region', { name: 'Order summary' })
    .getByRole('button', { name: 'Place order' })
    .click();
  await expect(page).toHaveURL(`/orders/placed/${PLACED_ORDER_ID}`);
  await expect(page.getByRole('heading', { level: 1, name: 'Order placed' })).toBeVisible();

  // One assistant exchange.
  await page.getByRole('link', { name: 'Ask assistant' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Order assistant' })).toBeVisible();
  const composer = page.getByRole('textbox', { name: 'Message the assistant' });
  await composer.fill(PROMPT);
  await composer.press('Enter');
  await expect(page.locator('main ol').first().getByText(PROMPT)).toBeVisible();
  await expect(
    page.locator('main ol').first().getByText(GROUNDED_TEXT.replaceAll('**', '')),
  ).toBeVisible();

  expect(await storedState(page)).toEqual({
    localStorage: 0,
    sessionStorage: 0,
    indexedDB: 0,
    cookie: '',
    caches: 0,
  });

  const logged = consoleText.join('\n');
  for (const secret of [FAKE_TOKEN, FAKE_PASSWORD, PROMPT, CUSTOMER.email]) {
    expect(logged, `the console must not show "${secret}"`).not.toContain(secret);
  }
});
