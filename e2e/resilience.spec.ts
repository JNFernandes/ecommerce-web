import { expect, test, type Page } from './support/test';
import { mockAdminOrders, mockUsage, signInAt } from './support/admin';
import { mockAssistant } from './support/assistant';
import { ADMIN, CUSTOMER, mockIdentity, signInWithForm } from './support/identity';
import { mockInventory, SEEDED_PRODUCTS } from './support/inventory';
import { mockNotificationsFeed } from './support/notifications';
import { mockOrderReads, mockOrders, ORDER_IDS, PLACED_ORDER_ID } from './support/orders';

/**
 * US-08 US4 (research R8): one service down at a time. The failing service answers `503` while
 * the others answer normally; its screens show their error state and every other screen keeps
 * working. Then the browser goes offline. Every service is mocked; every id is fake.
 */

type Service = 'inventory' | 'orders' | 'notifications' | 'assistant';

const DOWN: Record<Service, readonly string[]> = {
  inventory: ['**/api/inventory/**'],
  orders: ['**/api/graphql', '**/api/orders'],
  notifications: ['**/api/notifications**'],
  assistant: ['**/api/ai/**'],
};

const product = SEEDED_PRODUCTS[0];

/** Every service mocked as healthy, then `service` (if any) answering `503`. */
async function platform(page: Page, profile: typeof CUSTOMER | typeof ADMIN, service?: Service) {
  await mockIdentity(page, { profile });
  await mockInventory(page);
  await mockOrderReads(page, { autoConfirm: false });
  await mockOrders(page);
  await mockAdminOrders(page);
  await mockUsage(page);
  await mockAssistant(page);
  await mockNotificationsFeed(page);
  // Registered last, so these win over the healthy mocks above.
  for (const pattern of service ? DOWN[service] : []) {
    await page.route(pattern, (route) =>
      route.fulfill({
        status: 503,
        headers: { 'x-request-id': 'req-fake-e2e-down-1' },
        json: { code: 'UNAVAILABLE', message: 'fake unavailable' },
      }),
    );
  }
}

const h1 = (page: Page, name: string) => page.getByRole('heading', { level: 1, name });
const h2 = (page: Page, name: string) => page.getByRole('heading', { level: 2, name });

/** Signs in through the form (the session is in memory, so each visit signs in again). */
async function open(page: Page, path: string, profile: typeof CUSTOMER | typeof ADMIN = CUSTOMER) {
  await signInAt(page, path, profile);
}

async function askTheAssistant(page: Page) {
  await page.getByRole('textbox', { name: 'Message the assistant' }).fill('Fake question?');
  await page.getByRole('button', { name: 'Send' }).click();
}

