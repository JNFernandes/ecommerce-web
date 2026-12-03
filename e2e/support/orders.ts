import type { Page } from '@playwright/test';

/**
 * ecommerce-orders mocked with `page.route`, shaped like specs/003-cart-checkout/contracts/
 * orders-api.md. Every value is obviously fake.
 */

/** A fake order id (UUID shape, as `POST /api/orders` returns it). */
export const PLACED_ORDER_ID = '7c9e6679-7425-40de-944b-e07fc1f90ae7';

/** The `order` of the `PlacedOrder` query, or `null` while the read model has not projected it. */
export interface PlacedOrderMock {
  readonly orderId: string;
  readonly status: string;
  readonly totalAmount: number | null;
  readonly placedAt: string | null;
}

export const PENDING_ORDER: PlacedOrderMock = {
  orderId: PLACED_ORDER_ID,
  status: 'PENDING',
  totalAmount: 39.98,
  placedAt: '2026-12-01T10:00:00.000Z',
};

/** How `POST /api/orders` answers: `'created'` (`201 { orderId }`) or an error status. */
export type PlaceAnswer = 'created' | number;

export interface OrdersMockOptions {
  /** What the `PlacedOrder` query answers (default: a pending order). */
  readonly order?: PlacedOrderMock | null;
  /** How placing answers (default `503`, so a test that must not place notices if it does). */
  readonly place?: PlaceAnswer;
}

/**
 * Answers `POST /api/graphql` operation `PlacedOrder` with `order`, and records every
 * `POST /api/orders` and answers it per `place` (a `503` unless the test places orders).
 * `setOrder` and `setPlace` change the answers mid-test.
 */
export async function mockOrders(
  page: Page,
  { order = PENDING_ORDER, place = 503 }: OrdersMockOptions = {},
) {
  const placeRequests: unknown[] = [];
  const orderQueries: unknown[] = [];
  let current = order;
  let placeAnswer = place;

  await page.route('**/api/orders', async (route) => {
    const request = route.request();
    if (request.method() !== 'POST') return route.fallback();
    placeRequests.push(request.postDataJSON());
    if (placeAnswer === 'created') {
      return route.fulfill({ status: 201, json: { orderId: PLACED_ORDER_ID } });
    }
    return route.fulfill({
      status: placeAnswer,
      json: { statusCode: placeAnswer, message: 'fake failure', error: 'Fake Error' },
    });
  });

  await page.route('**/api/graphql', async (route) => {
    const request = route.request();
    const body = request.postDataJSON() as { operationName?: string; query?: string } | null;
    const isPlacedOrder =
      body?.operationName === 'PlacedOrder' || body?.query?.includes('query PlacedOrder') === true;
    if (!isPlacedOrder) return route.fallback();
    orderQueries.push(body);
    return route.fulfill({ json: { data: { order: current } } });
  });

  return {
    placeRequests,
    orderQueries,
    setOrder: (next: PlacedOrderMock | null) => {
      current = next;
    },
    setPlace: (next: PlaceAnswer) => {
      placeAnswer = next;
    },
  };
}

// ---------------------------------------------------------------------------------------------
// US-04 reads (specs/004-my-orders/contracts/orders-read-api.md): `MyOrders`, `PendingOrders`
// and `OrderDetail`, answered from one set of fake orders of the fake customer.
// ---------------------------------------------------------------------------------------------

/** The customer of the fake profile (`CUSTOMER.customerId` in `identity.ts`). */
const OWN_CUSTOMER_ID = 'customer-fake-1';

/** Fake order ids (valid UUIDs). */
export const ORDER_IDS = {
  pending: 'aaaaaaaa-0000-4000-8000-000000000001',
  confirmed: 'bbbbbbbb-0000-4000-8000-000000000002',
  explained: 'cccccccc-0000-4000-8000-000000000003',
  reason: 'dddddddd-0000-4000-8000-000000000004',
  /** A well-formed id no order has. */
  unknown: 'ffffffff-0000-4000-8000-000000000006',
} as const;

/** The `order` of the `OrderDetail` query. */
export interface OrderDetailMock {
  readonly orderId: string;
  readonly customerId: string;
  readonly status: string;
  readonly placedAt: string | null;
  readonly confirmedAt: string | null;
  readonly cancelledAt: string | null;
  readonly cancellationReason: string | null;
  readonly totalAmount: number | null;
  readonly items:
    | readonly {
        readonly productId: string;
        readonly quantity: number;
        readonly unitPrice: number;
        readonly subtotal: number;
      }[]
    | null;
}

const PENDING_DETAIL: OrderDetailMock = {
  orderId: ORDER_IDS.pending,
  customerId: OWN_CUSTOMER_ID,
  status: 'PENDING',
  placedAt: '2026-12-02T09:00:00.000Z',
  confirmedAt: null,
  cancelledAt: null,
  cancellationReason: null,
  totalAmount: 39.98,
  items: [{ productId: 'SKU-003', quantity: 2, unitPrice: 19.99, subtotal: 39.98 }],
};

