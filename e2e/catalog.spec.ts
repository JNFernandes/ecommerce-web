import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Locator, type Page } from '@playwright/test';
import { mockInventory } from './support/inventory';

/**
 * US-02 "browse and add to cart" against the production build, with Inventory mocked by
 * `page.route` (the five seeded products).
 */

async function expectNoSeriousA11yViolations(page: Page) {
  const results = await new AxeBuilder({ page }).analyze();
  const blocking = results.violations.filter(
    (v) => v.impact === 'serious' || v.impact === 'critical',
  );
  expect(blocking.map((v) => `${v.id} ${v.nodes.map((n) => n.html).join(' | ')}`)).toEqual([]);
}

async function expectNoSidewaysScroll(page: Page) {
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= document.documentElement.clientWidth,
    ),
  ).toBe(true);
}

/** Presses `key` until `target` has focus (at most `max` presses). */
async function pressUntilFocused(page: Page, target: Locator, key = 'Tab', max = 60) {
  for (let press = 0; press < max; press++) {
    if (await target.evaluate((element) => element === document.activeElement)) return;
    await page.keyboard.press(key);
  }
  await expect(target).toBeFocused();
}

const searchBox = (page: Page) => page.getByRole('searchbox', { name: 'Search products' });
const inStockOnly = (page: Page) => page.getByRole('checkbox', { name: 'In stock only' });

test('should_search_filter_and_keep_the_view_on_reload', async ({ page }) => {
  await mockInventory(page);
  await page.goto('/');
  await expect(page.getByText('5 products')).toBeVisible();
  await expectNoSeriousA11yViolations(page);

  await searchBox(page).fill('mouse');
  await expect(page.getByText('1 product', { exact: true })).toBeVisible();
  await expect(page).toHaveURL('/?q=mouse');

  await searchBox(page).fill('');
  await expect(page.getByText('5 products')).toBeVisible();
  await inStockOnly(page).check();
  await expect(page.getByText('4 products')).toBeVisible();
  await expect(page.getByRole('heading', { level: 2, name: 'Webcam HD' })).toHaveCount(0);

  await searchBox(page).fill('usb');
  await expect(page).toHaveURL('/?q=usb&stock=in');
  await page.reload();
  await expect(page.getByText('1 product', { exact: true })).toBeVisible();
  await expect(searchBox(page)).toHaveValue('usb');
  await expect(inStockOnly(page)).toBeChecked();
});

test('should_add_to_the_cart_and_undo', async ({ page }) => {
  await mockInventory(page);
  await page.goto('/');
  await page.getByRole('button', { name: 'Add Wireless Mouse to cart' }).click();
  const toasts = page.getByRole('region', { name: 'Notifications' });
  await expect(toasts.getByText('Added to cart')).toBeVisible();
  await expect(page.getByRole('link', { name: 'Cart, 1 item' })).toBeVisible();
  await page.getByRole('button', { name: 'Undo: Added to cart' }).click();
  await expect(page.getByRole('link', { name: 'Cart', exact: true })).toBeVisible();
});

test('should_open_a_product_from_a_filtered_shop_and_return_to_it', async ({ page }) => {
  await mockInventory(page);
  await page.goto('/?q=monitor&stock=in');
  await page.getByRole('link', { name: '27-inch Monitor' }).click();
  await expect(page).toHaveURL('/products/SKU-004');
  await expect(page.getByRole('heading', { level: 1, name: '27-inch Monitor' })).toBeVisible();
  await expect(page.getByText('Only 5 left')).toBeVisible();
  await expectNoSeriousA11yViolations(page);

  await page.getByRole('link', { name: 'Back to shop' }).click();
  await expect(page).toHaveURL('/?q=monitor&stock=in');
  await expect(searchBox(page)).toHaveValue('monitor');
  await expect(inStockOnly(page)).toBeChecked();
});

test('should_show_product_not_found_for_an_unknown_id', async ({ page }) => {
  await mockInventory(page);
  await page.goto('/products/SKU-999');
  await expect(page.getByRole('heading', { level: 1, name: 'Product not found' })).toBeVisible();
  await expect(page.getByText('SKU-999')).toHaveCount(0);
  await expectNoSeriousA11yViolations(page);
});

test('should_reach_the_cart_from_search_with_the_keyboard_only', async ({ page }) => {
  await mockInventory(page);
  await page.goto('/');
  await expect(page.getByText('5 products')).toBeVisible();
  await pressUntilFocused(page, searchBox(page));
  await page.keyboard.type('mouse');
  await expect(page.getByText('1 product', { exact: true })).toBeVisible();
  const add = page.getByRole('button', { name: 'Add Wireless Mouse to cart' });
  await pressUntilFocused(page, add);
  await page.keyboard.press('Enter');
  const cart = page.getByRole('link', { name: 'Cart, 1 item' });
  await expect(cart).toBeVisible();
  await pressUntilFocused(page, cart, 'Shift+Tab');
  await page.keyboard.press('Enter');
  await expect(page).toHaveURL(/\/sign-in\?returnTo=%2Fcart$/);
});

test('should_not_scroll_sideways_at_360_px', async ({ page }) => {
  await mockInventory(page);
  await page.setViewportSize({ width: 360, height: 740 });
  await page.goto('/');
  await expect(page.getByText('5 products')).toBeVisible();
  await expectNoSidewaysScroll(page);
  await page.goto('/products/SKU-001');
  await expect(page.getByRole('heading', { level: 1, name: 'Wireless Mouse' })).toBeVisible();
  await expectNoSidewaysScroll(page);
});

test('should_send_catalog_requests_without_an_authorization_header', async ({ page }) => {
  const { authorization } = await mockInventory(page);
  await page.goto('/');
  await expect(page.getByText('5 products')).toBeVisible();
  await page.goto('/products/SKU-003');
  await expect(page.getByRole('heading', { level: 1, name: 'USB-C Hub' })).toBeVisible();
  expect(authorization.length).toBeGreaterThan(0);
  expect(authorization.every((header) => header === undefined)).toBe(true);
});
