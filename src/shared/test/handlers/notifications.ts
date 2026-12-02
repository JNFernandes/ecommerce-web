import { delay, http, HttpResponse, type JsonBodyType } from 'msw';
import {
  orderIds,
  OWN_CUSTOMER_ID,
  FOREIGN_CUSTOMER_ID,
  type RecordedRequest,
  type RecordingHandler,
} from './orders';

/**
 * MSW handlers for `GET /api/notifications`, shaped like `ecommerce-notifications/README.md`
 * (specs/004-my-orders/contracts/notifications-api.md). Items carry every documented field,
 * including the advisory ones the web must strip. Every value is obviously fake.
 */

export const notificationsUrls = { list: '*/api/notifications' } as const;

/** The request id the failing scenarios send in `X-Request-Id`. */
export const NOTIFICATIONS_REQUEST_ID = 'req-fake-notifications-1';

/** The explanation text of the scenarios. */
export const EXPLANATION_TEXT =
  'Your order was cancelled because the card payment was declined. No money was taken.';

export interface NotificationFixture {
  readonly id: string;
  readonly customerId: string;
  readonly orderId: string | null;
  readonly type: string;
  readonly channel: string;
  readonly status: string;
  readonly message: string;
  readonly sourceEventId: string;
  readonly createdAt: string;
  readonly suggestedAction?: string;
  readonly source?: string;
  readonly confidence?: number;
  readonly promptVersion?: string;
}

let sequence = 0;

/** One notification about `orderId` of the own customer, with fresh fake ids. */
export function notificationFixture(
  overrides: Partial<NotificationFixture> = {},
): NotificationFixture {
  sequence += 1;
  return {
    id: `notification-fake-${String(sequence)}`,
    customerId: OWN_CUSTOMER_ID,
    orderId: orderIds.cancelled,
    type: 'ORDER_CANCELLED',
    channel: 'EMAIL',
    status: 'SENT',
    message: 'Fake notification message',
    sourceEventId: `event-fake-${String(sequence)}`,
    createdAt: '2026-11-30T08:15:06.000Z',
    ...overrides,
  };
}

/** An `ORDER_FAILURE_EXPLANATION` with its advisory fields. */
export function explanationFixture(
  overrides: Partial<NotificationFixture> = {},
): NotificationFixture {
  return notificationFixture({
    type: 'ORDER_FAILURE_EXPLANATION',
    channel: 'IN_APP',
    message: EXPLANATION_TEXT,
    createdAt: '2026-11-30T08:15:08.000Z',
    suggestedAction: 'Fake suggested action: try another card',
    source: 'fake-model',
    confidence: 0.9,
    promptVersion: 'fake-prompt-v1',
    ...overrides,
  });
}

/** When the scenarios' refund happened. */
export const REFUNDED_AT = '2026-11-30T08:15:07.000Z';

function page(items: readonly NotificationFixture[], url: URL): JsonBodyType {
  const limit = Number(url.searchParams.get('limit') ?? 20);
  return { items, total: items.length, limit, offset: 0 };
}

function list(respond: (url: URL, call: number) => Response | Promise<Response>): RecordingHandler {
  const requests: RecordedRequest[] = [];
  const handler = http.get(notificationsUrls.list, ({ request }) => {
    requests.push({
      url: request.url,
      method: request.method,
      headers: request.headers,
      body: undefined,
    });
    return respond(new URL(request.url), requests.length - 1);
  });
  return { handler, requests };
}

const items = (fixtures: () => readonly NotificationFixture[]) =>
  list((url) => HttpResponse.json(page(fixtures(), url)));

/** `GET /api/notifications`, one factory per scenario (the order defaults to the cancelled one). */
export const notificationsHandlers = {
  /** Serves `fixtures` as they are. */
  items: (fixtures: readonly NotificationFixture[]) => items(() => fixtures),
  withExplanation: (orderId: string = orderIds.cancelled) =>
    items(() => [
      explanationFixture({ orderId }),
      notificationFixture({ orderId, type: 'ORDER_CANCELLED' }),
    ]),
  /** Two explanations, newest first. */
  withTwoExplanations: (orderId: string = orderIds.cancelled) =>
    items(() => [
      explanationFixture({
        orderId,
        message: 'Newest fake explanation.',
        createdAt: '2026-11-30T08:16:00.000Z',
      }),
      explanationFixture({ orderId, message: 'Older fake explanation.' }),
    ]),
  withRefund: (orderId: string = orderIds.cancelled) =>
    items(() => [
      notificationFixture({ orderId, type: 'PAYMENT_REFUNDED', createdAt: REFUNDED_AT }),
      notificationFixture({ orderId, type: 'ORDER_CANCELLED' }),
    ]),
  /** Nothing that explains the order: only the cancellation notice. */
  reasonOnly: (orderId: string = orderIds.cancelled) =>
    items(() => [notificationFixture({ orderId, type: 'ORDER_CANCELLED' })]),
  /** Explanation and refund of another customer (an ADMIN token sees them). */
  foreignCustomer: (orderId: string = orderIds.cancelled) =>
    items(() => [
      explanationFixture({ orderId, customerId: FOREIGN_CUSTOMER_ID }),
      notificationFixture({ orderId, customerId: FOREIGN_CUSTOMER_ID, type: 'PAYMENT_REFUNDED' }),
    ]),
  markupMessage: (orderId: string = orderIds.cancelled) =>
    items(() => [explanationFixture({ orderId, message: '<b>card</b> declined' })]),
  /** Empty for the first `reads` reads, then an explanation. */
  explanationAfter: (reads: number, orderId: string = orderIds.cancelled) =>
    list((url, call) =>
      HttpResponse.json(page(call < reads ? [] : [explanationFixture({ orderId })], url)),
    ),
  failure: (status: number) =>
    list(() =>
      HttpResponse.json(
        { statusCode: status, message: 'Fake failure' },
        { status, headers: { 'X-Request-Id': NOTIFICATIONS_REQUEST_ID } },
      ),
    ),
  /** Never answers: the client's timeout ends the read. */
  timeout: () =>
    list(async () => {
      await delay('infinite');
      return HttpResponse.json({});
    }),
  invalidBody: () => list(() => HttpResponse.json({ items: [{ id: 'notification-fake-x' }] })),
} as const satisfies Record<string, (...args: never[]) => RecordingHandler>;
