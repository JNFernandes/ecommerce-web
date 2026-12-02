import { expect, test } from '@playwright/test';
import { expectNoSeriousA11yViolations } from './support/a11y';
import { mockIdentity, signInWithForm } from './support/identity';
import { mockInventory } from './support/inventory';
import { mockOrders, PENDING_ORDER, PLACED_ORDER_ID } from './support/orders';

/**
 * US-03 milestone A, the "Order placed" screen: it only reads the order from the read model and
 * polls while it is pending. Opening it never places an order.
 */

test('should_show_the_placed_order_and_follow_its_status_without_placing_one', async ({ page }) => {
  await mockIdentity(page);
  await mockInventory(page);
  const orders = await mockOrders(page);

  await page.goto(`/orders/placed/${PLACED_ORDER_ID}`);
  await expect(page).toHaveURL(
    `/sign-in?returnTo=${encodeURIComponent(`/orders/placed/${PLACED_ORDER_ID}`)}`,
  );
  await signInWithForm(page);

  await expect(page).toHaveURL(`/orders/placed/${PLACED_ORDER_ID}`);
  await expect(page.getByRole('heading', { level: 1, name: 'Order placed' })).toBeVisible();
  await expect(page.getByText(PLACED_ORDER_ID)).toBeVisible();
  await expect(page.getByText('Pending', { exact: true })).toBeVisible();
  await expectNoSeriousA11yViolations(page);

  // The next poll (3 s while pending) picks up the confirmation.
  orders.setOrder({ ...PENDING_ORDER, status: 'CONFIRMED' });
  await expect(page.getByText('Confirmed', { exact: true })).toBeVisible({ timeout: 10_000 });
  await expect(page.getByRole('heading', { level: 1, name: 'Order placed' })).toBeVisible();

  expect(orders.orderQueries.length).toBeGreaterThan(0);
  expect(orders.placeRequests).toHaveLength(0);
});
