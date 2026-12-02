import { delay, http, HttpResponse, type JsonBodyType } from 'msw';
import {
  orderIds,
  OWN_CUSTOMER_ID,
  FOREIGN_CUSTOMER_ID,
  type RecordedRequest,
  type RecordingHandler,
} from './orders';

/**
 * MSW handlers for `GET /api/notifications` and `GET /api/notifications/{id}`, shaped like
 * `ecommerce-notifications/README.md` (specs/004-my-orders and specs/005-notifications
 * contracts/notifications-api.md). Items carry every documented field, including the advisory
 * ones the web must strip. Every value is obviously fake; ids are fake UUIDs.
 */

export const notificationsUrls = {
  list: '*/api/notifications',
  one: '*/api/notifications/:id',
} as const;

/** The fake UUID of notification `n` (`00000000-0000-4000-8000-0000000000NN`). */
export function notificationId(n: number): string {
  return `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
}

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
    id: notificationId(sequence),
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

function recording(
  url: string,
  respond: (request: Request, call: number) => Response | Promise<Response>,
): RecordingHandler {
  const requests: RecordedRequest[] = [];
  const handler = http.get(url, ({ request }) => {
    requests.push({
      url: request.url,
      method: request.method,
      headers: request.headers,
      body: undefined,
    });
    return respond(request, requests.length - 1);
  });
  return { handler, requests };
}

function list(respond: (url: URL, call: number) => Response | Promise<Response>): RecordingHandler {
  return recording(notificationsUrls.list, (request, call) => respond(new URL(request.url), call));
}

const failureResponse = (status: number) =>
  HttpResponse.json(
    { statusCode: status, message: 'Fake failure' },
    { status, headers: { 'X-Request-Id': NOTIFICATIONS_REQUEST_ID } },
  );

const neverAnswers = async () => {
  await delay('infinite');
  return HttpResponse.json({});
};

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
  failure: (status: number) => list(() => failureResponse(status)),
  /** Never answers: the client's timeout ends the read. */
  timeout: () => list(neverAnswers),
  invalidBody: () => list(() => HttpResponse.json({ items: [{ id: notificationId(999_999) }] })),
} as const satisfies Record<string, (...args: never[]) => RecordingHandler>;

/** How a stateful handler answers its next requests. */
export type FeedAnswer = 'ok' | 'invalidBody' | 'timeout' | number;

export interface FeedHandler extends RecordingHandler {
  /** Adds an arrival at the top (newest first). */
  readonly push: (item: NotificationFixture) => void;
  /** Answers every later request with `answer` (a status is a failure) until changed. */
  readonly answerWith: (answer: FeedAnswer) => void;
  /** The fixtures served now, newest first. */
  readonly fixtures: () => readonly NotificationFixture[];
}

/**
 * A stateful `GET /api/notifications` (US-05): honours `customerId` (unless `scoped` is false,
 * the answer an ADMIN token can get), `limit` (default 20) and `offset`; newest first as given;
 * `push` adds arrivals at the top and `answerWith` switches to failures and back.
 */
export function feedHandler(
  initial: readonly NotificationFixture[],
  options: { readonly scoped?: boolean } = {},
): FeedHandler {
  const items: NotificationFixture[] = [...initial];
  let answer: FeedAnswer = 'ok';
  const recorder = list((url) => {
    if (answer === 'timeout') return neverAnswers();
    if (answer === 'invalidBody') return HttpResponse.json({ items: [{ id: notificationId(0) }] });
    if (typeof answer === 'number') return failureResponse(answer);
    const customerId = url.searchParams.get('customerId');
    const limit = Number(url.searchParams.get('limit') ?? 20);
    const offset = Number(url.searchParams.get('offset') ?? 0);
    const matching =
      options.scoped === false || customerId === null
        ? items
        : items.filter((item) => item.customerId === customerId);
    return HttpResponse.json({
      items: matching.slice(offset, offset + limit),
      total: matching.length,
      limit,
      offset,
    });
  });
  return {
    ...recorder,
    push: (item) => {
      items.unshift(item);
    },
    answerWith: (next) => {
      answer = next;
    },
    fixtures: () => [...items],
  };
}

/**
 * `GET /api/notifications/{id}` (US-05): the fixture with that id as it is (another customer's
 * too, as an ADMIN token gets it), else `404 {"detail": …}`.
 */
export const notificationDetailHandlers = {
  one: (fixtures: readonly NotificationFixture[]) =>
    recording(notificationsUrls.one, (request) => {
      const id = decodeURIComponent(new URL(request.url).pathname.split('/').pop() ?? '');
      const found = fixtures.find((fixture) => fixture.id === id);
      return found
        ? HttpResponse.json(found)
        : HttpResponse.json({ detail: 'Notification not found' }, { status: 404 });
    }),
  failure: (status: number) => recording(notificationsUrls.one, () => failureResponse(status)),
  /** Never answers: the client's timeout ends the read. */
  timeout: () => recording(notificationsUrls.one, neverAnswers),
  invalidBody: () =>
    recording(notificationsUrls.one, () => HttpResponse.json({ id: notificationId(0) })),
} as const satisfies Record<string, (...args: never[]) => RecordingHandler>;

/** A message with characters that look like markup: it must appear literally. */
export const MARKUP_MESSAGE = '<b>card</b> declined <script>x</script>';
/** A 500-character message (the longest documented reasons and explanations). */
export const LONG_MESSAGE = `${'A very long fake cancellation reason. '.repeat(13)}End.`.slice(
  0,
  500,
);

/** The time of the `n`-th newest notification of a list (one minute apart, newest first). */
export function minutesBefore(n: number, from = '2026-12-02T12:00:00.000Z'): string {
  return new Date(Date.parse(from) - n * 60_000).toISOString();
}

/**
 * One own notification per documented type, one unknown type, a markup message, a 500-character
 * message, one without an order and one of another customer; newest first.
 */
export function everyType(): NotificationFixture[] {
  const specs: Partial<NotificationFixture>[] = [
    { type: 'ORDER_RECEIVED', message: 'Fake: your order was received.' },
    {
      type: 'ORDER_CONFIRMED',
      message: 'Fake: your order was confirmed.',
      orderId: orderIds.confirmed,
    },
    { type: 'ORDER_CANCELLED', message: 'Fake: your order was cancelled.' },
    { type: 'PAYMENT_REFUNDED', message: 'Fake: your payment was refunded.' },
    {
      type: 'ORDER_FAILURE_EXPLANATION',
      channel: 'IN_APP',
      message: EXPLANATION_TEXT,
      suggestedAction: 'Fake suggested action: try another card',
      source: 'fake-model',
      confidence: 0.9,
      promptVersion: 'fake-prompt-v1',
    },
    { type: 'SOMETHING_NEW', message: 'Fake: something new happened.', orderId: null },
    { type: 'ORDER_CANCELLED', message: MARKUP_MESSAGE },
    { type: 'ORDER_CANCELLED', message: LONG_MESSAGE },
    { type: 'ORDER_CONFIRMED', message: 'Fake: foreign.', customerId: FOREIGN_CUSTOMER_ID },
  ];
  return specs.map((spec, index) =>
    notificationFixture({ createdAt: minutesBefore(index), ...spec }),
  );
}

/** `count` own notifications, newest first, alternating confirmed and cancelled. */
export function manyNotifications(count: number, start = 0): NotificationFixture[] {
  return Array.from({ length: count }, (_, index) =>
    notificationFixture({
      type: index % 2 === 0 ? 'ORDER_CONFIRMED' : 'ORDER_CANCELLED',
      message: `Fake notification ${String(start + index + 1)}`,
      createdAt: minutesBefore(start + index),
    }),
  );
}
