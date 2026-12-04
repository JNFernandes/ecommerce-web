import { focusManager } from '@tanstack/react-query';
import { act, renderHook, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  cancelledDetail,
  confirmedDetail,
  detailAnswer,
  orderDetailHandlers,
  orderIds,
  pendingDetail,
  variablesOf,
  type RecordingHandler,
} from '@/shared/test/handlers/orders';
import { createTestQueryClient, queryWrapper } from '@/shared/test/render';
import { server } from '@/shared/test/server';
import { resetSession, startTestSession, testAdminProfile } from '@/shared/test/session';
import { adminKeys } from '../adminKeys';
import { useAdminOrder } from './useAdminOrder';

function use(handler: RecordingHandler): RecordingHandler {
  server.use(handler.handler);
  return handler;
}

function renderOrder(orderId: string) {
  const client = createTestQueryClient();
  const view = renderHook(() => useAdminOrder(orderId), { wrapper: queryWrapper(client) });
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
  startTestSession(testAdminProfile);
});

afterEach(() => {
  resetSession();
});

describe('useAdminOrder', () => {
  it('should_read_any_customers_order_under_the_admin_key', async () => {
    const detail = use(orderDetailHandlers.confirmed());
    const { result, client } = renderOrder(orderIds.confirmed);
    expect(result.current.state).toBe('loading');
    await waitFor(() => {
      expect(result.current.state).toBe('order');
    });
    expect(result.current.order).toEqual(confirmedDetail);
    expect(variablesOf(detail.requests[0])).toStrictEqual({ orderId: orderIds.confirmed });
    expect(client.getQueryData(adminKeys.order(orderIds.confirmed))).toEqual(confirmedDetail);
    expect(result.current.failure).toBeNull();
  });

  it('should_build_the_timeline_without_a_refund_step', async () => {
    use(orderDetailHandlers.cancelled());
    const { result } = renderOrder(orderIds.cancelled);
    await waitFor(() => {
      expect(result.current.state).toBe('order');
    });
    expect(result.current.order).toEqual(cancelledDetail);
    expect(result.current.timeline.map((step) => step.title)).toEqual([
      'Order placed',
      'Cancelled',
    ]);
  });

  it('should_be_not_found_for_a_malformed_id_without_a_request', async () => {
    const detail = use(orderDetailHandlers.confirmed());
    const { result } = renderOrder('not-a-uuid');
    await settle();
    expect(result.current.state).toBe('notFound');
    expect(detail.requests).toHaveLength(0);
  });

  it.each([
    ['an unknown order', () => orderDetailHandlers.notFound()],
    ['an id Orders refuses', () => orderDetailHandlers.badUserInput()],
  ])('should_be_not_found_for_%s', async (_label, handler) => {
    use(handler());
    const { result } = renderOrder(orderIds.missing);
    await waitFor(() => {
      expect(result.current.state).toBe('notFound');
    });
    expect(result.current.order).toBeNull();
    expect(result.current.failure).toBeNull();
  });

  it('should_be_forbidden_without_the_order_even_after_it_was_shown', async () => {
    use(orderDetailHandlers.sequence(detailAnswer(confirmedDetail), { code: 'FORBIDDEN' }));
    const { result } = renderOrder(orderIds.confirmed);
    await waitFor(() => {
      expect(result.current.state).toBe('order');
    });
    act(() => {
      result.current.retry();
    });
    await waitFor(() => {
      expect(result.current.state).toBe('forbidden');
    });
    expect(result.current.order).toBeNull();
    expect(result.current.timeline).toEqual([]);
    expect(result.current.failure).toEqual({ kind: 'forbidden' });
  });

  it('should_map_errors_to_a_failure_and_read_again_on_retry', async () => {
    use(orderDetailHandlers.sequence({ invalid: true }, detailAnswer(confirmedDetail)));
    const { result } = renderOrder(orderIds.confirmed);
    await waitFor(() => {
      expect(result.current.state).toBe('error');
    });
    expect(result.current.failure).toEqual({ kind: 'failed' });
    act(() => {
      result.current.retry();
    });
    await waitFor(() => {
      expect(result.current.state).toBe('order');
    });
  });
});

describe('useAdminOrder live status', () => {
  async function answer(): Promise<void> {
    await act(async () => {
      for (let turn = 0; turn < 10; turn++) {
        await new Promise((resolve) => {
          setTimeout(resolve, 0);
        });
      }
    });
  }

  async function advance(ms: number): Promise<void> {
    await act(async () => {
      await vi.advanceTimersByTimeAsync(ms);
    });
    await answer();
  }

  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval', 'Date'] });
  });

  afterEach(() => {
    act(() => {
      focusManager.setFocused(undefined);
    });
    vi.useRealTimers();
  });

  it('should_read_a_pending_order_again_and_announce_its_change', async () => {
    const detail = use(orderDetailHandlers.flipsAfter(1, 'CONFIRMED'));
    const { result } = renderOrder(orderIds.pending);
    await answer();
    expect(result.current.order).toEqual(pendingDetail);
    expect(result.current.isPolling).toBe(true);
    expect(result.current.announcement).toBe('');
    await advance(3_000);
    expect(result.current.order?.status).toBe('CONFIRMED');
    expect(result.current.announcement).toBe('Order AAAAAAAA is now confirmed');
    expect(result.current.isPolling).toBe(false);
    await advance(60_000);
    expect(detail.requests).toHaveLength(2);
  });

  it('should_not_read_a_decided_order_again', async () => {
    const detail = use(orderDetailHandlers.confirmed());
    const { result } = renderOrder(orderIds.confirmed);
    await answer();
    expect(result.current.isPolling).toBe(false);
    await advance(60_000);
    expect(detail.requests).toHaveLength(1);
  });
});
