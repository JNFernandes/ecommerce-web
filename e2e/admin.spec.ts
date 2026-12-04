import { expect, test, type Locator, type Page } from './support/test';
import {
  ADMIN_ORDERS,
  adminChunkFiles,
  recordRequests,
  signInAsAdmin,
  signInAt,
} from './support/admin';
import { expectNoSeriousA11yViolations, expectNoSidewaysScroll } from './support/a11y';
import { ADMIN, CUSTOMER, mockIdentity, signInWithForm } from './support/identity';
import { mockInventory } from './support/inventory';

/**
 * US-07 Admin area (specs/007-admin-area research R16): the "admin sign-in" critical flow over
 * mocked services. An administrator reaches every order and the assistant's usage; a customer
 * reaches neither, and never even loads the admin code.
 */

// Signing in lands on the Shop, which reads the catalog.
test.beforeEach(async ({ page }) => {
  await mockInventory(page);
});

const adminNav = (page: Page) => page.getByRole('navigation', { name: 'Admin' });
const orderRows = (page: Page) =>
  page.getByRole('region', { name: 'All orders table' }).locator('tbody tr');

/** Presses Tab until `target` has focus (at most `max` times). */
async function tabTo(page: Page, target: Locator, max = 40) {
  for (let press = 0; press < max; press += 1) {
    if (await target.evaluate((element) => element === document.activeElement)) return;
    await page.keyboard.press('Tab');
  }
  await expect(target).toBeFocused();
}

test('should_let_an_administrator_browse_every_order_read_only', async ({ page }) => {
  await signInAsAdmin(page);
  await page.getByRole('link', { name: 'Admin', exact: true }).click();
  await expect(page).toHaveURL('/admin');
  await expect(page.getByRole('heading', { level: 1, name: 'Admin' })).toBeVisible();
  const ordersCard = page.getByRole('region', { name: 'Orders' });
  await expect(ordersCard).toContainText('On the newest 20 orders · 25 orders in total');
  await expect(page.getByRole('region', { name: 'Assistant' })).toContainText('Calls');
  await expectNoSeriousA11yViolations(page);

  await adminNav(page).getByRole('link', { name: 'Orders' }).click();
  await expect(page).toHaveURL('/admin/orders');
  await expect(page.getByRole('heading', { level: 1, name: 'All orders' })).toBeVisible();
  await expect(orderRows(page)).toHaveCount(20);
  await expect(page.getByText('Showing 20 of 25 orders')).toBeVisible();
  const customers = await orderRows(page).locator('td:nth-child(3)').allInnerTexts();
  expect(new Set(customers).size).toBeGreaterThan(1);
  await expectNoSeriousA11yViolations(page);

  await page.getByRole('tab', { name: 'Cancelled' }).click();
  await expect(page).toHaveURL('/admin/orders?status=CANCELLED');
  const cancelled = ADMIN_ORDERS.filter((order) => order.status === 'CANCELLED');
  await expect(orderRows(page)).toHaveCount(cancelled.length);

  await page.reload();
  await signInWithForm(page, ADMIN.email);
  await expect(page).toHaveURL('/admin/orders?status=CANCELLED');
  await expect(page.getByRole('tab', { name: 'Cancelled' })).toHaveAttribute(
    'aria-selected',
    'true',
  );
  await expect(orderRows(page)).toHaveCount(cancelled.length);

  const first = cancelled[0];
  if (!first) throw new Error('The fixture has no cancelled order');
  await orderRows(page).first().getByRole('link').click();
  await expect(page).toHaveURL(`/admin/orders/${first.orderId}`);
  await expect(
    page.getByRole('heading', { level: 1, name: `Order ${first.orderId.slice(0, 8)}` }),
  ).toBeVisible();
  await expect(page.getByText(first.cancellationReason ?? '')).toBeVisible();
  await expect(page.getByRole('button', { name: /confirm|cancel/i })).toHaveCount(0);
  await expectNoSeriousA11yViolations(page);
});

