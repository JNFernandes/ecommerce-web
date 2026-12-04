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

// ---------------------------------------------------------------------------------------------
// US-04 reads (specs/004-my-orders/contracts/orders-read-api.md): `MyOrders`, `PendingOrders` and
// `OrderDetail`. Each handler answers only its own operation (read from the query document) and
// lets every other GraphQL request fall through to the handlers registered before it.
// ---------------------------------------------------------------------------------------------

/** The customer of `testCustomerProfile` (`src/shared/test/session.ts`). */
export const OWN_CUSTOMER_ID = 'customer-fake-1';
/** Another customer, whose orders an ADMIN token can read. */
export const FOREIGN_CUSTOMER_ID = 'customer-fake-2';

/** Fake order ids (valid UUIDs). */
export const orderIds = {
  pending: 'aaaaaaaa-0000-4000-8000-000000000001',
  confirmed: 'bbbbbbbb-0000-4000-8000-000000000002',
  cancelled: 'cccccccc-0000-4000-8000-000000000003',
  missing: 'dddddddd-0000-4000-8000-000000000004',
  foreign: 'eeeeeeee-0000-4000-8000-000000000005',
  unknown: 'ffffffff-0000-4000-8000-000000000006',
} as const;

/** One row of the `MyOrders` answer. */
export interface OrderSummaryFixture {
  readonly orderId: string;
  readonly customerId: string;
  readonly status: string;
  readonly placedAt: string | null;
  readonly totalAmount: number | null;
  readonly items: readonly { readonly quantity: number }[] | null;
}

export const pendingSummary: OrderSummaryFixture = {
  orderId: orderIds.pending,
  customerId: OWN_CUSTOMER_ID,
  status: 'PENDING',
  placedAt: '2026-12-02T09:00:00.000Z',
  totalAmount: 39.98,
  items: [{ quantity: 2 }],
};

export const confirmedSummary: OrderSummaryFixture = {
  orderId: orderIds.confirmed,
  customerId: OWN_CUSTOMER_ID,
  status: 'CONFIRMED',
  placedAt: '2026-12-01T15:30:00.000Z',
  totalAmount: 19.99,
  items: [{ quantity: 1 }],
};

export const cancelledSummary: OrderSummaryFixture = {
  orderId: orderIds.cancelled,
  customerId: OWN_CUSTOMER_ID,
  status: 'CANCELLED',
  placedAt: '2026-11-30T08:15:00.000Z',
  totalAmount: 328,
  items: [{ quantity: 1 }, { quantity: 2 }],
};

/** Newest first, as Orders lists them. */
export const mixedSummaries: readonly OrderSummaryFixture[] = [
  pendingSummary,
  confirmedSummary,
  cancelledSummary,
];

/** A fake row `n` (1-based) of a long list, all confirmed. */
export function summaryRow(n: number, overrides: Partial<OrderSummaryFixture> = {}) {
  const suffix = String(n).padStart(12, '0');
  return {
    orderId: `0000aaaa-1111-4222-8333-${suffix}`,
    customerId: OWN_CUSTOMER_ID,
    status: 'CONFIRMED',
    placedAt: '2026-11-20T12:00:00.000Z',
    totalAmount: 10,
    items: [{ quantity: 1 }],
    ...overrides,
  } satisfies OrderSummaryFixture;
}

/** One item of the `OrderDetail` answer. */
export interface OrderItemFixture {
  readonly productId: string;
  readonly quantity: number;
  readonly unitPrice: number;
  readonly subtotal: number;
}

/** The `OrderDetail` answer's `order`. */
export interface OrderDetailFixture {
  readonly orderId: string;
  readonly customerId: string;
  readonly status: string;
  readonly placedAt: string | null;
  readonly confirmedAt: string | null;
  readonly cancelledAt: string | null;
  readonly cancellationReason: string | null;
  readonly totalAmount: number | null;
  readonly items: readonly OrderItemFixture[] | null;
}

export const pendingDetail: OrderDetailFixture = {
  orderId: orderIds.pending,
  customerId: OWN_CUSTOMER_ID,
  status: 'PENDING',
  placedAt: '2026-12-02T09:00:00.000Z',
  confirmedAt: null,
  cancelledAt: null,
  cancellationReason: null,
  totalAmount: 39.98,
  items: [{ productId: 'SKU-003', quantity: 2, unitPrice: 19.99, subtotal: 39.98 }],
};

