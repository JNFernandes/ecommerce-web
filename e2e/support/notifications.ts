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

/** A notification of the stateful feed (every documented field). */
export interface FeedNotification {
  readonly id: string;
  readonly customerId: string;
  readonly orderId: string | null;
  readonly type: string;
  readonly channel: string;
  readonly status: string;
  readonly message: string;
  readonly sourceEventId: string;
  readonly createdAt: string;
  readonly suggestedAction: string | null;
  readonly source: string | null;
  readonly confidence: number | null;
  readonly promptVersion: string | null;
}

/** The fake UUID of feed notification `n`. */
export const feedNotificationId = (n: number): string =>
  `eeeeeeee-0000-4000-8000-${String(n).padStart(12, '0')}`;

const FEED_TYPES = [
  ['ORDER_RECEIVED', 'Fake: your order was received.'],
  ['ORDER_CONFIRMED', 'Fake: your order was confirmed.'],
  ['ORDER_CANCELLED', 'Fake: your order was cancelled.'],
  ['PAYMENT_REFUNDED', 'Fake: your payment was refunded.'],
  ['ORDER_FAILURE_EXPLANATION', EXPLANATION_TEXT],
  ['SOMETHING_NEW', 'Fake: something new happened.'],
] as const;

/** One own notification `n`, recorded `minutesAgo` minutes before 2 Dec 2026, 12:00 UTC. */
export function feedNotification(
  n: number,
  type: string,
  message: string,
  minutesAgo: number,
): FeedNotification {
  const explanation = type === 'ORDER_FAILURE_EXPLANATION';
  return {
    id: feedNotificationId(n),
    customerId: OWN_CUSTOMER_ID,
    orderId: type === 'SOMETHING_NEW' ? null : ORDER_IDS.explained,
    type,
    channel: explanation ? 'IN_APP' : 'EMAIL',
    status: 'SENT',
    message,
    sourceEventId: `event-fake-feed-${String(n)}`,
    createdAt: new Date(Date.parse('2026-12-02T12:00:00.000Z') - minutesAgo * 60_000).toISOString(),
    suggestedAction: explanation ? 'Fake suggested action: try another card' : null,
    source: explanation ? 'fake-model' : null,
    confidence: explanation ? 0.9 : null,
    promptVersion: explanation ? 'fake-prompt-v1' : null,
  };
}

/** Twelve own notifications, newest first: every documented type twice, plus an unknown type. */
export function twelveNotifications(): FeedNotification[] {
  return Array.from({ length: 12 }, (_, index) => {
    const [type, message] = FEED_TYPES[index % FEED_TYPES.length] ?? FEED_TYPES[0];
    return feedNotification(index + 1, type, message, index + 1);
  });
}

/**
 * A stateful Notifications API (US-05) with `page.route`: `GET /api/notifications` honours
 * `customerId`, `orderId`, `limit` and `offset` (newest first as held); `GET
 * /api/notifications/{id}` answers the item or `404`. `push` adds an arrival at the top;
 * `listRequests` counts list reads (the badge's head read among them).
 */
export async function mockNotificationsFeed(
  page: Page,
  initial: readonly FeedNotification[] = twelveNotifications(),
) {
  const items: FeedNotification[] = [...initial];
  const listRequests: URL[] = [];
  await page.route('**/api/notifications**', async (route) => {
    const url = new URL(route.request().url());
    if (route.request().method() !== 'GET') return route.fallback();
    if (url.pathname === '/api/notifications') {
      listRequests.push(url);
      const customerId = url.searchParams.get('customerId');
      const orderId = url.searchParams.get('orderId');
      const limit = Number(url.searchParams.get('limit') ?? 20);
      const offset = Number(url.searchParams.get('offset') ?? 0);
      const matching = items.filter(
        (item) =>
          (customerId === null || item.customerId === customerId) &&
          (orderId === null || item.orderId === orderId),
      );
      return route.fulfill({
        json: {
          items: matching.slice(offset, offset + limit),
          total: matching.length,
          limit,
          offset,
        },
      });
    }
    const id = decodeURIComponent(url.pathname.replace('/api/notifications/', ''));
    const found = items.find((item) => item.id === id);
    return found
      ? route.fulfill({ json: found })
      : route.fulfill({ status: 404, json: { detail: `notification ${id} not found` } });
  });
  let arrivals = 0;
  return {
    listRequests,
    /** Adds an arrival at the top, recorded one minute after the previous arrival (after 12:00 UTC). */
    push(type = 'ORDER_CONFIRMED', message = 'Fake: a new arrival.') {
      arrivals += 1;
      const item = feedNotification(100 + arrivals, type, message, -arrivals);
      items.unshift(item);
      return item;
    },
  };
}