test('should_show_the_assistant_usage_and_refuse_a_long_range', async ({ page }) => {
  await page.clock.setFixedTime(new Date('2026-12-04T10:00:00Z'));
  const { usage } = await signInAsAdmin(page, '/admin/ai-usage');

  await expect(page.getByRole('heading', { level: 1, name: 'AI usage' })).toBeVisible();
  await expect(page.getByRole('table', { name: 'Usage by day' })).toBeVisible();
  expect(usage.queries[0]).toEqual({ from: '2026-11-28', to: '2026-12-04', groupBy: 'day' });
  await expect(page.getByLabel('Start date')).toHaveValue('2026-11-28');
  await expect(page.getByRole('columnheader', { name: 'Guardrail blocks' })).toBeVisible();
  await expectNoSeriousA11yViolations(page);

  await page.getByRole('tab', { name: 'Model' }).click();
  await expect(page).toHaveURL('/admin/ai-usage?groupBy=model');
  const table = page.getByRole('table', { name: 'Usage by model' });
  await expect(table).toBeVisible();
  await expect(table.getByText('No model answered')).toBeVisible();
  await expect(page.getByRole('columnheader', { name: 'Guardrail blocks' })).toHaveCount(0);
  await expectNoSeriousA11yViolations(page);

  const requestsBefore = usage.queries.length;
  await page.getByLabel('Start date').fill('2026-08-06');
  await page.getByRole('button', { name: 'Apply' }).click();
  await expect(page.getByText('Choose a range of 90 days or less.')).toBeVisible();
  await expect(page.getByLabel('Start date')).toBeFocused();
  await expect(page).toHaveURL('/admin/ai-usage?groupBy=model');
  expect(usage.queries).toHaveLength(requestsBefore);
  await expectNoSeriousA11yViolations(page);
});

for (const path of ['/admin', '/admin/orders', '/admin/ai-usage']) {
  test(`should_tell_a_customer_at_${path}_they_have_no_access_without_loading_admin`, async ({
    page,
  }) => {
    const urls = recordRequests(page);
    await mockIdentity(page);
    await signInAt(page, path, CUSTOMER);
    await expect(
      page.getByRole('heading', { level: 1, name: 'You do not have access' }),
    ).toBeVisible();
    await expectNoSeriousA11yViolations(page);

    expect(urls.filter((url) => url.includes('/api/graphql'))).toEqual([]);
    expect(urls.filter((url) => url.includes('/api/ai/usage'))).toEqual([]);
    const chunks = adminChunkFiles();
    expect(urls.filter((url) => chunks.some((file) => url.endsWith(file)))).toEqual([]);
  });
}

test('should_work_by_keyboard_alone_and_fit_360_px', async ({ page }) => {
  await signInAsAdmin(page, '/admin');
  await expect(page.getByRole('heading', { level: 1, name: 'Admin' })).toBeVisible();

  const ordersLink = adminNav(page).getByRole('link', { name: 'Orders' });
  await tabTo(page, ordersLink);
  await page.keyboard.press('Enter');
  await expect(page).toHaveURL('/admin/orders');
  await expect(orderRows(page)).toHaveCount(20);

  await tabTo(page, page.getByRole('tab', { name: 'All' }));
  await tabTo(page, page.getByRole('region', { name: 'All orders table' }));
  const loadMore = page.getByRole('button', { name: 'Load more' });
  await tabTo(page, loadMore, 60);
  await page.keyboard.press('Enter');
  await expect(orderRows(page)).toHaveCount(25);
  await expect(orderRows(page).nth(20).getByRole('link')).toBeFocused();

  await page.setViewportSize({ width: 360, height: 800 });
  await expectNoSidewaysScroll(page);
  await adminNav(page).getByRole('link', { name: 'AI usage' }).click();
  await expect(page.getByRole('table', { name: 'Usage by day' })).toBeVisible();
  await expectNoSidewaysScroll(page);
  await adminNav(page).getByRole('link', { name: 'Overview' }).click();
  await expect(page.getByRole('region', { name: 'Guardrails' })).toBeVisible();
  await expectNoSidewaysScroll(page);
});
