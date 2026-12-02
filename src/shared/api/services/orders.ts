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