export const confirmedDetail: OrderDetailFixture = {
  orderId: orderIds.confirmed,
  customerId: OWN_CUSTOMER_ID,
  status: 'CONFIRMED',
  placedAt: '2026-12-01T15:30:00.000Z',
  confirmedAt: '2026-12-01T15:30:04.000Z',
  cancelledAt: null,
  cancellationReason: null,
  totalAmount: 19.99,
  items: [{ productId: 'SKU-003', quantity: 1, unitPrice: 19.99, subtotal: 19.99 }],
};

export const cancelledDetail: OrderDetailFixture = {
  orderId: orderIds.cancelled,
  customerId: OWN_CUSTOMER_ID,
  status: 'CANCELLED',
  placedAt: '2026-11-30T08:15:00.000Z',
  confirmedAt: null,
  cancelledAt: '2026-11-30T08:15:05.000Z',
  cancellationReason: 'payment failed: card declined',
  totalAmount: 328,
  items: [
    { productId: 'SKU-004', quantity: 1, unitPrice: 229, subtotal: 229 },
    { productId: 'SKU-005', quantity: 2, unitPrice: 49.5, subtotal: 99 },
  ],
};

/** The order a pending order becomes once decided. */
export function decided(order: OrderDetailFixture, status: 'CONFIRMED' | 'CANCELLED') {
  return status === 'CONFIRMED'
    ? { ...order, status, confirmedAt: '2026-12-02T09:00:06.000Z' }
    : {
        ...order,
        status,
        cancelledAt: '2026-12-02T09:00:06.000Z',
        cancellationReason: 'payment failed: card declined',
      };
}

/** The operation name of a GraphQL document (`query MyOrders(…)` → `MyOrders`). */
function operationOf(body: unknown): string | undefined {
  if (typeof body !== 'object' || body === null || !('query' in body)) return undefined;
  const { query } = body;
  if (typeof query !== 'string') return undefined;
  return /^\s*query\s+(\w+)/.exec(query)?.[1];
}

/** The variables a recorded GraphQL request carried. */
export function variablesOf(request: RecordedRequest | undefined): Record<string, unknown> {
  const body = request?.body;
  if (typeof body !== 'object' || body === null || !('variables' in body)) return {};
  const { variables } = body;
  return typeof variables === 'object' && variables !== null
    ? (variables as Record<string, unknown>)
    : {};
}

/** What one read answers: a GraphQL `data`, a GraphQL error code, an HTTP failure or a bad body. */
export type GraphqlAnswer =
  | { readonly data: JsonBodyType }
  | { readonly code: string }
  | { readonly status: number }
  | { readonly invalid: true }
  | { readonly never: true };

async function answer(reply: GraphqlAnswer): Promise<Response> {
  if ('data' in reply) return HttpResponse.json({ data: reply.data });
  if ('code' in reply) {
    return HttpResponse.json({
      data: null,
      errors: [{ message: `Fake ${reply.code}`, extensions: { code: reply.code } }],
    });
  }
  if ('status' in reply) {
    return HttpResponse.json(
      { message: 'Fake failure' },
      { status: reply.status, headers: { 'X-Request-Id': ORDERS_REQUEST_ID } },
    );
  }
  if ('invalid' in reply) return HttpResponse.json({ data: { unexpected: true } });
  await delay('infinite');
  return HttpResponse.json({});
}

/**
 * A recording handler for one operation. `respond` gets the request's variables and how many
 * requests of this operation came before.
 */
function operation(
  name: string,
  respond: (variables: Record<string, unknown>, call: number) => GraphqlAnswer,
): RecordingHandler {
  const requests: RecordedRequest[] = [];
  const handler = http.post(ordersUrls.graphql, async ({ request }) => {
    let body: unknown;
    try {
      body = await request.clone().json();
    } catch {
      return undefined; // Not a GraphQL JSON body: not ours.
    }
    if (operationOf(body) !== name) return undefined;
    const recorded = { url: request.url, method: request.method, headers: request.headers, body };
    requests.push(recorded);
    return answer(respond(variablesOf(recorded), requests.length - 1));
  });
  return { handler, requests };
}

const ordersData = (items: readonly OrderSummaryFixture[], hasNextPage: boolean) => ({
  data: { orders: { items, totalCount: items.length, hasNextPage } },
});

/** Filters rows by the `status` variable, as Orders does. */
function byStatus(items: readonly OrderSummaryFixture[], variables: Record<string, unknown>) {
  const status = variables.status;
  return typeof status === 'string' ? items.filter((order) => order.status === status) : items;
}

