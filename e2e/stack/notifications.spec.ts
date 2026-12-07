import { catalog, newCustomer, notifications, pickProducts, placeOrder } from '../support/platform';
import { poll } from '../support/poll';
import { bell, expect, signInAt, test } from '../support/stack';

/**
 * Notifications on the real platform: an order's events reach ecommerce-notifications through
 * Kafka, the header badge counts them and opening the feed clears it. The badge refreshes every
 * 30 s, so the wait is the platform timeout plus one refresh.
 */

const BADGE_REFRESH_MS = 30_000;

test('should_count_a_new_order_notification_and_clear_the_badge_in_the_feed', async ({ page }) => {
  const customer = await newCustomer('Notified');
  const [product] = pickProducts(await catalog(), 1);
  if (!product) throw new Error('No orderable product');

  // A brand-new customer has nothing to read: the badge shows no count.
  await signInAt(page, '/', customer.credentials);
  await expect(bell(page)).toHaveAccessibleName('Notifications');

  const orderId = await placeOrder(customer.token, [{ product, quantity: 1 }]);
  await poll(
    async () => (await notifications(customer.token, orderId)).total,
    'no notification was recorded for the order',
  ).toBeGreaterThan(0);

  // The next badge refresh counts it (at least ORDER_RECEIVED; ORDER_CONFIRMED may follow).
  await expect(bell(page)).toHaveAccessibleName(/^Notifications, (\d+|more than 9) unread$/, {
    timeout: BADGE_REFRESH_MS + 15_000,
  });

  await bell(page).click();
  await expect(page).toHaveURL('/notifications');
  await expect(page.getByRole('heading', { level: 1, name: 'Notifications' })).toBeVisible();
  await expect(
    page.getByRole('main').getByRole('listitem').filter({ hasText: orderId }).first(),
  ).toBeVisible();
  await expect(bell(page)).toHaveAccessibleName('Notifications');
});
