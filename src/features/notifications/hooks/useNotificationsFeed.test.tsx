import { QueryClientProvider } from '@tanstack/react-query';
import { act, renderHook, waitFor } from '@testing-library/react';
import type { ReactNode } from 'react';
import { MemoryRouter } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { logger } from '@/shared/lib/logger';
import { getSeenMarker, markFeedSeen, resetSeenMarker } from '@/shared/store/notificationsSeen';
import {
  everyType,
  feedHandler,
  manyNotifications,
  minutesBefore,
  NOTIFICATIONS_REQUEST_ID,
  notificationFixture,
  type NotificationFixture,
} from '@/shared/test/handlers/notifications';
import { FOREIGN_CUSTOMER_ID, OWN_CUSTOMER_ID } from '@/shared/test/handlers/orders';
import { createTestQueryClient } from '@/shared/test/render';
import { server } from '@/shared/test/server';
import {
  resetSession,
  startTestSession,
  testAdminProfile,
  testCustomerProfile,
} from '@/shared/test/session';
import { notificationsKeys } from '../notificationsKeys';
import { useNotificationsFeed } from './useNotificationsFeed';

const OWNER = testCustomerProfile.userId;

function serve(fixtures: readonly NotificationFixture[], options?: { scoped?: boolean }) {
  const feed = feedHandler(fixtures, options);
  server.use(feed.handler);
  return feed;
}

function renderFeed(client = createTestQueryClient(), path = '/notifications') {
  function Wrapper({ children }: { readonly children: ReactNode }) {
    return (
      <QueryClientProvider client={client}>
        <MemoryRouter initialEntries={[path]}>{children}</MemoryRouter>
      </QueryClientProvider>
    );
  }
  const view = renderHook(() => useNotificationsFeed(), { wrapper: Wrapper });
  return { ...view, client };
}

async function untilState(result: { current: { state: string } }, state: string) {
  await waitFor(() => {
    expect(result.current.state).toBe(state);
  });
}

beforeEach(() => {
  startTestSession();
});

afterEach(() => {
  resetSession();
  resetSeenMarker();
  vi.restoreAllMocks();
});

