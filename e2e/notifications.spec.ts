import { expect, test, type Page } from '@playwright/test';
import { expectNoSeriousA11yViolations, expectNoSidewaysScroll } from './support/a11y';
import { mockIdentity, signInWithForm } from './support/identity';
import { mockInventory } from './support/inventory';
import { EXPLANATION_TEXT, mockNotificationsFeed } from './support/notifications';
import { mockOrderReads, ORDER_IDS } from './support/orders';

/**
 * US-05 Notifications (specs/005-notifications/quickstart.md, "End-to-end"): the header badge,
 * the feed with arrivals, the detail with the assistant's explanation, focus on Back, the hidden
 * tab and a 360 px screen. The network is mocked with `page.route`; `page.clock` drives the 30 s
 * refresh, so nothing sleeps.
 */

const NOON = new Date('2026-12-02T12:00:00.000Z');

const bell = (page: Page) => page.getByRole('banner').getByRole('link', { name: /^Notifications/ });
const entries = (page: Page) => page.getByRole('main').getByRole('list').getByRole('listitem');

async function mockPlatform(page: Page) {
  await page.clock.install({ time: NOON });
  await mockIdentity(page);
  await mockInventory(page);
  await mockOrderReads(page);
  return mockNotificationsFeed(page);
}

async function signIn(page: Page) {
  await page.goto('/sign-in');
  await signInWithForm(page);
  await expect(page).toHaveURL('/');
}

/** Emulates the tab being hidden or shown again, as the browser announces it. */
async function setVisibility(page: Page, state: 'hidden' | 'visible') {
  await page.evaluate((value) => {
    Object.defineProperty(document, 'visibilityState', { value, configurable: true });
    document.dispatchEvent(new Event('visibilitychange', { bubbles: true }));
  }, state);
}

test('should_count_new_notifications_and_clear_them_in_the_feed', async ({ page }) => {
  const feed = await mockPlatform(page);
  await signIn(page);

  // 1. Twelve new notifications: "9+" with the count in the bell's name.
  await expect(bell(page)).toHaveAccessibleName('Notifications, more than 9 unread');
  await expect(bell(page)).toContainText('9+');

  // 2. The feed marks them New and the badge clears.
  await bell(page).click();
  await expect(page).toHaveURL('/notifications');
  await expect(entries(page)).toHaveCount(12);
  await expect(entries(page).getByText('New', { exact: true })).toHaveCount(12);
  await expect(bell(page)).toHaveAccessibleName('Notifications');
  await expectNoSeriousA11yViolations(page);

  // 3. An arrival while the feed is open: at the top, New, announced, badge still clear.
  feed.push('PAYMENT_REFUNDED', 'Fake: a refund arrived.');
  await page.clock.runFor(30_000);
  await expect(entries(page)).toHaveCount(13);
  await expect(entries(page).first()).toContainText('Fake: a refund arrived.');
  await expect(entries(page).first().getByText('New', { exact: true })).toBeVisible();
  await expect(
    page.getByRole('main').getByRole('status').filter({ hasText: '1 new notification' }),
  ).toHaveCount(1);
  await expect(bell(page)).toHaveAccessibleName('Notifications');

  // 4. Elsewhere, the next arrival shows on the badge.
  await page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: 'Shop' }).click();
  feed.push();
  await page.clock.runFor(30_000);
  await expect(bell(page)).toHaveAccessibleName('Notifications, 1 unread');
  await expect(bell(page)).toContainText('1');
});

test('should_reach_the_order_from_the_badge_in_three_actions_and_come_back', async ({ page }) => {
  await mockPlatform(page);
  await signIn(page);

  // 5. Badge → feed (1), the explanation (2), View order (3).
  await bell(page).click();
  const explanation = page.getByRole('link', { name: /^Cancellation explained/ }).first();
  await explanation.click();
  await expect(
    page.getByRole('heading', { level: 1, name: 'Cancellation explained' }),
  ).toBeVisible();
  const block = page
    .getByText('Written by the assistant from the order events')
    .locator('xpath=..');
  await expect(block).toContainText(EXPLANATION_TEXT);
  await expect(page.getByText('Fake suggested action')).toHaveCount(0);
  await expectNoSeriousA11yViolations(page);
  await block.getByRole('link', { name: 'View order' }).click();
  await expect(page).toHaveURL(`/orders/${ORDER_IDS.explained}`);

  // 6. Back twice: the feed, with focus on the entry that was opened.
  await page.goBack();
  await expect(
    page.getByRole('heading', { level: 1, name: 'Cancellation explained' }),
  ).toBeVisible();
  await page.goBack();
  await expect(page).toHaveURL('/notifications');
  await expect(page.getByRole('link', { name: /^Cancellation explained/ }).first()).toBeFocused();
});

test('should_not_read_while_the_tab_is_hidden_and_read_at_once_when_shown', async ({ page }) => {
  const feed = await mockPlatform(page);
  await signIn(page);
  await expect(bell(page)).toHaveAccessibleName('Notifications, more than 9 unread');

  // 7. Hidden for 90 s: nothing is sent; shown again: one read at once.
  await setVisibility(page, 'hidden');
  const before = feed.listRequests.length;
  await page.clock.runFor(90_000);
  expect(feed.listRequests).toHaveLength(before);
  await setVisibility(page, 'visible');
  await expect.poll(() => feed.listRequests.length).toBe(before + 1);
});

test('should_fit_a_360_px_screen_with_44_px_targets', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 800 });
  await mockPlatform(page);
  await signIn(page);

  // 8. Feed and detail without sideways scroll; every target at least 44 × 44 px.
  await bell(page).click();
  await expect(entries(page)).toHaveCount(12);
  await expectNoSidewaysScroll(page);
  const targets = page.getByRole('main').locator('a, button, [role="tab"]');
  for (const box of await targets.evaluateAll((elements) =>
    elements.map((element) => {
      const rect = element.getBoundingClientRect();
      return { width: rect.width, height: rect.height, text: element.textContent };
    }),
  )) {
    expect(box.height, box.text).toBeGreaterThanOrEqual(44);
    expect(box.width, box.text).toBeGreaterThanOrEqual(44);
  }

  await page
    .getByRole('link', { name: /^Cancellation explained/ })
    .first()
    .click();
  await expect(
    page.getByRole('heading', { level: 1, name: 'Cancellation explained' }),
  ).toBeVisible();
  await expect(page.getByText(EXPLANATION_TEXT)).toBeVisible();
  await expectNoSidewaysScroll(page);
});
