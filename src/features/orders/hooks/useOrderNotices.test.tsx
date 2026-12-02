import { act, renderHook, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { OrderDetail } from '@/shared/api/services/orders';
import { logger } from '@/shared/lib/logger';
import { EXPLANATION_LABEL } from '@/shared/lib/orders';
import {
  EXPLANATION_TEXT,
  notificationsHandlers,
  REFUNDED_AT,
} from '@/shared/test/handlers/notifications';
import {
  cancelledDetail,
  decided,
  orderIds,
  OWN_CUSTOMER_ID,
  pendingDetail,
  type RecordingHandler,
} from '@/shared/test/handlers/orders';
import { createTestQueryClient, queryWrapper } from '@/shared/test/render';
import { server } from '@/shared/test/server';
import { resetSession, startTestSession } from '@/shared/test/session';
import { useSession } from '@/shared/store/session';
import { useOrderNotices } from './useOrderNotices';

function use(handler: RecordingHandler): RecordingHandler {
  server.use(handler.handler);
  return handler;
}

function renderNotices(order: OrderDetail | null) {
  const client = createTestQueryClient();
  return renderHook(({ current }: { current: OrderDetail | null }) => useOrderNotices(current), {
    initialProps: { current: order },
    wrapper: queryWrapper(client),
  });
}

/** Lets in-flight requests answer: a few real macrotask turns. */
async function settle(): Promise<void> {
  await act(async () => {
    for (let turn = 0; turn < 10; turn++) {
      await new Promise((resolve) => {
        setTimeout(resolve, 0);
      });
    }
  });
}

const cancelledPending = decided(pendingDetail, 'CANCELLED');

beforeEach(() => {
  startTestSession();
});

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  resetSession();
});

