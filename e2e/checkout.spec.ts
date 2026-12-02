import { expect, test, type Page } from '@playwright/test';
import { expectNoSeriousA11yViolations } from './support/a11y';
import { mockIdentity, signInWithForm } from './support/identity';
import { mockInventory } from './support/inventory';
import { mockOrders, PENDING_ORDER, PLACED_ORDER_ID } from './support/orders';

/**
 * US-03 milestone B, placing an order (the critical flow), against the production build with
 * Identity, Inventory and Orders mocked by `page.route`. The cart lives in memory only, so every
 * step navigates in-app (never `page.goto` once something is in the cart).
 */

const PLACED_PATH = `/orders/placed/${PLACED_ORDER_ID}`;

const line = (page: Page, name: string) => page.getByRole('article', { name });
const summary = (page: Page) => page.getByRole('region', { name: 'Order summary' });
const placeOrder = (page: Page) =>
  summary(page).getByRole('button', { name: /^(Place order|Placing order…)$/ });

async function signIn(page: Page) {
  await page.goto('/sign-in');
  await signInWithForm(page);
  await expect(page).toHaveURL('/');
  await expect(page.getByText('5 products')).toBeVisible();
}

async function addFromShop(page: Page, name: string) {
  await page.getByRole('button', { name: `Add ${name} to cart` }).click();
}

async function openCart(page: Page) {
  await page.getByRole('link', { name: /^Cart, \d+ items?$/ }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Your cart' })).toBeVisible();
}

test('should_place_an_order_once_and_follow_it_on_the_placed_screen', async ({ page }) => {
  await mockIdentity(page);
  await mockInventory(page);
  const orders = await mockOrders(page, { place: 'created' });
  await signIn(page);

  await addFromShop(page, 'Wireless Mouse');
  await openCart(page);
  await line(page, 'Wireless Mouse')
    .getByRole('button', { name: /^Increase quantity of Wireless Mouse$/i })
    .click();
  await expect(
    line(page, 'Wireless Mouse').getByRole('spinbutton', { name: 'Quantity of Wireless Mouse' }),
  ).toHaveValue('2');

  // The review panel: what will be ordered, the estimate and what happens next.
  await expect(summary(page).getByText('2 × Wireless Mouse')).toBeVisible();
  await expect(summary(page).getByText('Estimated subtotal')).toBeVisible();
  await expect(summary(page).getByText('€49.98')).toBeVisible();
  await expect(summary(page).getByRole('heading', { name: 'What happens next' })).toBeVisible();
  await expect(placeOrder(page)).toBeEnabled();
  await expectNoSeriousA11yViolations(page);

  await placeOrder(page).dblclick();

  await expect(page).toHaveURL(PLACED_PATH);
  await expect(page.getByRole('heading', { level: 1, name: 'Order placed' })).toBeVisible();
  await expect(page.getByText('Pending', { exact: true })).toBeVisible();
  await expect(page.getByText('Total €39.98')).toBeVisible();
  await expect(page.getByRole('link', { name: 'Cart', exact: true })).toBeVisible();
  await expectNoSeriousA11yViolations(page);

  expect(orders.placeRequests).toEqual([
    { items: [{ productId: 'SKU-001', quantity: 2, unitPrice: 24.99 }] },
  ]);

  // The next poll (3 s while pending) picks up the confirmation.
  orders.setOrder({ ...PENDING_ORDER, status: 'CONFIRMED' });
  await expect(page.getByText('Confirmed', { exact: true })).toBeVisible({ timeout: 10_000 });

  // Reloading reads the order again (after signing in) and never places it again.
  await page.reload();
  await expect(page).toHaveURL(`/sign-in?returnTo=${encodeURIComponent(PLACED_PATH)}`);
  await signInWithForm(page);
  await expect(page).toHaveURL(PLACED_PATH);
  await expect(page.getByText('Confirmed', { exact: true })).toBeVisible();
  expect(orders.placeRequests).toHaveLength(1);
});

test('should_block_place_order_while_an_item_is_sold_out', async ({ page }) => {
  await mockIdentity(page);
  const inventory = await mockInventory(page);
  const orders = await mockOrders(page, { place: 'created' });
  await signIn(page);

  await addFromShop(page, 'USB-C Hub');
  await addFromShop(page, 'Wireless Mouse');
  inventory.setStock('SKU-003', 0);
  await openCart(page);

  await expect(line(page, 'USB-C Hub').getByText('No longer available')).toBeVisible();
  await expect(placeOrder(page)).toBeDisabled();
  await expect(
    summary(page).getByText('Remove the items that are no longer available to place your order.'),
  ).toBeVisible();
  await expectNoSeriousA11yViolations(page);

  await page.getByRole('button', { name: 'Remove USB-C Hub' }).click();
  await expect(placeOrder(page)).toBeEnabled();
  expect(orders.placeRequests).toHaveLength(0);
});

test('should_keep_the_cart_and_explain_when_ordering_fails', async ({ page }) => {
  await mockIdentity(page);
  await mockInventory(page);
  const orders = await mockOrders(page, { place: 500 });
  await signIn(page);

  await addFromShop(page, '27-inch Monitor');
  await openCart(page);
  await placeOrder(page).click();

  await expect(page.getByRole('alert')).toHaveText(
    'Something went wrong on our side. Your order was not placed. Please try again.',
  );
  await expect(page).toHaveURL('/cart');
  await expect(line(page, '27-inch Monitor')).toBeVisible();
  await expect(placeOrder(page)).toBeEnabled();
  await expectNoSeriousA11yViolations(page);
  expect(orders.placeRequests).toHaveLength(1);

  // Trying again after the failure places the order.
  orders.setPlace('created');
  await placeOrder(page).click();
  await expect(page).toHaveURL(PLACED_PATH);
  expect(orders.placeRequests).toHaveLength(2);
});
