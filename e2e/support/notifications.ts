import type { Page } from '@playwright/test';
import { ORDER_IDS } from './orders';

/**
 * ecommerce-notifications mocked with `page.route`, shaped like `ecommerce-notifications/README.md`
 * (specs/004-my-orders/contracts/notifications-api.md). Items carry every documented field,
 * including the advisory ones the web never shows. Every value is obviously fake.
 */

/** The explanation of the fake "explained" order. */
export const EXPLANATION_TEXT =
  'Your order was cancelled because the card payment was declined. No money was taken.';

const OWN_CUSTOMER_ID = 'customer-fake-1';

const notification = (n: number, orderId: string, type: string, message: string) => ({
  id: `notification-fake-${String(n)}`,
  customerId: OWN_CUSTOMER_ID,
  orderId,
  type,
  channel: 'IN_APP',
  status: 'SENT',
  message,
  sourceEventId: `event-fake-${String(n)}`,
  createdAt: '2026-11-30T08:15:08.000Z',
  suggestedAction: type === 'ORDER_FAILURE_EXPLANATION' ? 'Fake suggested action' : null,
  source: type === 'ORDER_FAILURE_EXPLANATION' ? 'fake-model' : null,
  confidence: type === 'ORDER_FAILURE_EXPLANATION' ? 0.9 : null,
  promptVersion: type === 'ORDER_FAILURE_EXPLANATION' ? 'fake-prompt-v1' : null,
});

/** Newest first: the "explained" order has an explanation; the "reason" order has none. */
const NOTIFICATIONS = [
  notification(1, ORDER_IDS.explained, 'ORDER_FAILURE_EXPLANATION', EXPLANATION_TEXT),
  notification(2, ORDER_IDS.explained, 'ORDER_CANCELLED', 'Fake cancellation notice'),
  notification(3, ORDER_IDS.reason, 'ORDER_CANCELLED', 'Fake cancellation notice'),
];

/** Answers `GET /api/notifications`, filtered by the `customerId` and `orderId` query values. */
export async function mockNotifications(page: Page) {
  const requests: URL[] = [];
  await page.route('**/api/notifications**', async (route) => {
    const url = new URL(route.request().url());
    if (route.request().method() !== 'GET' || url.pathname !== '/api/notifications') {
      return route.fallback();
    }
    requests.push(url);
    const customerId = url.searchParams.get('customerId');
    const orderId = url.searchParams.get('orderId');
    const items = NOTIFICATIONS.filter(
      (item) =>
        (customerId === null || item.customerId === customerId) &&
        (orderId === null || item.orderId === orderId),
    );
    const limit = Number(url.searchParams.get('limit') ?? 20);
    return route.fulfill({ json: { items, total: items.length, limit, offset: 0 } });
  });
  return { requests };
}