describe('useOrderNotices', () => {
  it('should_not_read_notifications_unless_the_order_is_cancelled', async () => {
    const list = use(notificationsHandlers.withExplanation());
    const { result } = renderNotices(pendingDetail);
    await settle();
    expect(list.requests).toHaveLength(0);
    expect(result.current).toEqual({ outcome: null, refundedAt: null });
  });

  it('should_read_once_with_the_customer_the_order_and_a_limit', async () => {
    const list = use(notificationsHandlers.withExplanation());
    const { result } = renderNotices(cancelledDetail);
    await waitFor(() => {
      expect(result.current.outcome?.kind).toBe('explained');
    });
    expect(list.requests).toHaveLength(1);
    const url = new URL(list.requests[0]?.url ?? '');
    expect(Object.fromEntries(url.searchParams)).toEqual({
      customerId: OWN_CUSTOMER_ID,
      orderId: orderIds.cancelled,
      limit: '20',
    });
    expect(result.current.outcome).toEqual({
      kind: 'explained',
      text: EXPLANATION_TEXT,
      label: EXPLANATION_LABEL,
    });
  });

  it('should_use_the_newest_explanation', async () => {
    use(notificationsHandlers.withTwoExplanations());
    const { result } = renderNotices(cancelledDetail);
    await waitFor(() => {
      expect(result.current.outcome).toMatchObject({ text: 'Newest fake explanation.' });
    });
  });

  it('should_ignore_notifications_of_another_customer', async () => {
    const list = use(notificationsHandlers.foreignCustomer());
    const { result } = renderNotices(cancelledDetail);
    await waitFor(() => {
      expect(list.requests).toHaveLength(1);
    });
    await settle();
    expect(result.current).toEqual({
      outcome: { kind: 'reason', text: 'payment failed: card declined' },
      refundedAt: null,
    });
  });

  it('should_derive_the_refund_time', async () => {
    use(notificationsHandlers.withRefund());
    const { result } = renderNotices(cancelledDetail);
    await waitFor(() => {
      expect(result.current.refundedAt).toBe(REFUNDED_AT);
    });
  });

  it.each([
    ['a failure', () => notificationsHandlers.failure(403)],
    ['a server error', () => notificationsHandlers.failure(500)],
    ['an invalid body', () => notificationsHandlers.invalidBody()],
  ])('should_fall_back_quietly_and_warn_without_details_on_%s', async (_label, scenario) => {
    const warn = vi.spyOn(logger, 'warn');
    const list = use(scenario());
    const { result } = renderNotices(cancelledDetail);
    await waitFor(() => {
      expect(warn).toHaveBeenCalledTimes(1);
    });
    expect(list.requests).toHaveLength(1);
    expect(result.current).toEqual({
      outcome: { kind: 'reason', text: 'payment failed: card declined' },
      refundedAt: null,
    });
    const [message, fields] = warn.mock.calls[0] ?? [];
    expect(message).toBe('order notifications read failed');
    expect(Object.keys(fields ?? {}).sort()).toEqual(['code', 'status']);
    const logged = JSON.stringify(warn.mock.calls);
    for (const secret of [orderIds.cancelled, OWN_CUSTOMER_ID, 'card declined']) {
      expect(logged).not.toContain(secret);
    }
  });

  it('should_fall_back_quietly_when_the_read_times_out', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    const warn = vi.spyOn(logger, 'warn');
    const list = use(notificationsHandlers.timeout());
    const { result } = renderNotices(cancelledDetail);
    for (let attempt = 1; attempt <= 3; attempt++) {
      for (let turn = 0; turn < 1000 && list.requests.length < attempt; turn++) {
        await act(async () => {
          await vi.advanceTimersByTimeAsync(0);
        });
      }
      await act(async () => {
        await vi.advanceTimersByTimeAsync(16_000);
      });
    }
    expect(warn).toHaveBeenCalledWith('order notifications read failed', {
      status: 0,
      code: 'TIMEOUT',
    });
    expect(result.current.outcome).toEqual({
      kind: 'reason',
      text: 'payment failed: card declined',
    });
  });

  it('should_send_a_401_to_the_central_handler', async () => {
    use(notificationsHandlers.failure(401));
    const { result } = renderHook(
      () => ({ notices: useOrderNotices(cancelledDetail), session: useSession() }),
      { wrapper: queryWrapper(createTestQueryClient()) },
    );
    expect(result.current.session.isAuthenticated).toBe(true);
    await waitFor(() => {
      expect(result.current.session.isAuthenticated).toBe(false);
    });
  });

  it('should_show_the_plain_outcome_without_reason_or_explanation', async () => {
    use(notificationsHandlers.reasonOnly());
    const { result } = renderNotices({ ...cancelledDetail, cancellationReason: '' });
    await settle();
    expect(result.current.outcome).toEqual({ kind: 'plain' });
  });
});

describe('useOrderNotices re-checks', () => {
  async function advance(ms: number): Promise<void> {
    await act(async () => {
      await vi.advanceTimersByTimeAsync(ms);
    });
    await settle();
  }

  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval', 'Date'] });
  });

  it('should_check_again_every_5_s_until_an_explanation_arrives_when_the_order_turned_cancelled', async () => {
    const list = use(notificationsHandlers.explanationAfter(2, orderIds.pending));
    const { result, rerender } = renderNotices(pendingDetail);
    await settle();
    rerender({ current: cancelledPending });
    await settle();
    expect(list.requests).toHaveLength(1);
    expect(result.current.outcome?.kind).toBe('reason');
    await advance(5_000);
    expect(list.requests).toHaveLength(2);
    await advance(5_000);
    expect(list.requests).toHaveLength(3);
    expect(result.current.outcome?.kind).toBe('explained');
    await advance(30_000);
    expect(list.requests).toHaveLength(3);
  });

  it('should_check_again_at_most_3_times', async () => {
    const list = use(notificationsHandlers.explanationAfter(99, orderIds.pending));
    const { rerender } = renderNotices(pendingDetail);
    await settle();
    rerender({ current: cancelledPending });
    await settle();
    for (let check = 0; check < 3; check++) await advance(5_000);
    expect(list.requests).toHaveLength(4);
    await advance(60_000);
    expect(list.requests).toHaveLength(4);
  });

  it('should_read_once_for_an_order_opened_already_cancelled', async () => {
    const list = use(notificationsHandlers.reasonOnly());
    renderNotices(cancelledDetail);
    await settle();
    await advance(60_000);
    expect(list.requests).toHaveLength(1);
  });
});