/**
 * Serves `pages` in sequence by `offset`: page `k` starts where the earlier pages' rows end.
 * Every page but the last has `hasNextPage: true`.
 */
function pagedOrders(pages: readonly (readonly OrderSummaryFixture[])[]): RecordingHandler {
  return operation('MyOrders', (variables) => {
    const offset = typeof variables.offset === 'number' ? variables.offset : 0;
    let start = 0;
    for (const [index, page] of pages.entries()) {
      if (start === offset) return ordersData(page, index < pages.length - 1);
      start += page.length;
    }
    return ordersData([], false);
  });
}

/** One `MyOrders` page with `items`, filtered by the `status` variable. */
const ordersPageOf = (items: readonly OrderSummaryFixture[]): RecordingHandler =>
  operation('MyOrders', (variables) => ordersData(byStatus(items, variables), false));

/** `MyOrders` (the list), one factory per scenario. */
export const myOrdersHandlers = {
  /** One page with `items`, filtered by the `status` variable. */
  page: (items: readonly OrderSummaryFixture[]) =>
    operation('MyOrders', (variables) => ordersData(byStatus(items, variables), false)),
  /** Pending, confirmed and cancelled, newest first, filtered by the `status` variable. */
  mixed: () => ordersPageOf(mixedSummaries),
  /** Two pages: twenty rows with `hasNextPage`, then two more. */
  twoPages: () =>
    pagedOrders([
      Array.from({ length: 20 }, (_, i) => summaryRow(i + 1)),
      [summaryRow(21), summaryRow(22)],
    ]),
  /** Like `twoPages`, but the second page repeats the first page's last row (a shifted offset). */
  shiftedSecondPage: () =>
    pagedOrders([
      Array.from({ length: 20 }, (_, i) => summaryRow(i + 1)),
      [summaryRow(20), summaryRow(21)],
    ]),
  /** An ADMIN token's answer: one own order and one of another customer. */
  adminPage: () =>
    ordersPageOf([
      pendingSummary,
      { ...confirmedSummary, orderId: orderIds.foreign, customerId: FOREIGN_CUSTOMER_ID },
    ]),
  empty: () => ordersPageOf([]),
  unknownStatus: () =>
    ordersPageOf([{ ...confirmedSummary, orderId: orderIds.unknown, status: 'ON_HOLD' }]),
  /** An order the read model has not filled in yet. */
  missingDetails: () =>
    ordersPageOf([
      {
        ...pendingSummary,
        orderId: orderIds.missing,
        placedAt: null,
        totalAmount: null,
        items: null,
      },
    ]),
  /** Answers the first page, then `failure` for every later page. */
  secondPageFails: (failure: GraphqlAnswer = { status: 500 }) =>
    operation('MyOrders', (variables) =>
      variables.offset === 0
        ? ordersData(
            Array.from({ length: 20 }, (_, i) => summaryRow(i + 1)),
            true,
          )
        : failure,
    ),
  /** Answers `answers[n]` to the n-th request (the last one repeats). */
  sequence: (...answers: readonly GraphqlAnswer[]) =>
    operation(
      'MyOrders',
      (_variables, call) => answers[Math.min(call, answers.length - 1)] ?? { status: 500 },
    ),
  forbidden: () => operation('MyOrders', () => ({ code: 'FORBIDDEN' })),
  unauthenticated: () => operation('MyOrders', () => ({ code: 'UNAUTHENTICATED' })),
  validationFailed: () => operation('MyOrders', () => ({ code: 'GRAPHQL_VALIDATION_FAILED' })),
  unavailable: () => operation('MyOrders', () => ({ status: 503 })),
  serviceUnavailable: () => operation('MyOrders', () => ({ code: 'SERVICE_UNAVAILABLE' })),
  server: () => operation('MyOrders', () => ({ status: 500 })),
  invalid: () => operation('MyOrders', () => ({ invalid: true })),
  never: () => operation('MyOrders', () => ({ never: true })),
} as const satisfies Record<string, (...args: never[]) => RecordingHandler>;

const pendingData = (ids: readonly string[]) => ({
  data: {
    orders: {
      items: ids.map((orderId) => ({ orderId, customerId: OWN_CUSTOMER_ID, status: 'PENDING' })),
      hasNextPage: false,
    },
  },
});

