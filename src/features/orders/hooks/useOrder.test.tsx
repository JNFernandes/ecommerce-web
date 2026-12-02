import { focusManager, type InfiniteData } from '@tanstack/react-query';
import { act, renderHook, waitFor } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { OrdersPage } from '@/shared/api/services/orders';
import {
  confirmedDetail,
  detailAnswer,
  orderDetailHandlers,
  orderIds,
  ordersUrls,
  ORDERS_REQUEST_ID,
  OWN_CUSTOMER_ID,
  pendingDetail,
  pendingSummary,
  variablesOf,
  type RecordingHandler,
} from '@/shared/test/handlers/orders';
import { createTestQueryClient, queryWrapper } from '@/shared/test/render';
import { server } from '@/shared/test/server';
import { resetSession, startTestSession, testAdminProfile } from '@/shared/test/session';
import { ordersKeys } from '../ordersKeys';
import { useOrder } from './useOrder';

function use(handler: RecordingHandler): RecordingHandler {
  server.use(handler.handler);
  return handler;
}

function renderOrder(orderId: string) {
  const client = createTestQueryClient();
  const view = renderHook(() => useOrder(orderId), { wrapper: queryWrapper(client) });
  return { ...view, client };
}

/** Lets a request that should not be sent have the chance to be sent. */
async function settle(): Promise<void> {
  await act(async () => {
    await new Promise((resolve) => {
      setTimeout(resolve, 20);
    });
  });
}

beforeEach(() => {
  startTestSession();
});

afterEach(() => {
  resetSession();
});

describe('useOrder', () => {
  it('should_read_the_order_and_cache_it_under_its_detail_key', async () => {
    const detail = use(orderDetailHandlers.confirmed());
    const { result, client } = renderOrder(orderIds.confirmed);
    expect(result.current.state).toBe('loading');
    await waitFor(() => {
      expect(result.current.state).toBe('order');
    });
    expect(result.current.order).toEqual(confirmedDetail);
    expect(variablesOf(detail.requests[0])).toEqual({ orderId: orderIds.confirmed });
    expect(client.getQueryData(ordersKeys.detail(orderIds.confirmed))).toEqual(confirmedDetail);
  });

  it('should_be_not_found_without_a_request_for_a_malformed_id', async () => {
    const detail = use(orderDetailHandlers.confirmed());
    const { result } = renderOrder('not-a-uuid');
    expect(result.current.state).toBe('notFound');
    await settle();
    expect(detail.requests).toHaveLength(0);
  });

  it.each([
    ['a null answer', 'notFound'],
    ['a bad user input answer', 'badUserInput'],
    ['an order of another customer', 'foreign'],
  ] as const)('should_be_not_found_for_%s', async (_label, scenario) => {
    use(orderDetailHandlers[scenario]());
    const { result } = renderOrder(orderIds.foreign);
    await waitFor(() => {
      expect(result.current.state).toBe('notFound');
    });
    expect(result.current.order).toBeNull();
  });

  it('should_be_not_found_without_a_request_when_the_user_has_no_customer_account', async () => {
    resetSession();
    startTestSession(testAdminProfile);
    const detail = use(orderDetailHandlers.confirmed());
    const { result } = renderOrder(orderIds.confirmed);
    expect(result.current.state).toBe('notFound');
    await settle();
    expect(detail.requests).toHaveLength(0);
  });

  it('should_be_forbidden_for_a_forbidden_answer', async () => {
    use(orderDetailHandlers.forbidden());
    const { result } = renderOrder(orderIds.confirmed);
    await waitFor(() => {
      expect(result.current.state).toBe('forbidden');
    });
  });

  it.each(['server', 'invalid'] as const)(
    'should_be_an_error_for_a_%s_answer',
    async (scenario) => {
      use(orderDetailHandlers[scenario]());
      const { result } = renderOrder(orderIds.confirmed);
      await waitFor(() => {
        expect(result.current.state).toBe('error');
      });
      if (scenario === 'server') expect(result.current.error?.requestId).toBe(ORDERS_REQUEST_ID);
      else expect(result.current.error?.messageKey).toBe('invalidResponse');
    },
  );

  it('should_read_again_on_retry_after_not_found', async () => {
    use(orderDetailHandlers.notFound());
    const { result } = renderOrder(orderIds.confirmed);
    await waitFor(() => {
      expect(result.current.state).toBe('notFound');
    });
    const detail = use(orderDetailHandlers.confirmed());
    act(() => {
      result.current.retry();
    });
    await waitFor(() => {
      expect(result.current.state).toBe('order');
    });
    expect(detail.requests).toHaveLength(1);
  });
});

