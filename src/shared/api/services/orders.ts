import { z } from 'zod';
import { apiRequest } from '../client';
import { ApiError } from '../errors';
import { graphqlQuery } from '../graphql';

/**
 * ecommerce-orders (`ecommerce-orders/README.md`, `docs/us-01-place-order.md`, `docs/schema.gql`):
 * REST writes behind the gateway at `/api/orders`, reads through GraphQL at `/api/graphql` (see
 * `../graphql.ts`). The consumed operations are in specs/003-cart-checkout/contracts/orders-api.md.
 */
export const ordersPaths = {
  place: () => '/orders',
  cancel: (orderId: string) => `/orders/${encodeURIComponent(orderId)}/cancel`,
  confirm: (orderId: string) => `/orders/${encodeURIComponent(orderId)}/confirm`,
} as const;

/** Order statuses documented by Orders; any other value renders a neutral fallback. */
export const ORDER_STATUSES = ['PENDING', 'CONFIRMED', 'CANCELLED'] as const;

/**
 * The root of every TanStack Query key that holds Orders data. Feature key factories build on it,
 * and a successful placement invalidates it.
 */
export const ORDERS_QUERY_ROOT = ['orders'] as const;

/** How long `placeOrder` waits for the response headers before giving up (never retried). */
export const PLACE_ORDER_TIMEOUT_MS = 20_000;

/** `201` of `POST /orders`. Extra fields are ignored; a missing or non-UUID id is invalid. */
export const placeOrderResponseSchema = z.object({ orderId: z.uuid() });
export type PlaceOrderResponse = z.infer<typeof placeOrderResponseSchema>;

/**
 * `data` of the `PlacedOrder` query (research R13). `status` stays free text so an unknown value
 * reaches the neutral badge; `order: null` means "not projected yet, or not this customer's".
 */
export const placedOrderSchema = z.object({
  order: z
    .object({
      orderId: z.string().min(1),
      status: z.string().min(1),
      totalAmount: z.number().nullable(),
      placedAt: z.string().nullable(),
    })
    .nullable(),
});
export type PlacedOrder = NonNullable<z.infer<typeof placedOrderSchema>['order']>;

/** One line of an order request: only the documented fields. */
export interface PlaceOrderItem {
  readonly productId: string;
  readonly quantity: number;
  readonly unitPrice: number;
}

/**
 * `POST /api/orders` with the session token. Sends exactly `{ items: [{ productId, quantity,
 * unitPrice }] }` (never a customer id, address, payment or currency), waits up to 20 s, and is
 * never retried (principle IV). Resolves only for a `201` with a valid `orderId`; every other
 * answer rejects with an `ApiError` (a `401` also runs the central handler).
 */
export function placeOrder(
  items: readonly PlaceOrderItem[],
  options: { signal?: AbortSignal | undefined; timeoutMs?: number } = {},
): Promise<PlaceOrderResponse> {
  return apiRequest(ordersPaths.place(), {
    method: 'POST',
    body: {
      items: items.map(({ productId, quantity, unitPrice }) => ({
        productId,
        quantity,
        unitPrice,
      })),
    },
    schema: placeOrderResponseSchema,
    auth: 'session',
    signal: options.signal,
    timeoutMs: options.timeoutMs ?? PLACE_ORDER_TIMEOUT_MS,
  });
}

/** The GraphQL query the placed screen sends; the id travels only as a variable. */
export const PLACED_ORDER_QUERY = `query PlacedOrder($orderId: ID!) {
  order(orderId: $orderId) {
    orderId
    status
    totalAmount
    placedAt
  }
}`;

/**
 * Reads one order from the read model. Resolves `null` when the order is not projected yet or is
 * not the caller's. A malformed id rejects with `BAD_USER_INPUT` (see `isMalformedOrderIdError`).
 */