/** `PendingOrders` (the pending watch). */
export const pendingOrdersHandlers = {
  /** Always answers these pending ids. */
  ids: (ids: readonly string[]) => operation('PendingOrders', () => pendingData(ids)),
  /** Answers `first` for the first `reads` requests, then `later`. */
  thenWithout: (first: readonly string[], reads: number, later: readonly string[]) =>
    operation('PendingOrders', (_variables, call) => pendingData(call < reads ? first : later)),
  /** Answers `answers[n]` to the n-th request (the last one repeats). */
  sequence: (...answers: readonly GraphqlAnswer[]) =>
    operation(
      'PendingOrders',
      (_variables, call) => answers[Math.min(call, answers.length - 1)] ?? { status: 500 },
    ),
  server: () => operation('PendingOrders', () => ({ status: 500 })),
  invalid: () => operation('PendingOrders', () => ({ invalid: true })),
} as const satisfies Record<string, (...args: never[]) => RecordingHandler>;

const detailData = (order: OrderDetailFixture | null): GraphqlAnswer => ({ data: { order } });

/** Answers `order` (or `null`) to every `OrderDetail` request. */
const detailOf = (order: OrderDetailFixture | null): RecordingHandler =>
  operation('OrderDetail', () => detailData(order));

/** `OrderDetail` (one order). */
export const orderDetailHandlers = {
  /** Answers `order` (or `null`) to every request. */
  order: (order: OrderDetailFixture | null) => operation('OrderDetail', () => detailData(order)),
  /** Answers each order id from `orders`; any other id is `null`. */
  byId: (orders: readonly OrderDetailFixture[]) =>
    operation('OrderDetail', (variables) =>
      detailData(orders.find((order) => order.orderId === variables.orderId) ?? null),
    ),
  pending: () => detailOf(pendingDetail),
  confirmed: () => detailOf(confirmedDetail),
  cancelled: () => detailOf(cancelledDetail),
  cancelledWithoutReason: () => detailOf({ ...cancelledDetail, cancellationReason: '' }),
  /** Pending for the first `reads` reads, then decided. */
  flipsAfter: (reads: number, status: 'CONFIRMED' | 'CANCELLED') =>
    operation('OrderDetail', (_variables, call) =>
      detailData(call < reads ? pendingDetail : decided(pendingDetail, status)),
    ),
  /** Placed but not filled in yet: no time, items or total. */
  missingDetails: () =>
    detailOf({
      ...pendingDetail,
      orderId: orderIds.missing,
      placedAt: null,
      totalAmount: null,
      items: null,
    }),
  notFound: () => detailOf(null),
  foreign: () =>
    detailOf({
      ...confirmedDetail,
      orderId: orderIds.foreign,
      customerId: FOREIGN_CUSTOMER_ID,
    }),
  unknownStatus: () =>
    detailOf({ ...confirmedDetail, orderId: orderIds.unknown, status: 'ON_HOLD' }),
  /** Answers `answers[n]` to the n-th request (the last one repeats). */
  sequence: (...answers: readonly GraphqlAnswer[]) =>
    operation(
      'OrderDetail',
      (_variables, call) => answers[Math.min(call, answers.length - 1)] ?? { status: 500 },
    ),
  badUserInput: () => operation('OrderDetail', () => ({ code: 'BAD_USER_INPUT' })),
  forbidden: () => operation('OrderDetail', () => ({ code: 'FORBIDDEN' })),
  unauthenticated: () => operation('OrderDetail', () => ({ code: 'UNAUTHENTICATED' })),
  server: () => operation('OrderDetail', () => ({ status: 500 })),
  invalid: () => operation('OrderDetail', () => ({ invalid: true })),
  never: () => operation('OrderDetail', () => ({ never: true })),
} as const satisfies Record<string, (...args: never[]) => RecordingHandler>;

/** `data` for `OrderDetail` (for `sequence`). */
export const detailAnswer = detailData;
/** `data` for `MyOrders` (for `sequence`). */
export const ordersAnswer = (items: readonly OrderSummaryFixture[], hasNextPage = false) =>
  ordersData(items, hasNextPage);
/** `data` for `PendingOrders` (for `sequence`). */
export const pendingAnswer = pendingData;

/**
 * A recording handler for any other GraphQL operation `name` (e.g. US-07's `AdminOrders`):
 * `respond` gets the variables and the call index; other operations fall through.
 */
export const graphqlOperation = operation;
