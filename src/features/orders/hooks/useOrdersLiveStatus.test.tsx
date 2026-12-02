import { focusManager } from '@tanstack/react-query';
import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  confirmedSummary,
  decided,
  myOrdersHandlers,
  orderDetailHandlers,
  orderIds,
  ORDERS_REQUEST_ID,
  pendingAnswer,
  pendingDetail,
  pendingOrdersHandlers,
  pendingSummary,
  summaryRow,
  type OrderSummaryFixture,
  type RecordingHandler,
} from '@/shared/test/handlers/orders';
import { createTestQueryClient, queryWrapper } from '@/shared/test/render';
import { server } from '@/shared/test/server';
import { resetSession, startTestSession } from '@/shared/test/session';
import type { OrdersTab } from '../lib/tabs';
import { useOrdersList } from './useOrdersList';
import { useOrdersLiveStatus } from './useOrdersLiveStatus';

const A = orderIds.pending;
const B = orderIds.missing;
const pendingB: OrderSummaryFixture = { ...pendingSummary, orderId: B };

function use(handler: RecordingHandler): RecordingHandler {
  server.use(handler.handler);
  return handler;
}

/** The list of one tab with live status on its rows, as the Orders page wires them. */
function renderLive(tab: OrdersTab = 'all') {
  const client = createTestQueryClient();
  const view = renderHook(
    () => {
      const list = useOrdersList(tab);
      const live = useOrdersLiveStatus(list.rows);
      return { list, live };
    },
    { wrapper: queryWrapper(client) },
  );
  return { ...view, client };
}

/** Lets in-flight requests answer: a few real macrotask turns (`setTimeout` is not faked). */
async function settle(): Promise<void> {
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
  await settle();
}

/** Ten 3 s checks, one step at a time so each answer arrives before the next. */
async function tenFastChecks(): Promise<void> {
  for (let check = 0; check < 10; check++) await advance(3_000);
}

beforeEach(() => {
  // Polling runs on `setInterval` and ages on `Date`; requests keep real `setTimeout`.
  vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval', 'Date'] });
  startTestSession();
});

afterEach(() => {
  act(() => {
    focusManager.setFocused(undefined);
  });
  vi.useRealTimers();
  resetSession();
});

