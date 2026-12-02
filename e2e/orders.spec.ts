import { expect, test, type Page } from '@playwright/test';
import { expectNoSeriousA11yViolations, expectNoSidewaysScroll } from './support/a11y';
import { mockIdentity, signInWithForm } from './support/identity';
import { mockInventory } from './support/inventory';
import { EXPLANATION_TEXT, mockNotifications } from './support/notifications';
import { mockOrderReads, ORDER_IDS } from './support/orders';

/**
 * US-04 My orders (specs/004-my-orders/quickstart.md, "End-to-end"): the list with URL tabs, a
 * pending order that updates by itself and then stops checking, the cancellation outcomes and the
 * shared not-found state. The network is mocked with `page.route`; nothing is ordered.
 */

const rowLinks = (page: Page) =>
  page.getByRole('tabpanel').getByRole('link', { name: /^Order [0-9A-F]{8},/ });

/** Opens `path`, which sends a signed-out visitor to sign-in, and signs in to come back. */
async function openSignedIn(page: Page, path: string) {
  await page.goto(path);
  await expect(page).toHaveURL(`/sign-in?returnTo=${encodeURIComponent(path)}`);
  await signInWithForm(page);
  await expect(page).toHaveURL(path);
}

async function mockPlatform(page: Page) {
  await mockIdentity(page);
  await mockInventory(page);
  await mockNotifications(page);
  return mockOrderReads(page);
}

test('should_list_own_orders_and_keep_the_tab_in_the_url', async ({ page }) => {
  await mockPlatform(page);
  await openSignedIn(page, '/orders');

  await expect(page.getByRole('heading', { level: 1, name: 'Your orders' })).toBeVisible();
  await expect(rowLinks(page)).toHaveCount(3);
  await expect(rowLinks(page).nth(0)).toHaveAccessibleName(/^Order AAAAAAAA, Pending, placed /);
  await expect(rowLinks(page).nth(1)).toHaveAccessibleName(
    /^Order BBBBBBBB, Confirmed, placed .+, 1 item, total 19\.99$/,
  );
  await expect(rowLinks(page).nth(2)).toHaveAccessibleName(/^Order CCCCCCCC, Cancelled, /);
  await expectNoSeriousA11yViolations(page);

  await page.getByRole('tab', { name: 'Cancelled' }).click();
  await expect(page).toHaveURL('/orders?tab=cancelled');
  await expect(rowLinks(page)).toHaveCount(1);

  await page.goBack();
  await expect(page).toHaveURL('/orders');
  await expect(page.getByRole('tab', { name: 'All' })).toHaveAttribute('aria-selected', 'true');
  await expect(rowLinks(page)).toHaveCount(3);

  await page.goForward();
  await expect(page).toHaveURL('/orders?tab=cancelled');
  await page.reload();
  await expect(page).toHaveURL(`/sign-in?returnTo=${encodeURIComponent('/orders?tab=cancelled')}`);
  await signInWithForm(page);
  await expect(page).toHaveURL('/orders?tab=cancelled');
  await expect(page.getByRole('tab', { name: 'Cancelled' })).toHaveAttribute(
    'aria-selected',
    'true',
  );
  await expect(rowLinks(page)).toHaveCount(1);
});

test('should_follow_a_pending_order_until_it_is_confirmed_and_then_stop_checking', async ({
  page,
}) => {
  await page.clock.install();
  const orders = await mockPlatform(page);
  await openSignedIn(page, '/orders');

  await rowLinks(page).nth(0).click();
  await expect(page).toHaveURL(`/orders/${ORDER_IDS.pending}`);
  const heading = page.getByRole('heading', { level: 1, name: 'Order AAAAAAAA' });
  const headingRow = page.locator('div').filter({ has: heading }).last();
  await expect(headingRow).toContainText('Pending');
  await expect(headingRow).toContainText('Updating');

  // The next check (3 s while pending) reads the order as confirmed.
  await expect(headingRow).toContainText('Confirmed', { timeout: 10_000 });
  await expect(headingRow).not.toContainText('Updating');
  const rail = page.getByRole('list', { name: 'Order timeline' });
  await expect(rail.getByRole('listitem').nth(1)).toContainText('Confirmed');
  await expect(
    page.getByRole('status').filter({ hasText: 'Order AAAAAAAA is now confirmed' }),
  ).toHaveCount(1);
  await expectNoSeriousA11yViolations(page);

  const sent = orders.requests.length;
  await page.clock.fastForward(20_000);
  await page.clock.fastForward(1_000);
  expect(orders.requests).toHaveLength(sent);
});

test('should_explain_cancellations_and_share_one_not_found_state', async ({ page }) => {
  await mockPlatform(page);

  await openSignedIn(page, `/orders/${ORDER_IDS.explained}`);
  const outcome = page.getByRole('heading', { level: 2, name: 'Outcome' }).locator('..');
  await expect(outcome).toContainText(EXPLANATION_TEXT);
  await expect(outcome).toContainText('Written by the assistant from the order events');
  await expect(outcome).not.toContainText('Fake suggested action');
  await expectNoSeriousA11yViolations(page);

  await openSignedIn(page, `/orders/${ORDER_IDS.reason}`);
  const reason = page.getByRole('heading', { level: 2, name: 'Outcome' }).locator('..');
  await expect(reason).toContainText('This order was cancelled');
  await expect(reason).toContainText('stock rejected: not enough stock');
  await expect(reason).not.toContainText('Written by the assistant');

  for (const id of ['not-a-uuid', ORDER_IDS.unknown]) {
    await openSignedIn(page, `/orders/${id}`);
    await expect(page.getByRole('heading', { level: 1, name: 'Order not found' })).toBeVisible();
    await expect(
      page.getByText("We can't find this order. If you just placed it, try again in a moment."),
    ).toBeVisible();
    await expect(page.getByRole('link', { name: 'Back to orders' })).toHaveAttribute(
      'href',
      '/orders',
    );
  }
});

test('should_fit_a_360_px_screen_without_sideways_scroll', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 800 });
  await mockPlatform(page);
  await openSignedIn(page, '/orders');
  await expect(rowLinks(page)).toHaveCount(3);
  await expectNoSidewaysScroll(page);

  await rowLinks(page).nth(2).click();
  await expect(page.getByRole('heading', { level: 2, name: 'Outcome' })).toBeVisible();
  await expect(page.getByText(EXPLANATION_TEXT)).toBeVisible();
  await expectNoSidewaysScroll(page);
});
