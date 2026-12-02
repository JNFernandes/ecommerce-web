import { expect, test, type Page } from '@playwright/test';
import { expectNoSeriousA11yViolations, expectNoSidewaysScroll } from './support/a11y';
import { mockIdentity, signInWithForm } from './support/identity';
import { mockInventory } from './support/inventory';
import { mockOrders } from './support/orders';

/**
 * US-03 milestone A, the cart page, against the production build with Identity, Inventory and
 * Orders mocked by `page.route`. The cart lives in memory only, so every step navigates in-app
 * (never `page.goto` once something is in the cart).
 */

const line = (page: Page, name: string) => page.getByRole('article', { name });
const quantity = (page: Page, name: string) =>
  line(page, name).getByRole('spinbutton', { name: `Quantity of ${name}`, exact: true });
const cartLink = (page: Page, name: string | RegExp) => page.getByRole('link', { name });

async function addFromShop(page: Page, name: string) {
  await page.getByRole('button', { name: `Add ${name} to cart` }).click();
}

async function signIn(page: Page) {
  await page.goto('/sign-in');
  await signInWithForm(page);
  await expect(page).toHaveURL('/');
  await expect(page.getByText('5 products')).toBeVisible();
}

test('should_review_adjust_revalidate_and_empty_the_cart', async ({ page }) => {
  await mockIdentity(page);
  const inventory = await mockInventory(page);
  const orders = await mockOrders(page);
  await signIn(page);

  await addFromShop(page, 'Wireless Mouse');
  await addFromShop(page, '27-inch Monitor');
  await addFromShop(page, 'USB-C Hub');
  await cartLink(page, 'Cart, 3 items').click();

  await expect(page).toHaveURL('/cart');
  await expect(page.getByRole('heading', { level: 1, name: 'Your cart' })).toBeVisible();
  const monitor = line(page, '27-inch Monitor');
  await expect(monitor.getByText('SKU SKU-004')).toBeVisible();
  await expect(monitor.getByText('Only 5 left')).toBeVisible();
  await expect(line(page, 'Wireless Mouse')).toBeVisible();
  await expect(line(page, 'USB-C Hub')).toBeVisible();

  // Raise the monitor to its stock: the increase button disables.
  const increase = monitor.getByRole('button', { name: /^Increase quantity of 27-inch monitor$/i });
  for (let press = 1; press < 5; press++) await increase.click();
  await expect(quantity(page, '27-inch Monitor')).toHaveValue('5');
  await expect(increase).toBeDisabled();
  await expectNoSeriousA11yViolations(page);

  // The stock drops while the shopper looks elsewhere; reopening the cart re-checks it.
  inventory.setStock('SKU-004', 3);
  inventory.setStock('SKU-001', 0);
  inventory.setStock('SKU-003', 'gone');
  await page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: 'Shop' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Shop' })).toBeVisible();
  await cartLink(page, /^Cart, \d+ items?$/).click();

  const lowered = 'Only 3 of 27-inch Monitor left, so we lowered your quantity from 5.';
  await expect(
    page.getByRole('list', { name: 'Changes to your cart' }).getByText(lowered),
  ).toBeVisible();
  // The page's one polite live region (the visible notice is an info alert, also a status).
  const pageLiveRegion = page.locator('main p.sr-only[role="status"]');
  await expect(pageLiveRegion).toHaveText(lowered);
  await expect(quantity(page, '27-inch Monitor')).toHaveValue('3');
  await expect(monitor.getByText('Only 3 left')).toBeVisible();
  for (const name of ['Wireless Mouse', 'USB-C Hub']) {
    const unavailable = line(page, name);
    await expect(unavailable.getByText('No longer available')).toBeVisible();
    await expect(quantity(page, name)).toHaveCount(0);
    await expect(unavailable.getByRole('button', { name: `Remove ${name}` })).toBeVisible();
  }
  await expectNoSeriousA11yViolations(page);

  // Remove everything.
  for (const name of ['Wireless Mouse', '27-inch Monitor', 'USB-C Hub']) {
    await page.getByRole('button', { name: `Remove ${name}` }).click();
  }
  await expect(page.getByRole('heading', { name: 'Your cart is empty' })).toBeFocused();
  await expect(page.getByRole('link', { name: 'Go to the shop' })).toBeVisible();
  await expect(cartLink(page, 'Cart')).toBeVisible();
  await expectNoSeriousA11yViolations(page);

  expect(orders.placeRequests).toHaveLength(0);
});

test('should_keep_a_visitor_cart_through_sign_in', async ({ page }) => {
  await mockIdentity(page);
  await mockInventory(page);
  const orders = await mockOrders(page);
  await page.goto('/');
  await addFromShop(page, 'Mechanical Keyboard');
  await addFromShop(page, 'Mechanical Keyboard');
  await cartLink(page, 'Cart, 2 items').click();

  await expect(page).toHaveURL('/sign-in?returnTo=%2Fcart');
  await signInWithForm(page);

  await expect(page).toHaveURL('/cart');
  await expect(quantity(page, 'Mechanical Keyboard')).toHaveValue('2');
  expect(orders.placeRequests).toHaveLength(0);
});

test('should_not_scroll_sideways_on_the_cart_at_360_px', async ({ page }) => {
  await mockIdentity(page);
  await mockInventory(page);
  await page.setViewportSize({ width: 360, height: 740 });
  await signIn(page);
  await addFromShop(page, '27-inch Monitor');
  await cartLink(page, 'Cart, 1 item').click();
  await expect(line(page, '27-inch Monitor')).toBeVisible();
  await expect(line(page, '27-inch Monitor').getByText('Only 5 left')).toBeVisible();
  await expectNoSidewaysScroll(page);
});