describe('useOrdersLiveStatus', () => {
  it('should_not_watch_when_no_visible_row_is_pending', async () => {
    use(myOrdersHandlers.page([confirmedSummary]));
    const watch = use(pendingOrdersHandlers.ids([]));
    const { result } = renderLive();
    await settle();
    expect(result.current.list.rows).toHaveLength(1);
    await advance(30_000);
    expect(watch.requests).toHaveLength(0);
    expect(result.current.live.isPolling).toBe(false);
  });

  it('should_not_watch_an_unknown_status', async () => {
    use(myOrdersHandlers.page([{ ...confirmedSummary, status: 'ON_HOLD' }]));
    const watch = use(pendingOrdersHandlers.ids([]));
    const { result } = renderLive();
    await settle();
    await advance(30_000);
    expect(watch.requests).toHaveLength(0);
    expect(result.current.live.isPolling).toBe(false);
  });

  it('should_send_one_watch_request_per_check_whatever_the_number_of_pending_rows', async () => {
    const rows = [pendingSummary, pendingB, summaryRow(3, { status: 'PENDING' })];
    use(myOrdersHandlers.page(rows));
    const watch = use(pendingOrdersHandlers.ids(rows.map((row) => row.orderId)));
    const detail = use(orderDetailHandlers.pending());
    const { result } = renderLive();
    await settle();
    expect(result.current.live.isPolling).toBe(true);
    expect(watch.requests).toHaveLength(1);
    await advance(3_000);
    expect(watch.requests).toHaveLength(2);
    await advance(3_000);
    expect(watch.requests).toHaveLength(3);
    // Orders that are still pending are never read one by one.
    expect(detail.requests).toHaveLength(0);
  });

  it('should_read_a_changed_order_once_and_patch_its_row_in_place', async () => {
    use(myOrdersHandlers.page([pendingSummary, pendingB]));
    const watch = use(pendingOrdersHandlers.thenWithout([A, B], 1, [B]));
    const detail = use(orderDetailHandlers.byId([decided(pendingDetail, 'CONFIRMED')]));
    const { result } = renderLive('active');
    await settle();
    expect(result.current.list.rows.map((row) => row.status)).toEqual(['PENDING', 'PENDING']);

    await advance(3_000);
    expect(watch.requests).toHaveLength(2);
    expect(detail.requests).toHaveLength(1);
    // The row keeps its place on the Active tab with its new status.
    expect(result.current.list.rows.map((row) => [row.orderId, row.status])).toEqual([
      [A, 'CONFIRMED'],
      [B, 'PENDING'],
    ]);
    await advance(3_000);
    expect(detail.requests).toHaveLength(1);
  });

  it('should_stop_watching_once_no_visible_row_is_pending', async () => {
    use(myOrdersHandlers.page([pendingSummary]));
    const watch = use(pendingOrdersHandlers.thenWithout([A], 1, []));
    use(orderDetailHandlers.byId([decided(pendingDetail, 'CANCELLED')]));
    const { result } = renderLive();
    await settle();
    await advance(3_000);
    expect(result.current.list.rows[0]?.status).toBe('CANCELLED');
    expect(result.current.live.isPolling).toBe(false);
    const sent = watch.requests.length;
    await advance(60_000);
    expect(watch.requests).toHaveLength(sent);
  });

  it('should_check_every_3_s_then_back_off_to_15_s', async () => {
    use(myOrdersHandlers.page([pendingSummary]));
    const watch = use(pendingOrdersHandlers.ids([A]));
    renderLive();
    await settle();
    expect(watch.requests).toHaveLength(1);
    await tenFastChecks();
    expect(watch.requests).toHaveLength(11);
    await advance(3_000);
    expect(watch.requests).toHaveLength(11);
    await advance(3_000);
    expect(watch.requests).toHaveLength(12);
    await advance(12_000);
    expect(watch.requests).toHaveLength(13);
    await advance(12_000);
    expect(watch.requests).toHaveLength(13);
    await advance(3_000);
    expect(watch.requests).toHaveLength(14);
  });

  it('should_restart_at_3_s_after_a_status_change', async () => {
    use(myOrdersHandlers.page([pendingSummary, pendingB]));
    const watch = use(pendingOrdersHandlers.thenWithout([A, B], 11, [B]));
    use(orderDetailHandlers.byId([decided(pendingDetail, 'CONFIRMED')]));
    const { result } = renderLive();
    await settle();
    await tenFastChecks();
    expect(watch.requests).toHaveLength(11);
    // The twelfth check (after 6 s) sees A decided.
    await advance(6_000);
    expect(watch.requests).toHaveLength(12);
    expect(result.current.list.rows[0]?.status).toBe('CONFIRMED');
    await advance(3_000);
    expect(watch.requests).toHaveLength(13);
  });

  it('should_check_at_once_and_restart_at_3_s_when_the_tab_is_visible_again', async () => {
    use(myOrdersHandlers.page([pendingSummary]));
    const watch = use(pendingOrdersHandlers.ids([A]));
    renderLive();
    await settle();
    await tenFastChecks();
    expect(watch.requests).toHaveLength(11);
    act(() => {
      focusManager.setFocused(false);
    });
    act(() => {
      focusManager.setFocused(true);
    });
    await settle();
    expect(watch.requests).toHaveLength(12);
    await advance(3_000);
    expect(watch.requests).toHaveLength(13);
  });

  it('should_send_nothing_while_the_tab_is_hidden', async () => {
    use(myOrdersHandlers.page([pendingSummary]));
    const watch = use(pendingOrdersHandlers.ids([A]));
    const { result } = renderLive();
    await settle();
    act(() => {
      focusManager.setFocused(false);
    });
    expect(result.current.live.isPolling).toBe(false);
    await advance(60_000);
    expect(watch.requests).toHaveLength(1);
  });

  it('should_stop_and_expose_the_error_when_a_watch_fails_and_restart_fast_on_retry', async () => {
    use(myOrdersHandlers.page([pendingSummary]));
    const watch = use(
      pendingOrdersHandlers.sequence(pendingAnswer([A]), { status: 500 }, pendingAnswer([A])),
    );
    const { result } = renderLive();
    await settle();
    await advance(3_000);
    expect(watch.requests).toHaveLength(2);
    expect(result.current.live.checkError?.requestId).toBe(ORDERS_REQUEST_ID);
    expect(result.current.live.isPolling).toBe(false);
    expect(result.current.list.rows).toHaveLength(1);
    await advance(60_000);
    expect(watch.requests).toHaveLength(2);

    act(() => {
      result.current.live.retry();
    });
    await settle();
    expect(watch.requests).toHaveLength(3);
    expect(result.current.live.checkError).toBeNull();
    expect(result.current.live.isPolling).toBe(true);
    await advance(3_000);
    expect(watch.requests).toHaveLength(4);
  });

  it('should_stop_and_expose_the_error_when_reading_a_changed_order_fails', async () => {
    use(myOrdersHandlers.page([pendingSummary]));
    const watch = use(pendingOrdersHandlers.thenWithout([A], 1, []));
    use(orderDetailHandlers.server());
    const { result } = renderLive();
    await settle();
    await advance(3_000);
    expect(result.current.live.checkError?.requestId).toBe(ORDERS_REQUEST_ID);
    expect(result.current.live.isPolling).toBe(false);
    expect(result.current.list.rows[0]?.status).toBe('PENDING');
    const sent = watch.requests.length;
    await advance(60_000);
    expect(watch.requests).toHaveLength(sent);
  });
});
