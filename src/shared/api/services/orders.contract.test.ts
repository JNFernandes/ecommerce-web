import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  orderQueryHandlers,
  PLACED_ORDER_ID,
  placeOrderHandlers,
  pendingOrderFixture,
} from '@/shared/test/handlers/orders';
import { server } from '@/shared/test/server';
import { resetSession, startTestSession } from '@/shared/test/session';
import { ApiError } from '../errors';
import { setSessionNavigator } from '../unauthorized';
import { getOrder, placedOrderSchema, placeOrder, placeOrderResponseSchema } from './orders';

/**
 * Contract tests: the requests and schemas match exactly what `ecommerce-orders/README.md` and
 * `docs/us-01-place-order.md` document (specs/003-cart-checkout/contracts/orders-api.md).
 */

const readmeItems = [{ productId: 'SKU-001', quantity: 2, unitPrice: 19.99 }];

beforeEach(() => {
  setSessionNavigator(vi.fn(() => Promise.resolve()));
  startTestSession();
});

afterEach(() => {
  resetSession();
});

describe('Orders contract', () => {
  it('should_send_only_the_documented_items_when_placing_an_order', async () => {
    const placed = placeOrderHandlers.created();
    server.use(placed.handler);
    // A caller passing a wider object must still send only the documented keys.
    const wider = [
      { productId: 'SKU-001', quantity: 2, unitPrice: 19.99, name: 'Mouse', customerId: 'c-1' },
    ];

    await placeOrder(wider);

    expect(placed.requests).toHaveLength(1);
    const [request] = placed.requests;
    expect(new URL(request?.url ?? '').pathname).toBe('/api/orders');
    expect(request?.method).toBe('POST');
    expect(request?.body).toStrictEqual({ items: readmeItems });
    expect(JSON.stringify(request?.body)).not.toContain('customerId');
    expect(request?.headers.get('Authorization')).toBe('Bearer fake-access-token-1');
    expect(request?.headers.get('Content-Type')).toBe('application/json');
    // Transport headers (host, user-agent, …) come from fetch; no custom header is sent: no request
    // id (A-02) and no idempotency key (A-05).
    const custom = [...(request?.headers.keys() ?? [])].filter(
      (name) => name.startsWith('x-') || name.includes('idempotency'),
    );
    expect(custom).toEqual([]);
  });

  it('should_accept_the_documented_created_response', async () => {
    server.use(placeOrderHandlers.created().handler);
    await expect(placeOrder(readmeItems)).resolves.toEqual({ orderId: PLACED_ORDER_ID });
    expect(placeOrderResponseSchema.parse({ orderId: PLACED_ORDER_ID })).toEqual({
      orderId: PLACED_ORDER_ID,
    });
  });

  it('should_reject_a_created_response_without_an_order_id', async () => {
    server.use(placeOrderHandlers.invalidCreated().handler);
    const error: unknown = await placeOrder(readmeItems).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(ApiError);
    expect(error).toMatchObject({ messageKey: 'invalidResponse' });
  });

  it('should_parse_the_documented_order_query_result', async () => {
    const pending = orderQueryHandlers.pending();
    server.use(pending.handler);
    await expect(getOrder(PLACED_ORDER_ID)).resolves.toEqual(pendingOrderFixture);
    expect(pending.requests[0]?.body).toMatchObject({ variables: { orderId: PLACED_ORDER_ID } });

    server.use(orderQueryHandlers.notProjected().handler);
    await expect(getOrder(PLACED_ORDER_ID)).resolves.toBeNull();
    expect(placedOrderSchema.parse({ order: null })).toEqual({ order: null });
  });

  it('should_keep_an_unknown_status_as_text', async () => {
    server.use(orderQueryHandlers.unknownStatus().handler);
    await expect(getOrder(PLACED_ORDER_ID)).resolves.toMatchObject({ status: 'ON_HOLD' });
  });
});