describe('useNotificationsFeed', () => {
  it('should_read_the_first_page_through_the_shared_head_query', async () => {
    const feed = serve(manyNotifications(3));
    const { result, client } = renderFeed();
    expect(result.current.state).toBe('loading');
    await untilState(result, 'success');
    expect(feed.requests).toHaveLength(1);
    const url = new URL(feed.requests[0]?.url ?? '');
    expect(Object.fromEntries(url.searchParams)).toStrictEqual({
      customerId: OWN_CUSTOMER_ID,
      limit: '20',
      offset: '0',
    });
    expect(client.getQueryData(notificationsKeys.head(OWN_CUSTOMER_ID))).toBeDefined();
  });

  it('should_list_own_rows_newest_first_as_view_models', async () => {
    const fixtures = everyType();
    serve(fixtures, { scoped: false });
    const { result } = renderFeed();
    await untilState(result, 'success');
    const own = fixtures.filter((fixture) => fixture.customerId === OWN_CUSTOMER_ID);
    expect(result.current.rows.map((row) => row.id)).toEqual(own.map((fixture) => fixture.id));
    expect(result.current.rows.some((row) => row.message === 'Fake: foreign.')).toBe(false);
    expect(result.current.rows[1]).toStrictEqual({
      id: own[1]?.id,
      kind: 'confirmed',
      word: 'Order confirmed',
      message: 'Fake: your order was confirmed.',
      createdAt: own[1]?.createdAt,
      orderId: own[1]?.orderId,
      isNew: true,
    });
    expect(result.current.rows.find((row) => row.kind === 'unknown')).toMatchObject({
      word: 'Update',
      orderId: null,
    });
    expect(result.current.loadedCount).toBe(own.length);
    expect(result.current.total).toBe(fixtures.length);
  });

  it('should_mark_every_row_new_on_the_first_visit_and_then_mark_them_seen', async () => {
    const fixtures = manyNotifications(3);
    serve(fixtures);
    const { result } = renderFeed();
    await untilState(result, 'success');
    expect(result.current.rows.map((row) => row.isNew)).toEqual([true, true, true]);
    await waitFor(() => {
      expect(getSeenMarker(OWNER).watermark).toBe(fixtures[0]?.createdAt);
    });
    // The markers stay for the whole visit.
    expect(result.current.rows.map((row) => row.isNew)).toEqual([true, true, true]);
  });

  it('should_mark_only_later_rows_new_on_a_later_visit', async () => {
    const fixtures = manyNotifications(3);
    markFeedSeen(OWNER, [fixtures[1] as NotificationFixture]);
    serve(fixtures);
    const { result } = renderFeed();
    await untilState(result, 'success');
    expect(result.current.rows.map((row) => row.isNew)).toEqual([true, false, false]);
  });

  it('should_load_more_by_items_received_without_duplicates', async () => {
    const fixtures = manyNotifications(30);
    const feed = serve(fixtures);
    const { result } = renderFeed();
    await untilState(result, 'success');
    expect(result.current.rows).toHaveLength(20);
    expect(result.current.hasMore).toBe(true);
    expect(result.current.firstNewRowId).toBeNull();
    // An arrival shifts the platform's window by one: the first item of page 2 repeats.
    feed.push(notificationFixture({ createdAt: minutesBefore(-1) }));
    act(() => {
      result.current.loadMore();
    });
    await waitFor(() => {
      expect(result.current.rows).toHaveLength(30);
    });
    expect(new URL(feed.requests[1]?.url ?? '').searchParams.get('offset')).toBe('20');
    expect(new Set(result.current.rows.map((row) => row.id)).size).toBe(30);
    expect(result.current.firstNewRowId).toBe(fixtures[20]?.id);
    expect(result.current.rows.slice(20).every((row) => !row.isNew)).toBe(true);
    // 20 + 11 items received of 31: everything is loaded.
    expect(result.current.total).toBe(31);
    expect(result.current.hasMore).toBe(false);
  });

  it('should_stop_offering_more_once_everything_is_loaded', async () => {
    serve(manyNotifications(25));
    const { result } = renderFeed();
    await untilState(result, 'success');
    act(() => {
      result.current.loadMore();
    });
    await waitFor(() => {
      expect(result.current.loadedCount).toBe(25);
    });
    expect(result.current.hasMore).toBe(false);
    expect(result.current.total).toBe(25);
  });

  it('should_keep_the_rows_when_a_later_page_fails_and_retry_it', async () => {
    const feed = serve(manyNotifications(25));
    const { result } = renderFeed();
    await untilState(result, 'success');
    feed.answerWith(500);
    act(() => {
      result.current.loadMore();
    });
    await waitFor(() => {
      expect(result.current.moreError).not.toBeNull();
    });
    expect(result.current.state).toBe('success');
    expect(result.current.rows).toHaveLength(20);
    feed.answerWith('ok');
    act(() => {
      result.current.retryMore();
    });
    await waitFor(() => {
      expect(result.current.rows).toHaveLength(25);
    });
    expect(result.current.moreError).toBeNull();
  });

  it('should_send_nothing_without_a_customer_account', async () => {
    resetSession();
    startTestSession(testAdminProfile);
    const feed = serve(manyNotifications(3));
    const { result } = renderFeed();
    expect(result.current.state).toBe('noCustomer');
    await new Promise((resolve) => {
      setTimeout(resolve, 20);
    });
    expect(feed.requests).toHaveLength(0);
  });

  it('should_be_empty_when_only_foreign_items_arrive', async () => {
    serve([notificationFixture({ customerId: FOREIGN_CUSTOMER_ID })], { scoped: false });
    const { result } = renderFeed();
    await untilState(result, 'empty');
  });

  it('should_be_empty_without_notifications', async () => {
    serve([]);
    const { result } = renderFeed();
    await untilState(result, 'empty');
    expect(result.current.hasMore).toBe(false);
  });

  it('should_be_forbidden_on_403', async () => {
    const feed = serve([]);
    feed.answerWith(403);
    const { result } = renderFeed();
    await untilState(result, 'forbidden');
  });

  // Timeouts and retried statuses are covered by the contract test; any ApiError lands here.
  it.each([500, 'invalidBody'] as const)(
    'should_show_the_error_state_for_%s_with_retry',
    async (answer) => {
      const feed = serve(manyNotifications(2));
      feed.answerWith(answer);
      const { result } = renderFeed();
      await untilState(result, 'error');
      feed.answerWith('ok');
      act(() => {
        result.current.retry();
      });
      await untilState(result, 'success');
    },
  );

  it('should_expose_the_request_reference_of_a_failure', async () => {
    serve([]).answerWith(500);
    const { result } = renderFeed();
    await untilState(result, 'error');
    expect(result.current.error?.requestId).toBe(NOTIFICATIONS_REQUEST_ID);
  });

  it('should_log_a_failure_with_status_and_code_only', async () => {
    const warn = vi.spyOn(logger, 'warn');
    serve([]).answerWith(500);
    const { result } = renderFeed();
    await untilState(result, 'error');
    expect(warn).toHaveBeenCalledWith('notifications read failed', {
      read: 'feed',
      status: 500,
      code: 'HTTP_500',
    });
    expect(JSON.stringify(warn.mock.calls)).not.toContain(OWN_CUSTOMER_ID);
  });

  describe('while open (US-05 US2, FR-018)', () => {
    /** Refreshes the shared head read, as the badge does every 30 s. */
    async function refreshHead(client: ReturnType<typeof createTestQueryClient>) {
      await act(async () => {
        await client.refetchQueries({ queryKey: notificationsKeys.head(OWN_CUSTOMER_ID) });
      });
    }

    it('should_merge_an_arrival_at_the_top_marked_new_and_announced', async () => {
      const fixtures = manyNotifications(3);
      const feed = serve(fixtures);
      const { result, client } = renderFeed();
      await untilState(result, 'success');
      await waitFor(() => {
        expect(getSeenMarker(OWNER).watermark).toBe(fixtures[0]?.createdAt);
      });
      const arrival = notificationFixture({ createdAt: minutesBefore(-1) });
      feed.push(arrival);
      await refreshHead(client);
      await waitFor(() => {
        expect(result.current.rows[0]?.id).toBe(arrival.id);
      });
      expect(result.current.rows[0]?.isNew).toBe(true);
      expect(result.current.rows).toHaveLength(4);
      expect(result.current.total).toBe(4);
      expect(result.current.announcement).toBe('1 new notification');
      // Counted as seen at once, so the badge stays clear.
      await waitFor(() => {
        expect(getSeenMarker(OWNER).watermark).toBe(arrival.createdAt);
      });
    });

    it('should_reset_to_the_head_instead_of_leaving_a_gap', async () => {
      const feed = serve(manyNotifications(25));
      const { result, client } = renderFeed();
      await untilState(result, 'success');
      const burst = Array.from({ length: 20 }, (_, index) =>
        notificationFixture({ createdAt: minutesBefore(-20 + index) }),
      );
      for (const item of [...burst].reverse()) feed.push(item);
      await refreshHead(client);
      await waitFor(() => {
        expect(result.current.rows[0]?.id).toBe(burst[0]?.id);
      });
      expect(result.current.rows.slice(0, 20).map((row) => row.id)).toEqual(
        burst.map((item) => item.id),
      );
      expect(result.current.rows.slice(0, 20).every((row) => row.isNew)).toBe(true);
      expect(new Set(result.current.rows.map((row) => row.id)).size).toBe(
        result.current.rows.length,
      );
      expect(result.current.total).toBe(45);
    });

    it('should_never_duplicate_rows_across_a_merge_and_load_more', async () => {
      const feed = serve(manyNotifications(25));
      const { result, client } = renderFeed();
      await untilState(result, 'success');
      feed.push(notificationFixture({ createdAt: minutesBefore(-1) }));
      await refreshHead(client);
      await waitFor(() => {
        expect(result.current.rows).toHaveLength(21);
      });
      act(() => {
        result.current.loadMore();
      });
      await waitFor(() => {
        expect(result.current.rows).toHaveLength(26);
      });
      expect(new Set(result.current.rows.map((row) => row.id)).size).toBe(26);
      expect(result.current.hasMore).toBe(false);
    });
  });

  describe('filtered to order updates (US-05 US5)', () => {
    const ORDER_WORDS = ['Order received', 'Order confirmed', 'Order cancelled'];

    it('should_keep_only_order_updates_and_count_every_loaded_row', async () => {
      const feed = serve(everyType());
      const { result } = renderFeed(undefined, '/notifications?filter=orders');
      await untilState(result, 'success');
      expect(result.current.filter).toBe('orders');
      expect(result.current.rows.map((row) => row.word)).toEqual([
        'Order received',
        'Order confirmed',
        'Order cancelled',
        'Order cancelled',
        'Order cancelled',
      ]);
      expect(result.current.loadedCount).toBe(8);
      expect(result.current.total).toBe(8);
      for (const request of feed.requests) {
        expect(new URL(request.url).searchParams.has('type')).toBe(false);
      }
    });

    it('should_switch_between_all_and_order_updates', async () => {
      serve(everyType());
      const { result } = renderFeed();
      await untilState(result, 'success');
      expect(result.current.filter).toBe('all');
      expect(result.current.rows).toHaveLength(8);
      act(() => {
        result.current.setFilter('orders');
      });
      expect(result.current.rows.every((row) => ORDER_WORDS.includes(row.word))).toBe(true);
      act(() => {
        result.current.setFilter('all');
      });
      expect(result.current.rows).toHaveLength(8);
    });

    it('should_be_filtered_empty_and_still_load_more', async () => {
      const refunds = Array.from({ length: 20 }, (_, index) =>
        notificationFixture({ type: 'PAYMENT_REFUNDED', createdAt: minutesBefore(index) }),
      );
      const older = notificationFixture({ type: 'ORDER_CONFIRMED', createdAt: minutesBefore(30) });
      const feed = serve([...refunds, older]);
      const { result } = renderFeed(undefined, '/notifications?filter=orders');
      await untilState(result, 'filteredEmpty');
      expect(result.current.rows).toHaveLength(0);
      expect(result.current.hasMore).toBe(true);
      act(() => {
        result.current.loadMore();
      });
      await untilState(result, 'success');
      expect(result.current.rows.map((row) => row.id)).toEqual([older.id]);
      expect(result.current.loadedCount).toBe(21);
      expect(feed.requests).toHaveLength(2);
    });

    it('should_stay_empty_rather_than_filtered_empty_without_notifications', async () => {
      serve([]);
      const { result } = renderFeed(undefined, '/notifications?filter=orders');
      await untilState(result, 'empty');
    });
  });
});
