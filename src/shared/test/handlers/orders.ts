import { delay, http, HttpResponse, type HttpHandler, type JsonBodyType } from 'msw';
import { vi } from 'vitest';

/**
 * MSW handlers for ecommerce-orders, shaped exactly like `ecommerce-orders/README.md` and
 * `docs/us-01-place-order.md` (see specs/003-cart-checkout/contracts/orders-api.md). Every value is
 * obviously fake.
 *
 * Each scenario is a factory returning a fresh handler and the list of requests it received, so a
 * test can count them:
 *
 * ```ts
 * const placed = placeOrderHandlers.created();
 * server.use(placed.handler);
 * // …
 * expect(placed.requests).toHaveLength(1);
 * ```
 */

/** The order id of the README example's shape (a fake UUID). */
export const PLACED_ORDER_ID = '7c9e6679-7425-40de-944b-e07fc1f90ae7';

/** The request id the failing scenarios send in `X-Request-Id`. */
export const ORDERS_REQUEST_ID = 'req-fake-orders-1';

export const ordersUrls = {
  place: '*/api/orders',
  graphql: '*/api/graphql',
} as const;

/** One request a handler received, kept for assertions. */
export interface RecordedRequest {
  readonly url: string;
  readonly method: string;
  readonly headers: Headers;
  readonly body: unknown;
}

export interface RecordingHandler {
  readonly handler: HttpHandler;
  readonly requests: readonly RecordedRequest[];
}

/**
 * With fake timers, resolves once `requests` holds a request, without moving the fake clock. A
 * handler records a request only after reading its body (real I/O) and after timers MSW schedules
 * with no delay, so each turn runs those timers and then yields one real event-loop turn. Use it
 * before advancing the clock past a timeout: `vi.waitFor` would advance the clock itself, and
 * advancing first races the recording on a slow runner. Gives up after `turns` turns.
 */
export async function untilRecorded(requests: readonly unknown[], turns = 1000): Promise<void> {
  if (requests.length > 0 || turns === 0) return;
  await vi.advanceTimersByTimeAsync(0);
  await new Promise<void>((resolve) => {
    setImmediate(resolve);
  });
  return untilRecorded(requests, turns - 1);
}

async function record(request: Request, into: RecordedRequest[]): Promise<unknown> {
  let body: unknown;
  try {
    body = await request.clone().json();
  } catch {
    body = undefined; // A request without a JSON body is recorded with no body.
  }
  into.push({ url: request.url, method: request.method, headers: request.headers, body });
  return body;
}

function placeOrder(respond: () => Response | Promise<Response>): RecordingHandler {
  const requests: RecordedRequest[] = [];
  const handler = http.post(ordersUrls.place, async ({ request }) => {
    await record(request, requests);
    return respond();
  });
  return { handler, requests };
}

function nestError(status: number, message: string | string[], error: string): Response {
  return HttpResponse.json(
    { statusCode: status, message, error },
    { status, headers: { 'X-Request-Id': ORDERS_REQUEST_ID } },
  );
}

/** `POST /api/orders`, one factory per documented answer (contracts/orders-api.md). */
export const placeOrderHandlers = {
  created: () => placeOrder(() => HttpResponse.json({ orderId: PLACED_ORDER_ID }, { status: 201 })),
  badRequest: () =>
    placeOrder(() => nestError(400, ['items.0.quantity must be a positive number'], 'Bad Request')),
  unauthorized: () =>
    placeOrder(
      () =>
        new HttpResponse(JSON.stringify({ statusCode: 401, message: 'Unauthorized' }), {
          status: 401,
          headers: { 'Content-Type': 'application/json', 'WWW-Authenticate': 'Bearer' },
        }),
    ),
  forbidden: () => placeOrder(() => nestError(403, 'Forbidden resource', 'Forbidden')),
  customerNotFound: () => placeOrder(() => nestError(404, 'Customer not found', 'Not Found')),
  tooLarge: () => placeOrder(() => new HttpResponse('Request Entity Too Large', { status: 413 })),
  rateLimited: () => placeOrder(() => new HttpResponse('Too Many Requests', { status: 429 })),
  unavailable: () => placeOrder(() => nestError(503, 'Service Unavailable', 'Service Unavailable')),
  server: () => placeOrder(() => nestError(500, 'Internal server error', 'Internal Server Error')),
  invalidCreated: () => placeOrder(() => HttpResponse.json({}, { status: 201 })),
  networkError: () => placeOrder(() => HttpResponse.error()),
  never: () =>
    placeOrder(async () => {
      await delay('infinite');
      return HttpResponse.json({});
    }),
} as const satisfies Record<string, () => RecordingHandler>;

export type PlaceOrderScenario = keyof typeof placeOrderHandlers;

/** The `order` fields US-03 reads, as the read model returns them. */
export interface PlacedOrderFixture {
  readonly orderId: string;
  readonly status: string;
  readonly totalAmount: number | null;
  readonly placedAt: string | null;
}

/** A just-placed order as the read model projects it. */
export const pendingOrderFixture: PlacedOrderFixture = {
  orderId: PLACED_ORDER_ID,
  status: 'PENDING',
  totalAmount: 39.98,
  placedAt: '2026-12-01T10:00:00.000Z',
};

function orderQuery(respond: () => JsonBodyType): RecordingHandler {
  const requests: RecordedRequest[] = [];
  const handler = http.post(ordersUrls.graphql, async ({ request }) => {
    await record(request, requests);
    return HttpResponse.json(respond());
  });
  return { handler, requests };
}

function graphqlError(code: string, message: string): JsonBodyType {
  return { data: { order: null }, errors: [{ message, extensions: { code } }] };
}

/** `POST /api/graphql`, operation `PlacedOrder`, one factory per documented answer. */
export const orderQueryHandlers = {
  /** Answers with `order` (any status), e.g. `orderQueryHandlers.order({ ...fixture, … })`. */
  order: (order: PlacedOrderFixture) => orderQuery(() => ({ data: { order } })),
  pending: () => orderQuery(() => ({ data: { order: pendingOrderFixture } })),
  confirmed: () =>
    orderQuery(() => ({ data: { order: { ...pendingOrderFixture, status: 'CONFIRMED' } } })),
  cancelled: () =>
    orderQuery(() => ({ data: { order: { ...pendingOrderFixture, status: 'CANCELLED' } } })),
  unknownStatus: () =>
    orderQuery(() => ({ data: { order: { ...pendingOrderFixture, status: 'ON_HOLD' } } })),
  notProjected: () => orderQuery(() => ({ data: { order: null } })),
  badUserInput: () => orderQuery(() => graphqlError('BAD_USER_INPUT', 'orderId must be a UUID')),
  unauthenticated: () => orderQuery(() => graphqlError('UNAUTHENTICATED', 'Unauthorized')),
} as const satisfies Record<string, (...args: never[]) => RecordingHandler>;

export type OrderQueryScenario = keyof typeof orderQueryHandlers;