export async function getOrder(
  orderId: string,
  options: { signal?: AbortSignal | undefined } = {},
): Promise<PlacedOrder | null> {
  const data = await graphqlQuery(
    PLACED_ORDER_QUERY,
    { orderId },
    placedOrderSchema,
    options.signal,
  );
  return data.order;
}

/** True when Orders refused the order id itself (`BAD_USER_INPUT`): the screen shows "not found". */
export function isMalformedOrderIdError(error: unknown): boolean {
  return error instanceof ApiError && error.code === 'BAD_USER_INPUT';
}

// ---------------------------------------------------------------------------------------------
// US-04 reads (specs/004-my-orders/contracts/orders-read-api.md). Ids and filters travel only as
// GraphQL variables; statuses stay free text so an unknown value reaches the neutral badge.
// ---------------------------------------------------------------------------------------------

/** Orders per `MyOrders` page ("Load more" asks for the next twenty). */
export const ORDERS_PAGE_SIZE = 20;

/** How many pending orders one pending-watch request asks for (the documented maximum). */
export const PENDING_WATCH_LIMIT = 100;

/** The statuses a list tab can filter by. */
export type OrderStatusFilter = (typeof ORDER_STATUSES)[number];

/** One list row. `placedAt`, `totalAmount` and `items` are null until the read model fills them. */
export const orderSummarySchema = z.object({
  orderId: z.string().min(1),
  customerId: z.string().min(1),
  status: z.string().min(1),
  placedAt: z.string().nullable(),
  totalAmount: z.number().nullable(),
  items: z
    .array(z.object({ quantity: z.number().int() }))
    .readonly()
    .nullable(),
});
export type OrderSummary = z.infer<typeof orderSummarySchema>;

/** One `orders` answer. */
export const ordersPageSchema = z.object({
  items: z.array(orderSummarySchema).readonly(),
  totalCount: z.number().int().nonnegative(),
  hasNextPage: z.boolean(),
});
export type OrdersPage = z.infer<typeof ordersPageSchema>;

/** One line of an order, shown exactly as returned (never recomputed). */
export const orderItemSchema = z.object({
  productId: z.string().min(1),
  quantity: z.number().int().min(1),
  unitPrice: z.number(),
  subtotal: z.number(),
});
export type OrderItem = z.infer<typeof orderItemSchema>;

/** One order with its documented times, reason and items. */
export const orderDetailSchema = orderSummarySchema.extend({
  confirmedAt: z.string().nullable(),
  cancelledAt: z.string().nullable(),
  cancellationReason: z.string().nullable(),
  items: z.array(orderItemSchema).readonly().nullable(),
});
export type OrderDetail = z.infer<typeof orderDetailSchema>;

/** The pending watch's rows: only what is needed to see which pending orders changed. */
export const pendingOrderRefSchema = z.object({
  orderId: z.string().min(1),
  customerId: z.string().min(1),
  status: z.string().min(1),
});
export type PendingOrderRef = z.infer<typeof pendingOrderRefSchema>;

export const MY_ORDERS_QUERY = `query MyOrders($customerId: ID, $status: OrderStatus, $limit: Int!, $offset: Int!) {
  orders(customerId: $customerId, status: $status, limit: $limit, offset: $offset) {
    items {
      orderId
      customerId
      status
      placedAt
      totalAmount
      items {
        quantity
      }
    }
    totalCount
    hasNextPage
  }
}`;

export const PENDING_ORDERS_QUERY = `query PendingOrders($customerId: ID, $limit: Int!) {
  orders(customerId: $customerId, status: PENDING, limit: $limit, offset: 0) {
    items {
      orderId
      customerId
      status
    }
    hasNextPage
  }
}`;

export const ORDER_DETAIL_QUERY = `query OrderDetail($orderId: ID!) {
  order(orderId: $orderId) {
    orderId
    customerId
    status
    placedAt
    confirmedAt
    cancelledAt
    cancellationReason
    totalAmount
    items {
      productId
      quantity
      unitPrice
      subtotal
    }
  }
}`;

