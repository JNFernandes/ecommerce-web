import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { adminAllStatusRows, adminOrdersHandlers, adminRow } from '@/shared/test/handlers/admin';
import {
  cancelledDetail,
  confirmedDetail,
  confirmedSummary,
  mixedSummaries,
  myOrdersHandlers,
  orderDetailHandlers,
  orderIds,
  orderQueryHandlers,
  ORDERS_REQUEST_ID,
  OWN_CUSTOMER_ID,
  pendingDetail,
  pendingOrderFixture,
  pendingOrdersHandlers,
  pendingSummary,
  PLACED_ORDER_ID,
  placeOrderHandlers,
  type RecordedRequest,
  variablesOf,
} from '@/shared/test/handlers/orders';
import { server } from '@/shared/test/server';
import { resetSession, startTestSession } from '@/shared/test/session';
import { ApiError } from '../errors';
import { setSessionNavigator } from '../unauthorized';
import { getAccessToken } from '@/shared/store/session';
import {
  ADMIN_ORDERS_QUERY,
  getOrder,
  getOrderDetail,
  listAllOrders,
  listMyOrders,
  listPendingOrderIds,
  ORDERS_PAGE_SIZE,
  ordersPageSchema,
  PENDING_WATCH_LIMIT,
  placedOrderSchema,
  placeOrder,
  placeOrderResponseSchema,
} from './orders';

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

/**
 * US-04 reads (specs/004-my-orders/contracts/orders-read-api.md): `MyOrders`, `PendingOrders` and
 * `OrderDetail`.
 */
