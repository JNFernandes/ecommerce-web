import { act, renderHook, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  FOREIGN_CUSTOMER_ID,
  mixedSummaries,
  myOrdersHandlers,
  ordersAnswer,
  ORDERS_REQUEST_ID,
  OWN_CUSTOMER_ID,
  summaryRow,
  variablesOf,
  type RecordingHandler,
} from '@/shared/test/handlers/orders';
import { createTestQueryClient, queryWrapper } from '@/shared/test/render';
import { server } from '@/shared/test/server';
import { resetSession, startTestSession, testAdminProfile } from '@/shared/test/session';
import { ordersKeys } from '../ordersKeys';
import type { OrdersTab } from '../lib/tabs';
import { useOrdersList } from './useOrdersList';

function use(handler: RecordingHandler): RecordingHandler {
  server.use(handler.handler);
  return handler;
}

function renderList(tab: OrdersTab = 'all') {
  const client = createTestQueryClient();
  const view = renderHook(({ current }: { current: OrdersTab }) => useOrdersList(current), {
    initialProps: { current: tab },
    wrapper: queryWrapper(client),
  });
  return { ...view, client };
}

beforeEach(() => {
  startTestSession();
});

afterEach(() => {
  resetSession();
});

describe('useOrdersList', () => {
  it('should_send_the_session_customer_and_the_first_page_as_variables', async () => {
    const list = use(myOrdersHandlers.mixed());
    const { result } = renderList();
    expect(result.current.state).toBe('loading');
    await waitFor(() => {
      expect(result.current.state).toBe('success');
    });
    expect(variablesOf(list.requests[0])).toStrictEqual({
      customerId: OWN_CUSTOMER_ID,
      limit: 20,
      offset: 0,
    });
    expect(result.current.rows.map((row) => row.orderId)).toEqual(
      mixedSummaries.map((row) => row.orderId),
    );
  });

  it('should_send_the_status_of_the_tab', async () => {
    const list = use(myOrdersHandlers.mixed());
    const { result } = renderList('cancelled');
    await waitFor(() => {
      expect(result.current.state).toBe('success');
    });
    expect(variablesOf(list.requests[0])).toMatchObject({ status: 'CANCELLED' });
    expect(result.current.rows.map((row) => row.status)).toEqual(['CANCELLED']);
  });

  it('should_key_the_query_by_customer_and_tab', async () => {
    use(myOrdersHandlers.mixed());
    const { result, client } = renderList('active');
    await waitFor(() => {
      expect(result.current.state).toBe('success');
    });
    expect(client.getQueryData(ordersKeys.list(OWN_CUSTOMER_ID, 'active'))).toBeDefined();
  });

  it('should_drop_an_order_of_another_customer', async () => {
    use(myOrdersHandlers.adminPage());
    const { result } = renderList();
    await waitFor(() => {
      expect(result.current.state).toBe('success');
    });
    expect(result.current.rows.map((row) => row.customerId)).toEqual([OWN_CUSTOMER_ID]);
  });

  it('should_be_empty_when_only_foreign_orders_arrive', async () => {
    use(myOrdersHandlers.page([summaryRow(1, { customerId: FOREIGN_CUSTOMER_ID })]));
    const { result } = renderList();
    await waitFor(() => {
      expect(result.current.state).toBe('empty');
    });
  });

  it('should_load_more_without_duplicating_a_repeated_order', async () => {
    const list = use(myOrdersHandlers.shiftedSecondPage());
    const { result } = renderList();
    await waitFor(() => {
      expect(result.current.hasNextPage).toBe(true);
    });
    expect(result.current.rows).toHaveLength(20);
    expect(result.current.firstNewRowId).toBeNull();
    act(() => {
      result.current.loadMore();
    });
    await waitFor(() => {
      expect(result.current.rows).toHaveLength(21);
    });
    expect(variablesOf(list.requests[1])).toMatchObject({ offset: 20 });
    expect(result.current.hasNextPage).toBe(false);
    expect(new Set(result.current.rows.map((row) => row.orderId)).size).toBe(21);
    expect(result.current.firstNewRowId).toBe(summaryRow(21).orderId);
  });

  it('should_count_the_next_offset_from_the_rows_received_before_filtering', async () => {
    const first = [
      ...Array.from({ length: 19 }, (_, i) => summaryRow(i + 1)),
      summaryRow(20, { customerId: FOREIGN_CUSTOMER_ID }),
    ];
    const list = use(
      myOrdersHandlers.sequence(ordersAnswer(first, true), ordersAnswer([summaryRow(21)])),
    );
    const { result } = renderList();
    await waitFor(() => {
      expect(result.current.rows).toHaveLength(19);
    });
    act(() => {
      result.current.loadMore();
    });
    await waitFor(() => {
      expect(result.current.rows).toHaveLength(20);
    });
    expect(variablesOf(list.requests[1])).toMatchObject({ offset: 20 });
    expect(result.current.firstNewRowId).toBe(summaryRow(21).orderId);
  });

  it('should_not_offer_more_pages_after_the_last_one', async () => {
    use(myOrdersHandlers.mixed());
    const { result } = renderList();
    await waitFor(() => {
      expect(result.current.state).toBe('success');
    });
    expect(result.current.hasNextPage).toBe(false);
  });

  it('should_send_nothing_and_be_empty_without_a_customer_account', async () => {
    resetSession();
    startTestSession(testAdminProfile);
    const list = use(myOrdersHandlers.mixed());
    const { result } = renderList();
    expect(result.current.state).toBe('empty');
    expect(result.current.rows).toEqual([]);
    await new Promise((resolve) => {
      setTimeout(resolve, 20);
    });
    expect(list.requests).toHaveLength(0);
  });

  it('should_expose_a_failed_first_load_with_its_reference_and_retry', async () => {
    use(myOrdersHandlers.server());
    const { result } = renderList();
    await waitFor(() => {
      expect(result.current.state).toBe('error');
    });
    expect(result.current.error?.requestId).toBe(ORDERS_REQUEST_ID);
    expect(result.current.isForbidden).toBe(false);
    use(myOrdersHandlers.mixed());
    act(() => {
      result.current.retry();
    });
    await waitFor(() => {
      expect(result.current.state).toBe('success');
    });
  });

  it('should_flag_a_forbidden_answer', async () => {
    use(myOrdersHandlers.forbidden());
    const { result } = renderList();
    await waitFor(() => {
      expect(result.current.state).toBe('error');
    });
    expect(result.current.isForbidden).toBe(true);
  });

  it('should_keep_the_rows_when_a_later_page_fails_and_retry_it', async () => {
    use(myOrdersHandlers.secondPageFails());
    const { result } = renderList();
    await waitFor(() => {
      expect(result.current.hasNextPage).toBe(true);
    });
    act(() => {
      result.current.loadMore();
    });
    await waitFor(() => {
      expect(result.current.nextPageError).not.toBeNull();
    });
    expect(result.current.state).toBe('success');
    expect(result.current.rows).toHaveLength(20);
    use(myOrdersHandlers.twoPages());
    act(() => {
      result.current.retryNextPage();
    });
    await waitFor(() => {
      expect(result.current.rows).toHaveLength(22);
    });
    expect(result.current.nextPageError).toBeNull();
  });
});