const myOrdersDataSchema = z.object({ orders: ordersPageSchema });
const pendingOrdersDataSchema = z.object({
  orders: z.object({ items: z.array(pendingOrderRefSchema).readonly(), hasNextPage: z.boolean() }),
});
const orderDetailDataSchema = z.object({ order: orderDetailSchema.nullable() });

/**
 * One page of the customer's orders, newest first (`MyOrders`). `status` is omitted for all
 * orders; `limit` defaults to `ORDERS_PAGE_SIZE`. A safe, abortable read.
 */
export async function listMyOrders(
  args: {
    readonly customerId: string;
    readonly status?: OrderStatusFilter | undefined;
    readonly offset: number;
    readonly limit?: number;
  },
  options: { signal?: AbortSignal | undefined } = {},
): Promise<OrdersPage> {
  const variables: Record<string, unknown> = {
    customerId: args.customerId,
    limit: args.limit ?? ORDERS_PAGE_SIZE,
    offset: args.offset,
  };
  if (args.status !== undefined) variables.status = args.status;
  const data = await graphqlQuery(MY_ORDERS_QUERY, variables, myOrdersDataSchema, options.signal);
  return data.orders;
}

/**
 * US-07 (specs/007-admin-area/contracts/admin-api.md §1): the documented `orders` query without
 * `customerId`, which returns every order on the platform to an `ADMIN`, newest first. The
 * selection is the same as `MyOrders`.
 */
export const ADMIN_ORDERS_QUERY = `query AdminOrders($status: OrderStatus, $limit: Int!, $offset: Int!) {
  orders(status: $status, limit: $limit, offset: $offset) {
    items {
      orderId
      customerId
      status
      placedAt
      totalAmount
      items {
        quantity
      }
    }
    totalCount
    hasNextPage
  }
}`;

/**
 * Every order on the platform, for an ADMIN; the documented `orders` query without `customerId`.
 * `status` is sent only when given; `limit` defaults to `ORDERS_PAGE_SIZE`. A safe, abortable
 * read: `FORBIDDEN` rejects with `messageKey: 'forbidden'`, `UNAUTHENTICATED` runs the central
 * handler.
 */
export async function listAllOrders(
  args: {
    readonly status?: OrderStatusFilter | undefined;
    readonly offset: number;
    readonly limit?: number;
  },
  options: { signal?: AbortSignal | undefined } = {},
): Promise<OrdersPage> {
  const variables: Record<string, unknown> = {
    limit: args.limit ?? ORDERS_PAGE_SIZE,
    offset: args.offset,
  };
  if (args.status !== undefined) variables.status = args.status;
  const data = await graphqlQuery(
    ADMIN_ORDERS_QUERY,
    variables,
    myOrdersDataSchema,
    options.signal,
  );
  return data.orders;
}

/** The customer's pending orders (up to `PENDING_WATCH_LIMIT`), for the list's pending watch. */
export async function listPendingOrderIds(
  customerId: string,
  options: { signal?: AbortSignal | undefined } = {},
): Promise<readonly PendingOrderRef[]> {
  const data = await graphqlQuery(
    PENDING_ORDERS_QUERY,
    { customerId, limit: PENDING_WATCH_LIMIT },
    pendingOrdersDataSchema,
    options.signal,
  );
  return data.orders.items;
}

/**
 * One order with every documented field (`OrderDetail`), or `null` when it is unknown, another
 * customer's (for a customer token) or not projected yet.
 */
export async function getOrderDetail(
  orderId: string,
  options: { signal?: AbortSignal | undefined } = {},
): Promise<OrderDetail | null> {
  const data = await graphqlQuery(
    ORDER_DETAIL_QUERY,
    { orderId },
    orderDetailDataSchema,
    options.signal,
  );
  return data.order;
}