/** Newest first, as Orders lists them. */
export const ORDER_DETAILS: readonly OrderDetailMock[] = [
  PENDING_DETAIL,
  {
    ...PENDING_DETAIL,
    orderId: ORDER_IDS.confirmed,
    status: 'CONFIRMED',
    placedAt: '2026-12-01T15:30:00.000Z',
    confirmedAt: '2026-12-01T15:30:04.000Z',
    totalAmount: 19.99,
    items: [{ productId: 'SKU-003', quantity: 1, unitPrice: 19.99, subtotal: 19.99 }],
  },
  {
    ...PENDING_DETAIL,
    orderId: ORDER_IDS.explained,
    status: 'CANCELLED',
    placedAt: '2026-11-30T08:15:00.000Z',
    cancelledAt: '2026-11-30T08:15:05.000Z',
    cancellationReason: 'payment failed: card declined',
    totalAmount: 229,
    items: [{ productId: 'SKU-004', quantity: 1, unitPrice: 229, subtotal: 229 }],
  },
  {
    ...PENDING_DETAIL,
    orderId: ORDER_IDS.reason,
    status: 'CANCELLED',
    placedAt: '2026-11-29T12:00:00.000Z',
    cancelledAt: '2026-11-29T12:00:05.000Z',
    cancellationReason: 'stock rejected: not enough stock',
    totalAmount: 99,
    items: [{ productId: 'SKU-005', quantity: 2, unitPrice: 49.5, subtotal: 99 }],
  },
];

export interface OrderReadsMockOptions {
  /** The orders `MyOrders` lists, newest first (default: the first three of `ORDER_DETAILS`). */
  readonly listed?: readonly string[];
  /**
   * The pending order turns CONFIRMED from its second `OrderDetail` read (default `true`); off
   * for a spec that cancels it instead (`cancel`).
   */
  readonly autoConfirm?: boolean;
}

interface GraphqlBody {
  readonly query?: string;
  readonly variables?: Record<string, unknown>;
}

/** The operation name of a GraphQL document (`query MyOrders(…)` → `MyOrders`). */
const operationOf = (body: GraphqlBody | null): string | undefined =>
  body?.query ? /^\s*query\s+(\w+)/.exec(body.query)?.[1] : undefined;

/**
 * Answers `MyOrders`, `PendingOrders` and `OrderDetail` from `ORDER_DETAILS`. The pending order
 * is read as PENDING the first time and as CONFIRMED from its second `OrderDetail` read on (the
 * pending watch then no longer lists it), unless `autoConfirm` is off. `cancel(orderId)` makes an
 * order CANCELLED from then on (the assistant's approved cancellation). An unknown id is `null`.
 * Every GraphQL request is recorded with its operation name.
 */
export async function mockOrderReads(
  page: Page,
  {
    listed = [ORDER_IDS.pending, ORDER_IDS.confirmed, ORDER_IDS.explained],
    autoConfirm = true,
  }: OrderReadsMockOptions = {},
) {
  const requests: string[] = [];
  const cancelled = new Set<string>();
  let pendingReads = 0;

  const current = (order: OrderDetailMock): OrderDetailMock => {
    if (cancelled.has(order.orderId)) {
      return {
        ...order,
        status: 'CANCELLED',
        cancelledAt: '2026-12-03T10:05:00.000Z',
        cancellationReason: 'Fake: cancelled at the customer request',
      };
    }
    return autoConfirm && order.orderId === ORDER_IDS.pending && pendingReads >= 2
      ? { ...order, status: 'CONFIRMED', confirmedAt: '2026-12-02T09:00:06.000Z' }
      : order;
  };
  const byId = (orderId: unknown) => ORDER_DETAILS.find((order) => order.orderId === orderId);
  const summaryOf = (order: OrderDetailMock) => ({
    orderId: order.orderId,
    customerId: order.customerId,
    status: order.status,
    placedAt: order.placedAt,
    totalAmount: order.totalAmount,
    items: order.items?.map(({ quantity }) => ({ quantity })) ?? null,
  });

  await page.route('**/api/graphql', async (route) => {
    const body = route.request().postDataJSON() as GraphqlBody | null;
    const operation = operationOf(body);
    const variables = body?.variables ?? {};
    if (operation === 'MyOrders') {
      requests.push(operation);
      const status = typeof variables.status === 'string' ? variables.status : null;
      const items = listed
        .map(byId)
        .filter((order): order is OrderDetailMock => order !== undefined)
        .map(current)
        .filter((order) => status === null || order.status === status)
        .map(summaryOf);
      return route.fulfill({
        json: { data: { orders: { items, totalCount: items.length, hasNextPage: false } } },
      });
    }
    if (operation === 'PendingOrders') {
      requests.push(operation);
      const items = ORDER_DETAILS.map(current)
        .filter((order) => order.status === 'PENDING')
        .map(({ orderId, customerId, status }) => ({ orderId, customerId, status }));
      return route.fulfill({ json: { data: { orders: { items, hasNextPage: false } } } });
    }
    if (operation === 'OrderDetail') {
      requests.push(operation);
      const order = byId(variables.orderId);
      if (order?.orderId === ORDER_IDS.pending) pendingReads += 1;
      return route.fulfill({ json: { data: { order: order ? current(order) : null } } });
    }
    return route.fallback();
  });

  return {
    requests,
    cancel: (orderId: string) => {
      cancelled.add(orderId);
    },
  };
}