describe('Orders read contract (US-04)', () => {
  const NO_ID = /[0-9a-f]{8}-[0-9a-f]{4}-|customer-fake/;

  function documentOf(request: RecordedRequest | undefined): string {
    const body = request?.body as { query?: unknown } | undefined;
    return typeof body?.query === 'string' ? body.query : '';
  }

  async function errorOf(promise: Promise<unknown>): Promise<unknown> {
    return promise.then(
      () => undefined,
      (error: unknown) => error,
    );
  }

  describe('listMyOrders', () => {
    it('should_send_the_customer_status_limit_and_offset_as_variables_only', async () => {
      const list = myOrdersHandlers.mixed();
      server.use(list.handler);
      await listMyOrders({ customerId: OWN_CUSTOMER_ID, status: 'CANCELLED', offset: 20 });
      expect(variablesOf(list.requests[0])).toStrictEqual({
        customerId: OWN_CUSTOMER_ID,
        status: 'CANCELLED',
        limit: ORDERS_PAGE_SIZE,
        offset: 20,
      });
      expect(documentOf(list.requests[0])).toContain('query MyOrders(');
      expect(documentOf(list.requests[0])).not.toMatch(NO_ID);
    });

    it('should_omit_the_status_for_all_orders', async () => {
      const list = myOrdersHandlers.mixed();
      server.use(list.handler);
      await listMyOrders({ customerId: OWN_CUSTOMER_ID, offset: 0 });
      expect(variablesOf(list.requests[0])).toStrictEqual({
        customerId: OWN_CUSTOMER_ID,
        limit: 20,
        offset: 0,
      });
    });

    it('should_parse_the_documented_page_with_nullable_fields_and_unknown_status', async () => {
      server.use(
        myOrdersHandlers.page([
          ...mixedSummaries,
          {
            ...pendingSummary,
            orderId: orderIds.missing,
            placedAt: null,
            totalAmount: null,
            items: null,
          },
          { ...confirmedSummary, orderId: orderIds.unknown, status: 'ON_HOLD' },
        ]).handler,
      );
      const page = await listMyOrders({ customerId: OWN_CUSTOMER_ID, offset: 0 });
      expect(page.items).toHaveLength(5);
      expect(page.items[0]).toEqual(pendingSummary);
      expect(page.items[3]).toMatchObject({ placedAt: null, totalAmount: null, items: null });
      expect(page.items[4]?.status).toBe('ON_HOLD');
      expect(page).toMatchObject({ totalCount: 5, hasNextPage: false });
    });

    it('should_reject_an_invalid_body', async () => {
      server.use(myOrdersHandlers.invalid().handler);
      expect(await errorOf(listMyOrders({ customerId: OWN_CUSTOMER_ID, offset: 0 }))).toMatchObject(
        { messageKey: 'invalidResponse' },
      );
    });
  });

  describe('listPendingOrderIds', () => {
    it('should_ask_for_up_to_100_pending_orders_of_the_customer', async () => {
      const watch = pendingOrdersHandlers.ids([orderIds.pending]);
      server.use(watch.handler);
      await expect(listPendingOrderIds(OWN_CUSTOMER_ID)).resolves.toEqual([
        { orderId: orderIds.pending, customerId: OWN_CUSTOMER_ID, status: 'PENDING' },
      ]);
      expect(variablesOf(watch.requests[0])).toStrictEqual({
        customerId: OWN_CUSTOMER_ID,
        limit: PENDING_WATCH_LIMIT,
      });
      expect(PENDING_WATCH_LIMIT).toBe(100);
      expect(documentOf(watch.requests[0])).toContain('status: PENDING');
      expect(documentOf(watch.requests[0])).not.toMatch(NO_ID);
    });

    it('should_reject_an_invalid_body', async () => {
      server.use(pendingOrdersHandlers.invalid().handler);
      expect(await errorOf(listPendingOrderIds(OWN_CUSTOMER_ID))).toMatchObject({
        messageKey: 'invalidResponse',
      });
    });
  });

  describe('getOrderDetail', () => {
    it('should_send_the_order_id_as_a_variable_only', async () => {
      const detail = orderDetailHandlers.confirmed();
      server.use(detail.handler);
      await expect(getOrderDetail(orderIds.confirmed)).resolves.toEqual(confirmedDetail);
      expect(variablesOf(detail.requests[0])).toStrictEqual({ orderId: orderIds.confirmed });
      expect(documentOf(detail.requests[0])).toContain('query OrderDetail(');
      expect(documentOf(detail.requests[0])).not.toMatch(NO_ID);
    });

    it.each([
      ['cancelled with a reason', cancelledDetail],
      ['cancelled with an empty reason', { ...cancelledDetail, cancellationReason: '' }],
      ['pending', pendingDetail],
      ['not filled in yet', { ...pendingDetail, placedAt: null, totalAmount: null, items: null }],
      ['with an unknown status', { ...confirmedDetail, status: 'ON_HOLD' }],
    ])('should_parse_an_order_%s', async (_label, order) => {
      server.use(orderDetailHandlers.order(order).handler);
      await expect(getOrderDetail(order.orderId)).resolves.toEqual(order);
    });

    it('should_resolve_null_when_the_order_is_not_found', async () => {
      server.use(orderDetailHandlers.notFound().handler);
      await expect(getOrderDetail(orderIds.missing)).resolves.toBeNull();
    });

    it('should_reject_an_invalid_body', async () => {
      server.use(orderDetailHandlers.invalid().handler);
      expect(await errorOf(getOrderDetail(orderIds.pending))).toMatchObject({
        messageKey: 'invalidResponse',
      });
    });
  });

  describe('listAllOrders (US-07 AdminOrders)', () => {
    it('should_send_the_admin_query_without_a_customer_id', async () => {
      const list = adminOrdersHandlers.allStatuses();
      server.use(list.handler);
      await listAllOrders({ offset: 0 });
      expect(list.requests).toHaveLength(1);
      expect(new URL(list.requests[0]?.url ?? '').pathname).toBe('/api/graphql');
      expect(variablesOf(list.requests[0])).toStrictEqual({ limit: 20, offset: 0 });
      expect(documentOf(list.requests[0])).toContain(
        'query AdminOrders($status: OrderStatus, $limit: Int!, $offset: Int!)',
      );
      expect(documentOf(list.requests[0])).not.toContain('customerId:');
      expect(documentOf(list.requests[0])).not.toContain('$customerId');
      expect(ADMIN_ORDERS_QUERY).toBe(documentOf(list.requests[0]));
    });

    it.each(['PENDING', 'CONFIRMED', 'CANCELLED'] as const)(
      'should_send_the_%s_filter_only_as_a_variable',
      async (status) => {
        const list = adminOrdersHandlers.allStatuses();
        server.use(list.handler);
        await listAllOrders({ status, offset: 40 });
        expect(variablesOf(list.requests[0])).toStrictEqual({ status, limit: 20, offset: 40 });
        expect(documentOf(list.requests[0])).not.toContain(status);
      },
    );

    it('should_let_the_limit_override_the_page_size', async () => {
      const list = adminOrdersHandlers.allStatuses();
      server.use(list.handler);
      await listAllOrders({ offset: 0, limit: 5 });
      expect(variablesOf(list.requests[0])).toStrictEqual({ limit: 5, offset: 0 });
    });

    it('should_parse_every_status_and_customer_and_keep_an_unknown_status_as_text', async () => {
      const rows = [...adminAllStatusRows, adminRow(4, { status: 'ON_HOLD' })];
      server.use(adminOrdersHandlers.rows(rows).handler);
      const page = await listAllOrders({ offset: 0 });
      expect(page.items).toEqual(rows);
      expect(new Set(page.items.map((row) => row.customerId)).size).toBe(3);
      expect(page.items[3]?.status).toBe('ON_HOLD');
      expect(page).toMatchObject({ totalCount: 4, hasNextPage: false });
      expect(ordersPageSchema.parse(page)).toEqual(page);
    });
  });

  describe('documented error answers', () => {
    const reads = {
      listMyOrders: () => listMyOrders({ customerId: OWN_CUSTOMER_ID, offset: 0 }),
      listPendingOrderIds: () => listPendingOrderIds(OWN_CUSTOMER_ID),
      getOrderDetail: () => getOrderDetail(orderIds.pending),
      listAllOrders: () => listAllOrders({ offset: 0 }),
    } as const;
    const operations = {
      listMyOrders: 'MyOrders',
      listPendingOrderIds: 'PendingOrders',
      getOrderDetail: 'OrderDetail',
      listAllOrders: 'AdminOrders',
    } as const;
    const handlersFor = {
      MyOrders: myOrdersHandlers.sequence,
      PendingOrders: pendingOrdersHandlers.sequence,
      OrderDetail: orderDetailHandlers.sequence,
      AdminOrders: adminOrdersHandlers.sequence,
    } as const;

    it.each([
      ['BAD_USER_INPUT', { status: 400, code: 'BAD_USER_INPUT', messageKey: 'badRequest' }],
      ['FORBIDDEN', { status: 403, code: 'FORBIDDEN', messageKey: 'forbidden' }],
      [
        'GRAPHQL_VALIDATION_FAILED',
        { status: 400, code: 'GRAPHQL_VALIDATION_FAILED', messageKey: 'badRequest' },
      ],
      [
        'SERVICE_UNAVAILABLE',
        { status: 503, code: 'SERVICE_UNAVAILABLE', messageKey: 'unavailable' },
      ],
    ] as const)('should_map_%s_for_every_read', async (code, expected) => {
      for (const [name, read] of Object.entries(reads)) {
        const operation = operations[name as keyof typeof operations];
        server.use(handlersFor[operation]({ code }).handler);
        expect(await errorOf(read())).toMatchObject(expected);
      }
      expect(getAccessToken()).not.toBeNull();
    });

    it('should_map_a_server_error_with_its_request_id', async () => {
      server.use(orderDetailHandlers.server().handler);
      const error = await errorOf(getOrderDetail(orderIds.pending));
      expect(error).toBeInstanceOf(ApiError);
      expect(error).toMatchObject({ status: 500, requestId: ORDERS_REQUEST_ID });
    });

    it('should_end_the_session_through_the_central_handler_only_for_unauthenticated', async () => {
      server.use(orderDetailHandlers.unauthenticated().handler);
      expect(await errorOf(getOrderDetail(orderIds.pending))).toMatchObject({ status: 401 });
      expect(getAccessToken()).toBeNull();
    });
  });
});
