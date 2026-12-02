import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { getAccessToken } from '@/shared/store/session';
import {
  orderQueryHandlers,
  ORDERS_REQUEST_ID,
  PLACED_ORDER_ID,
  placeOrderHandlers,
  type PlaceOrderScenario,
  untilRecorded,
} from '@/shared/test/handlers/orders';
import { server } from '@/shared/test/server';
import { resetSession, startTestSession } from '@/shared/test/session';
import { ApiError, type ApiMessageKey } from '../errors';
import { setSessionNavigator } from '../unauthorized';
import { getOrder, isMalformedOrderIdError, placeOrder, PLACE_ORDER_TIMEOUT_MS } from './orders';

const items = [{ productId: 'SKU-001', quantity: 2, unitPrice: 19.99 }];

let navigate: ReturnType<typeof vi.fn<(to: string) => Promise<void>>>;

beforeEach(() => {
  navigate = vi.fn<(to: string) => Promise<void>>(() => Promise.resolve());
  setSessionNavigator(navigate);
  startTestSession();
});

afterEach(() => {
  vi.useRealTimers();
  resetSession();
});

async function failure(promise: Promise<unknown>): Promise<ApiError> {
  try {
    await promise;
  } catch (error) {
    if (error instanceof ApiError) return error;
    throw error;
  }
  throw new Error('expected the request to fail');
}

describe('placeOrder', () => {
  it.each<[PlaceOrderScenario, ApiMessageKey, number]>([
    ['badRequest', 'badRequest', 400],
    ['forbidden', 'forbidden', 403],
    ['customerNotFound', 'notFound', 404],
    ['tooLarge', 'tooLarge', 413],
    ['rateLimited', 'rateLimited', 429],
    ['unavailable', 'unavailable', 503],
    ['server', 'server', 500],
    ['invalidCreated', 'invalidResponse', 200],
    ['networkError', 'network', 0],
  ])('should_map_the_%s_answer_to_%s', async (scenario, messageKey, status) => {
    const answer = placeOrderHandlers[scenario]();
    server.use(answer.handler);
    const error = await failure(placeOrder(items));
    expect(error).toMatchObject({ messageKey, status });
    expect(answer.requests).toHaveLength(1);
  });

  it('should_carry_the_request_id_of_a_failure', async () => {
    server.use(placeOrderHandlers.server().handler);
    const error = await failure(placeOrder(items));
    expect(error.requestId).toBe(ORDERS_REQUEST_ID);
  });

  it('should_never_retry_a_server_error_or_a_network_error', async () => {
    for (const scenario of ['server', 'unavailable', 'networkError'] as const) {
      const answer = placeOrderHandlers[scenario]();
      server.use(answer.handler);
      await failure(placeOrder(items));
      expect(answer.requests).toHaveLength(1);
    }
  });

  it('should_give_up_after_20_seconds_without_retrying', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    const answer = placeOrderHandlers.never();
    server.use(answer.handler);
    let settled = false;
    const pending = failure(placeOrder(items)).finally(() => {
      settled = true;
    });

    await untilRecorded(answer.requests);
    expect(answer.requests).toHaveLength(1);
    await vi.advanceTimersByTimeAsync(PLACE_ORDER_TIMEOUT_MS - 1);
    expect(settled).toBe(false);
    await vi.advanceTimersByTimeAsync(1);

    await expect(pending).resolves.toMatchObject({ messageKey: 'timeout', status: 0 });
    await vi.advanceTimersByTimeAsync(60_000);
    expect(answer.requests).toHaveLength(1);
  });

  it('should_reject_as_aborted_when_the_signal_aborts', async () => {
    server.use(placeOrderHandlers.never().handler);
    const controller = new AbortController();
    const pending = failure(placeOrder(items, { signal: controller.signal }));
    controller.abort();
    await expect(pending).resolves.toMatchObject({ messageKey: 'aborted' });
  });

  it('should_end_the_session_through_the_central_handler_on_401', async () => {
    server.use(placeOrderHandlers.unauthorized().handler);
    const error = await failure(placeOrder(items));
    expect(error).toMatchObject({ messageKey: 'unauthorized', status: 401 });
    expect(getAccessToken()).toBeNull();
    expect(navigate).toHaveBeenCalledTimes(1);
  });
});

describe('getOrder', () => {
  it('should_send_the_order_id_only_as_a_variable', async () => {
    const answer = orderQueryHandlers.pending();
    server.use(answer.handler);
    await getOrder(PLACED_ORDER_ID);
    const body = answer.requests[0]?.body as { query: string; variables: unknown };
    expect(body.variables).toEqual({ orderId: PLACED_ORDER_ID });
    expect(body.query).not.toContain(PLACED_ORDER_ID);
    expect(body.query).toContain('query PlacedOrder($orderId: ID!)');
  });

  it('should_resolve_null_when_the_order_is_not_projected_yet', async () => {
    server.use(orderQueryHandlers.notProjected().handler);
    await expect(getOrder(PLACED_ORDER_ID)).resolves.toBeNull();
  });

  it('should_reject_a_malformed_id_with_an_error_the_screen_can_tell_apart', async () => {
    server.use(orderQueryHandlers.badUserInput().handler);
    const error = await failure(getOrder('not-a-uuid'));
    expect(isMalformedOrderIdError(error)).toBe(true);
    expect(
      isMalformedOrderIdError(new ApiError({ status: 500, code: 'X', messageKey: 'server' })),
    ).toBe(false);
    expect(isMalformedOrderIdError(new Error('x'))).toBe(false);
  });

  it('should_end_the_session_through_the_central_handler_when_unauthenticated', async () => {
    server.use(orderQueryHandlers.unauthenticated().handler);
    const error = await failure(getOrder(PLACED_ORDER_ID));
    expect(error).toMatchObject({ messageKey: 'unauthorized' });
    expect(getAccessToken()).toBeNull();
    expect(navigate).toHaveBeenCalledTimes(1);
  });
});