test.describe('inventory down', () => {
  test('should_show_errors_on_the_shop_and_product_pages', async ({ page }) => {
    await platform(page, CUSTOMER, 'inventory');
    await page.goto('/');
    await expect(h2(page, "Products couldn't be loaded")).toBeVisible();
    await expect(page.getByText('req-fake-e2e-down-1')).toBeVisible();
    await page.goto(`/products/${product.id}`);
    await expect(h2(page, "This product couldn't be loaded")).toBeVisible();
  });

  test('should_keep_orders_notifications_and_the_assistant_working', async ({ page }) => {
    await platform(page, CUSTOMER, 'inventory');
    await open(page, '/orders');
    await expect(h1(page, 'Your orders')).toBeVisible();
    await expect(page.getByRole('tabpanel').getByRole('link').first()).toBeVisible();
    await open(page, '/notifications');
    await expect(h1(page, 'Notifications')).toBeVisible();
    await expect(page.getByRole('heading', { name: /couldn't load/ })).toHaveCount(0);
    await open(page, '/assistant');
    await askTheAssistant(page);
    await expect(page.getByRole('alert')).toHaveCount(0);
  });

  test('should_keep_the_admin_area_working', async ({ page }) => {
    await platform(page, ADMIN, 'inventory');
    await open(page, '/admin/orders', ADMIN);
    await expect(
      page.getByRole('region', { name: 'All orders table' }).locator('tbody tr').first(),
    ).toBeVisible();
  });
});

test.describe('orders down', () => {
  test('should_show_errors_on_orders_order_detail_and_the_placed_screen', async ({ page }) => {
    await platform(page, CUSTOMER, 'orders');
    await open(page, '/orders');
    await expect(h2(page, "We couldn't load your orders")).toBeVisible();
    await open(page, `/orders/${ORDER_IDS.confirmed}`);
    await expect(h2(page, "We couldn't load this order")).toBeVisible();
    await open(page, `/orders/placed/${PLACED_ORDER_ID}`);
    await expect(h2(page, "We couldn't load this order")).toBeVisible();
  });

  test('should_show_the_checkout_error_and_keep_the_shop_and_cart', async ({ page }) => {
    await platform(page, CUSTOMER, 'orders');
    await page.goto('/sign-in');
    await signInWithForm(page);
    await expect(page.getByText('5 products')).toBeVisible();
    await page.getByRole('button', { name: `Add ${product.name} to cart` }).click();
    await page.getByRole('link', { name: /^Cart, \d+ items?$/ }).click();
    await expect(h1(page, 'Your cart')).toBeVisible();
    await page.getByRole('button', { name: 'Place order' }).click();
    await expect(page.getByRole('alert')).toContainText('Ordering is temporarily unavailable.');
  });

  test('should_keep_notifications_and_the_assistant_working', async ({ page }) => {
    await platform(page, CUSTOMER, 'orders');
    await open(page, '/notifications');
    await expect(page.getByRole('heading', { name: /couldn't load/ })).toHaveCount(0);
    await open(page, '/assistant');
    await askTheAssistant(page);
    await expect(page.getByRole('alert')).toHaveCount(0);
  });

  test('should_show_the_error_on_admin_orders', async ({ page }) => {
    await platform(page, ADMIN, 'orders');
    await open(page, '/admin/orders', ADMIN);
    await expect(h2(page, "We couldn't load this page")).toBeVisible();
  });
});

test.describe('notifications down', () => {
  test('should_show_errors_on_the_notifications_pages_and_no_badge_count', async ({ page }) => {
    await platform(page, CUSTOMER, 'notifications');
    await open(page, '/notifications');
    await expect(h2(page, "We couldn't load your notifications")).toBeVisible();
    await expect(page.getByRole('link', { name: 'Notifications', exact: true })).toBeVisible();
  });

  test('should_keep_the_shop_orders_and_assistant_working', async ({ page }) => {
    await platform(page, CUSTOMER, 'notifications');
    await open(page, '/');
    await expect(page.getByText('5 products')).toBeVisible();
    await open(page, '/orders');
    await expect(page.getByRole('tabpanel').getByRole('link').first()).toBeVisible();
    await open(page, '/assistant');
    await askTheAssistant(page);
    await expect(page.getByRole('alert')).toHaveCount(0);
  });
});

test.describe('assistant down', () => {
  test('should_show_the_assistant_error_and_keep_the_rest', async ({ page }) => {
    await platform(page, CUSTOMER, 'assistant');
    await open(page, '/assistant');
    await askTheAssistant(page);
    await expect(page.getByRole('alert')).toContainText(
      'The assistant is not available right now.',
    );
    await open(page, '/orders');
    await expect(page.getByRole('tabpanel').getByRole('link').first()).toBeVisible();
    await open(page, '/');
    await expect(page.getByText('5 products')).toBeVisible();
  });

  test('should_show_the_error_on_admin_ai_usage_and_keep_admin_orders', async ({ page }) => {
    await platform(page, ADMIN, 'assistant');
    await open(page, '/admin/ai-usage', ADMIN);
    await expect(h2(page, "We couldn't load this page")).toBeVisible();
    await open(page, '/admin/orders', ADMIN);
    await expect(
      page.getByRole('region', { name: 'All orders table' }).locator('tbody tr').first(),
    ).toBeVisible();
  });
});

test.describe('offline', () => {
  const OFFLINE = 'You are offline. Changes will not be sent.';

  /**
   * `page.route` mocks answer before Playwright's offline emulation, so a mocked `/api` call would
   * still succeed offline. This route (registered last, so tried first) fails every `/api` call
   * while `offline` is set, the way the real network would.
   */
  async function goOfflineWith(page: Page, setOffline: (offline: boolean) => Promise<void>) {
    let offline = false;
    await page.route('**/api/**', (route) =>
      offline ? route.abort('internetdisconnected') : route.fallback(),
    );
    return async (next: boolean) => {
      offline = next;
      await setOffline(next);
    };
  }

  test('should_show_the_banner_while_offline_and_hide_it_after', async ({ page, context }) => {
    await platform(page, CUSTOMER);
    await page.goto('/');
    await expect(page.getByText('5 products')).toBeVisible();
    await expect(page.getByText(OFFLINE)).toHaveCount(0);
    await context.setOffline(true);
    await expect(page.getByRole('status').filter({ hasText: OFFLINE })).toBeVisible();
    await context.setOffline(false);
    await expect(page.getByText(OFFLINE)).toHaveCount(0);
  });

  test('should_show_an_error_not_a_blank_page_when_a_page_cannot_load_offline', async ({
    page,
    context,
  }) => {
    await platform(page, CUSTOMER);
    await page.goto('/sign-in');
    await signInWithForm(page);
    await expect(page.getByText('5 products')).toBeVisible();
    await context.setOffline(true);
    // The Orders page's code has not been loaded yet, so it cannot be fetched now.
    await page
      .getByRole('navigation', { name: 'Main' })
      .getByRole('link', { name: 'Orders' })
      .click();
    await expect(h2(page, "This page couldn't be shown")).toBeVisible();
    await expect(page.getByRole('status').filter({ hasText: OFFLINE })).toBeVisible();
  });

  test('should_fail_an_order_placed_offline_and_never_send_it_later', async ({ page, context }) => {
    await mockIdentity(page);
    await mockInventory(page);
    const orders = await mockOrders(page, { place: 'created' });
    await page.goto('/sign-in');
    await signInWithForm(page);
    await expect(page.getByText('5 products')).toBeVisible();
    await page.getByRole('button', { name: `Add ${product.name} to cart` }).click();
    await page.getByRole('link', { name: /^Cart, \d+ items?$/ }).click();
    await expect(h1(page, 'Your cart')).toBeVisible();

    const network = await goOfflineWith(page, (next) => context.setOffline(next));
    await network(true);
    await page.getByRole('button', { name: 'Place order' }).click();
    // Checkout re-reads stock first; offline that read fails and the cart shows its normal error
    // at once (no paused request, research R6).
    await expect(page.getByRole('alert')).toContainText("We couldn't check availability.");
    await network(false);
    await expect(page.getByText(OFFLINE)).toHaveCount(0);
    // Back online, nothing queued is sent: placing again needs a new press.
    await expect(page.getByRole('button', { name: 'Place order' })).toBeVisible();
    expect(orders.placeRequests).toEqual([]);
  });
});