describe('useOrder live status', () => {
  /** Lets in-flight requests answer: a few real macrotask turns (`setTimeout` is not faked). */
  async function answer(): Promise<void> {
    await act(async () => {
      for (let turn = 0; turn < 10; turn++) {
        await new Promise((resolve) => {
          setTimeout(resolve, 0);
        });
      }
    });
  }

  /** Moves the polling clock (`setInterval` and `Date`) forward, then lets requests answer. */
  async function advance(ms: number): Promise<void> {
    await act(async () => {
      await vi.advanceTimersByTimeAsync(ms);
    });
    await answer();
  }

  beforeEach(() => {
    // Polling runs on `setInterval` and ages on `Date`; requests keep real `setTimeout`.
    vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval', 'Date'] });
  });

  afterEach(() => {
    act(() => {
      focusManager.setFocused(undefined);
    });
    vi.useRealTimers();
  });

  it('should_read_a_pending_order_again_every_3_s_then_back_off', async () => {
    const detail = use(orderDetailHandlers.pending());
    const { result } = renderOrder(orderIds.pending);
    await answer();
    expect(result.current.state).toBe('order');
    expect(result.current.isPolling).toBe(true);
    expect(detail.requests).toHaveLength(1);
    for (let check = 0; check < 10; check++) await advance(3_000);
    expect(detail.requests).toHaveLength(11);
    await advance(3_000);
    expect(detail.requests).toHaveLength(11);
    await advance(3_000);
    expect(detail.requests).toHaveLength(12);
    await advance(12_000);
    expect(detail.requests).toHaveLength(13);
    await advance(15_000);
    expect(detail.requests).toHaveLength(14);
  });

  it('should_stop_reading_once_the_order_is_confirmed', async () => {
    const detail = use(orderDetailHandlers.flipsAfter(1, 'CONFIRMED'));
    const { result } = renderOrder(orderIds.pending);
    await answer();
    await advance(3_000);
    expect(result.current.order?.status).toBe('CONFIRMED');
    expect(result.current.isPolling).toBe(false);
    await advance(60_000);
    expect(detail.requests).toHaveLength(2);
  });

  it('should_not_poll_an_order_that_is_already_decided', async () => {
    const detail = use(orderDetailHandlers.cancelled());
    const { result } = renderOrder(orderIds.cancelled);
    await answer();
    expect(result.current.isPolling).toBe(false);
    await advance(60_000);
    expect(detail.requests).toHaveLength(1);
  });

  it('should_write_each_answer_into_the_cached_list_row', async () => {
    use(orderDetailHandlers.flipsAfter(1, 'CONFIRMED'));
    const { client } = renderOrderWithList();
    await answer();
    await advance(3_000);
    const list = client.getQueryData<InfiniteData<OrdersPage, number>>(
      ordersKeys.list(OWN_CUSTOMER_ID, 'all'),
    );
    expect(list?.pages[0]?.items[0]).toMatchObject({
      orderId: orderIds.pending,
      status: 'CONFIRMED',
    });
  });

  it('should_not_read_while_the_tab_is_hidden_and_read_at_once_when_it_is_visible', async () => {
    const detail = use(orderDetailHandlers.pending());
    const { result } = renderOrder(orderIds.pending);
    await answer();
    act(() => {
      focusManager.setFocused(false);
    });
    expect(result.current.isPolling).toBe(false);
    await advance(30_000);
    expect(detail.requests).toHaveLength(1);
    act(() => {
      focusManager.setFocused(true);
    });
    await answer();
    expect(detail.requests).toHaveLength(2);
    expect(result.current.isPolling).toBe(true);
  });

  it('should_stop_and_keep_the_order_with_a_check_error_when_a_read_fails', async () => {
    const detail = use(orderDetailHandlers.sequence(detailAnswer(pendingDetail), { status: 500 }));
    const { result } = renderOrder(orderIds.pending);
    await answer();
    await advance(3_000);
    expect(detail.requests).toHaveLength(2);
    expect(result.current.state).toBe('order');
    expect(result.current.order?.status).toBe('PENDING');
    expect(result.current.checkError?.requestId).toBe(ORDERS_REQUEST_ID);
    expect(result.current.isPolling).toBe(false);
    await advance(60_000);
    expect(detail.requests).toHaveLength(2);
  });

  it('should_abort_the_read_in_flight_when_unmounted', async () => {
    let aborted = false;
    let reads = 0;
    server.use(
      http.post(ordersUrls.graphql, async ({ request }) => {
        reads += 1;
        if (reads === 1) return HttpResponse.json(detailAnswer(pendingDetail));
        await new Promise<void>((resolve) => {
          request.signal.addEventListener('abort', () => {
            aborted = true;
            resolve();
          });
        });
        return HttpResponse.json({});
      }),
    );
    const { unmount } = renderOrder(orderIds.pending);
    await answer();
    await advance(3_000);
    expect(reads).toBe(2);
    unmount();
    await answer();
    expect(aborted).toBe(true);
  });
});

/** `useOrder` with the customer's list already cached, as after visiting the list. */
function renderOrderWithList() {
  const client = createTestQueryClient();
  client.setQueryData(ordersKeys.list(OWN_CUSTOMER_ID, 'all'), {
    pages: [{ items: [pendingSummary], totalCount: 1, hasNextPage: false }],
    pageParams: [0],
  });
  const view = renderHook(() => useOrder(orderIds.pending), { wrapper: queryWrapper(client) });
  return { ...view, client };
}
