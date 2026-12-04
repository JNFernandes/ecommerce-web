import { focusManager } from '@tanstack/react-query';
import { act, renderHook, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { OrderStatusFilter } from '@/shared/api/services/orders';
import {
  adminAllStatusRows,
  adminOrdersAnswer,
  adminOrdersHandlers,
  adminRow,
  ADMIN_CUSTOMER_IDS,
} from '@/shared/test/handlers/admin';
import { variablesOf, type RecordingHandler } from '@/shared/test/handlers/orders';
import { createTestQueryClient, queryWrapper } from '@/shared/test/render';
import { server } from '@/shared/test/server';
import { resetSession, startTestSession, testAdminProfile } from '@/shared/test/session';
import { adminKeys } from '../adminKeys';
import { useAdminOrders } from './useAdminOrders';

function use(handler: RecordingHandler): RecordingHandler {
  server.use(handler.handler);
  return handler;
}

function renderOrders(status?: OrderStatusFilter) {
  const client = createTestQueryClient();
  const view = renderHook(
    ({ current }: { current: OrderStatusFilter | undefined }) => useAdminOrders(current),
    { initialProps: { current: status }, wrapper: queryWrapper(client) },
  );
  return { ...view, client };
}

const rowsOf = (n: number, from = 1) => Array.from({ length: n }, (_, i) => adminRow(from + i));

beforeEach(() => {
  startTestSession(testAdminProfile);
});

afterEach(() => {
  resetSession();
});

describe('useAdminOrders', () => {
  it('should_list_orders_from_every_customer_newest_first', async () => {
    const list = use(adminOrdersHandlers.paged(3));
    const { result } = renderOrders();
    expect(result.current.state).toBe('loading');
    await waitFor(() => {
      expect(result.current.state).toBe('success');
    });
    expect(result.current.rows.map((row) => row.orderId)).toEqual(
      rowsOf(3).map((row) => row.orderId),
    );
    expect(new Set(result.current.rows.map((row) => row.customerId))).toEqual(
      new Set(ADMIN_CUSTOMER_IDS),
    );
    expect(variablesOf(list.requests[0])).toStrictEqual({ limit: 20, offset: 0 });
  });

  it('should_send_the_status_filter_to_the_service_and_keep_it_in_the_address', async () => {
    const list = use(adminOrdersHandlers.allStatuses());
    const { result, client } = renderOrders('CANCELLED');
    await waitFor(() => {
      expect(result.current.state).toBe('success');
    });
    expect(variablesOf(list.requests[0])).toStrictEqual({
      status: 'CANCELLED',
      limit: 20,
      offset: 0,
    });
    expect(result.current.rows.map((row) => row.status)).toEqual(['CANCELLED']);
    expect(client.getQueryData(adminKeys.orders('CANCELLED'))).toBeDefined();
  });

  it('should_load_more_from_the_number_of_rows_received', async () => {
    const list = use(adminOrdersHandlers.paged(45));
    const { result } = renderOrders();
    await waitFor(() => {
      expect(result.current.rows).toHaveLength(20);
    });
    expect(result.current.totalCount).toBe(45);
    expect(result.current.hasNextPage).toBe(true);
    expect(result.current.firstNewRowId).toBeNull();
    act(() => {
      result.current.loadMore();
    });
    await waitFor(() => {
      expect(result.current.rows).toHaveLength(40);
    });
    expect(variablesOf(list.requests[1])).toMatchObject({ offset: 20 });
    expect(result.current.firstNewRowId).toBe(adminRow(21).orderId);
    act(() => {
      result.current.loadMore();
    });
    await waitFor(() => {
      expect(result.current.rows).toHaveLength(45);
    });
    expect(result.current.hasNextPage).toBe(false);
    expect(result.current.firstNewRowId).toBe(adminRow(41).orderId);
  });

  it('should_show_an_order_repeated_across_pages_once', async () => {
    use(
      adminOrdersHandlers.sequence(
        adminOrdersAnswer(rowsOf(20), { totalCount: 22, hasNextPage: true }),
        adminOrdersAnswer([adminRow(20), adminRow(21)], { totalCount: 23 }),
      ),
    );
    const { result } = renderOrders();
    await waitFor(() => {
      expect(result.current.rows).toHaveLength(20);
    });
    act(() => {
      result.current.loadMore();
    });
    await waitFor(() => {
      expect(result.current.rows).toHaveLength(21);
    });
    expect(result.current.totalCount).toBe(23);
    expect(result.current.firstNewRowId).toBe(adminRow(21).orderId);
  });

  it('should_keep_the_rows_when_load_more_fails_and_recover_on_retry', async () => {
    use(
      adminOrdersHandlers.sequence(
        adminOrdersAnswer(rowsOf(20), { totalCount: 21, hasNextPage: true }),
        { code: 'INTERNAL_SERVER_ERROR' },
        adminOrdersAnswer([adminRow(21)], { totalCount: 21 }),
      ),
    );
    const { result } = renderOrders();
    await waitFor(() => {
      expect(result.current.rows).toHaveLength(20);
    });
    act(() => {
      result.current.loadMore();
    });
    await waitFor(() => {
      expect(result.current.nextPageError).toEqual({ kind: 'failed' });
    });
    expect(result.current.state).toBe('success');
    expect(result.current.rows).toHaveLength(20);
    act(() => {
      result.current.retryNextPage();
    });
    await waitFor(() => {
      expect(result.current.rows).toHaveLength(21);
    });
    expect(result.current.nextPageError).toBeNull();
  });

  it('should_stop_the_outdated_request_when_the_filter_changes', async () => {
    use(adminOrdersHandlers.never());
    const { result, rerender, client } = renderOrders();
    await waitFor(() => {
      expect(client.getQueryState(adminKeys.orders())?.fetchStatus).toBe('fetching');
    });
    use(adminOrdersHandlers.allStatuses());
    rerender({ current: 'PENDING' });
    await waitFor(() => {
      expect(result.current.state).toBe('success');
    });
    expect(client.getQueryState(adminKeys.orders())?.fetchStatus).toBe('idle');
  });

  it('should_announce_the_count_after_a_filter_change_and_after_load_more', async () => {
    use(adminOrdersHandlers.paged(45));
    const { result, rerender } = renderOrders();
    await waitFor(() => {
      expect(result.current.state).toBe('success');
    });
    expect(result.current.announcement).toBe('');
    act(() => {
      result.current.loadMore();
    });
    await waitFor(() => {
      expect(result.current.announcement).toBe('Showing 40 of 45 orders');
    });
    rerender({ current: 'CANCELLED' });
    await waitFor(() => {
      expect(result.current.announcement).toBe('Showing 15 of 15 orders');
    });
  });

  it('should_be_empty_without_orders', async () => {
    use(adminOrdersHandlers.empty());
    const { result } = renderOrders();
    await waitFor(() => {
      expect(result.current.state).toBe('empty');
    });
    expect(result.current.rows).toEqual([]);
    expect(result.current.hasNextPage).toBe(false);
  });

  it('should_be_forbidden_without_rows_and_without_a_retry', async () => {
    const list = use(adminOrdersHandlers.forbidden());
    const { result } = renderOrders();
    await waitFor(() => {
      expect(result.current.state).toBe('forbidden');
    });
    expect(result.current.failure).toEqual({ kind: 'forbidden' });
    expect(result.current.rows).toEqual([]);
    expect(list.requests).toHaveLength(1);
  });

  it('should_not_show_earlier_rows_after_a_forbidden_answer', async () => {
    use(
      adminOrdersHandlers.sequence(
        adminOrdersAnswer(rowsOf(20), { totalCount: 21, hasNextPage: true }),
        { code: 'FORBIDDEN' },
      ),
    );
    const { result } = renderOrders();
    await waitFor(() => {
      expect(result.current.rows).toHaveLength(20);
    });
    act(() => {
      result.current.loadMore();
    });
    await waitFor(() => {
      expect(result.current.state).toBe('forbidden');
    });
    expect(result.current.rows).toEqual([]);
    expect(result.current.totalCount).toBe(0);
    expect(result.current.nextPageError).toBeNull();
  });

  it('should_map_an_unavailable_service_to_unavailable', async () => {
    use(adminOrdersHandlers.serviceUnavailable());
    const { result } = renderOrders();
    await waitFor(() => {
      expect(result.current.state).toBe('error');
    });
    expect(result.current.failure).toEqual({ kind: 'unavailable' });
  });

  it('should_read_again_on_retry', async () => {
    use(adminOrdersHandlers.sequence({ invalid: true }, adminOrdersAnswer(adminAllStatusRows, {})));
    const { result } = renderOrders();
    await waitFor(() => {
      expect(result.current.failure).toEqual({ kind: 'failed' });
    });
    act(() => {
      result.current.retry();
    });
    await waitFor(() => {
      expect(result.current.state).toBe('success');
    });
    expect(result.current.failure).toBeNull();
  });
});

describe('useAdminOrders live status', () => {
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

  const pending = adminRow(1, { status: 'PENDING' });

  it('should_read_the_pages_again_while_a_row_is_pending', async () => {
    const list = use(adminOrdersHandlers.rows([pending, adminRow(2)]));
    const { result } = renderOrders();
    await answer();
    expect(result.current.state).toBe('success');
    expect(result.current.isPolling).toBe(true);
    expect(list.requests).toHaveLength(1);
    await advance(3_000);
    expect(list.requests).toHaveLength(2);
    await advance(3_000);
    expect(list.requests).toHaveLength(3);
  });

  it('should_pause_while_the_tab_is_hidden', async () => {
    const list = use(adminOrdersHandlers.rows([pending]));
    const { result } = renderOrders();
    await answer();
    act(() => {
      focusManager.setFocused(false);
    });
    expect(result.current.isPolling).toBe(false);
    await advance(30_000);
    expect(list.requests).toHaveLength(1);
  });

  it('should_not_read_again_without_pending_rows', async () => {
    const list = use(adminOrdersHandlers.paged(3));
    const { result } = renderOrders();
    await answer();
    expect(result.current.isPolling).toBe(false);
    await advance(60_000);
    expect(list.requests).toHaveLength(1);
  });

  it('should_announce_a_status_change_and_stop_reading', async () => {
    const list = use(
      adminOrdersHandlers.sequence(
        adminOrdersAnswer([pending]),
        adminOrdersAnswer([{ ...pending, status: 'CONFIRMED' }]),
      ),
    );
    const { result } = renderOrders();
    await answer();
    await advance(3_000);
    expect(result.current.rows[0]?.status).toBe('CONFIRMED');
    expect(result.current.announcement).toBe('Order 00000001 is now confirmed');
    expect(result.current.isPolling).toBe(false);
    await advance(60_000);
    expect(list.requests).toHaveLength(2);
  });
});
