import { focusManager } from '@tanstack/react-query';
import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { logger } from '@/shared/lib/logger';
import { markFeedSeen, markOpened, resetSeenMarker } from '@/shared/store/notificationsSeen';
import {
  feedHandler,
  manyNotifications,
  minutesBefore,
  notificationFixture,
  type NotificationFixture,
} from '@/shared/test/handlers/notifications';
import { FOREIGN_CUSTOMER_ID, OWN_CUSTOMER_ID } from '@/shared/test/handlers/orders';
import { createTestQueryClient, queryWrapper } from '@/shared/test/render';
import { server } from '@/shared/test/server';
import {
  resetSession,
  startTestSession,
  testAdminProfile,
  testCustomerProfile,
} from '@/shared/test/session';
import { useNotificationBadge } from './useNotificationBadge';

const OWNER = testCustomerProfile.userId;
let arrivals = 0;

function serve(fixtures: readonly NotificationFixture[], options?: { scoped?: boolean }) {
  const feed = feedHandler(fixtures, options);
  server.use(feed.handler);
  return feed;
}

/** A notification recorded after every fixture of `manyNotifications`. */
function arrival(): NotificationFixture {
  arrivals += 1;
  return notificationFixture({ type: 'ORDER_CONFIRMED', createdAt: minutesBefore(-arrivals) });
}

function renderBadge() {
  const client = createTestQueryClient();
  return { ...renderHook(() => useNotificationBadge(), { wrapper: queryWrapper(client) }), client };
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

/** Moves the refresh clock (`setInterval` and `Date`) forward, then lets requests answer. */
async function advance(ms: number): Promise<void> {
  await act(async () => {
    await vi.advanceTimersByTimeAsync(ms);
  });
  await settle();
}

beforeEach(() => {
  // The refresh runs on `setInterval`; requests keep real `setTimeout`.
  vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval', 'Date'] });
  vi.setSystemTime(Date.parse('2026-12-02T12:00:00.000Z'));
  startTestSession();
});

afterEach(() => {
  act(() => {
    focusManager.setFocused(undefined);
  });
  vi.useRealTimers();
  vi.restoreAllMocks();
  resetSession();
  resetSeenMarker();
});

describe('useNotificationBadge', () => {
  it('should_show_nothing_and_send_nothing_when_signed_out', async () => {
    resetSession();
    const feed = serve(manyNotifications(3));
    const { result } = renderBadge();
    await advance(60_000);
    expect(result.current).toStrictEqual({ count: null, announcement: '' });
    expect(feed.requests).toHaveLength(0);
  });

  it('should_show_nothing_and_send_nothing_without_a_customer_account', async () => {
    resetSession();
    startTestSession(testAdminProfile);
    const feed = serve(manyNotifications(3));
    const { result } = renderBadge();
    await advance(60_000);
    expect(result.current.count).toBeNull();
    expect(feed.requests).toHaveLength(0);
  });

  it('should_ask_for_the_newest_page_of_the_own_customer', async () => {
    const feed = serve(manyNotifications(3));
    renderBadge();
    await settle();
    const url = new URL(feed.requests[0]?.url ?? '');
    expect(Object.fromEntries(url.searchParams)).toStrictEqual({
      customerId: OWN_CUSTOMER_ID,
      limit: '20',
      offset: '0',
    });
  });

  it('should_count_every_notification_before_the_feed_was_opened', async () => {
    serve(manyNotifications(12));
    const { result } = renderBadge();
    expect(result.current.count).toBeNull();
    await settle();
    expect(result.current.count).toBe(12);
  });

  it('should_count_only_later_notifications_once_the_feed_was_seen', async () => {
    const fixtures = manyNotifications(5);
    markFeedSeen(OWNER, [fixtures[2] as NotificationFixture]);
    serve(fixtures);
    const { result } = renderBadge();
    await settle();
    expect(result.current.count).toBe(2);
  });

  it('should_not_count_opened_notifications', async () => {
    const fixtures = manyNotifications(4);
    markOpened(OWNER, fixtures[0]?.id ?? '');
    serve(fixtures);
    const { result } = renderBadge();
    await settle();
    expect(result.current.count).toBe(3);
  });

  it('should_never_count_another_customer', async () => {
    serve([...manyNotifications(2), notificationFixture({ customerId: FOREIGN_CUSTOMER_ID })], {
      scoped: false,
    });
    const { result } = renderBadge();
    await settle();
    expect(result.current.count).toBe(2);
  });

  it('should_clear_when_the_feed_marks_everything_seen_without_a_request', async () => {
    const fixtures = manyNotifications(3);
    const feed = serve(fixtures);
    const { result } = renderBadge();
    await settle();
    expect(result.current.count).toBe(3);
    act(() => {
      markFeedSeen(OWNER, fixtures);
    });
    expect(result.current.count).toBe(0);
    expect(feed.requests).toHaveLength(1);
  });

  it('should_refresh_every_30_seconds_while_visible', async () => {
    const feed = serve(manyNotifications(2));
    const { result } = renderBadge();
    await settle();
    expect(feed.requests).toHaveLength(1);
    feed.push(arrival());
    await advance(29_999);
    expect(feed.requests).toHaveLength(1);
    await advance(1);
    expect(feed.requests).toHaveLength(2);
    expect(result.current.count).toBe(3);
  });

  it('should_not_refresh_while_hidden_and_refresh_at_once_when_visible', async () => {
    const feed = serve(manyNotifications(2));
    const { result } = renderBadge();
    await settle();
    act(() => {
      focusManager.setFocused(false);
    });
    feed.push(arrival());
    await advance(90_000);
    expect(feed.requests).toHaveLength(1);
    act(() => {
      focusManager.setFocused(true);
    });
    await settle();
    expect(feed.requests).toHaveLength(2);
    expect(result.current.count).toBe(3);
    await advance(30_000);
    expect(feed.requests).toHaveLength(3);
  });

  it('should_announce_a_rise_once_and_stay_silent_on_the_first_count', async () => {
    const feed = serve(manyNotifications(2));
    const { result } = renderBadge();
    await settle();
    expect(result.current).toStrictEqual({ count: 2, announcement: '' });
    feed.push(arrival());
    await advance(30_000);
    expect(result.current).toStrictEqual({ count: 3, announcement: '1 new notification' });
    // An unchanged answer does not announce again.
    await advance(30_000);
    expect(result.current.announcement).toBe('1 new notification');
    feed.push(arrival());
    feed.push(arrival());
    await advance(30_000);
    expect(result.current).toStrictEqual({ count: 5, announcement: '2 new notifications' });
  });

  it('should_stay_silent_when_the_count_falls', async () => {
    const fixtures = manyNotifications(3);
    const feed = serve(fixtures);
    const { result } = renderBadge();
    await settle();
    feed.push(arrival());
    await advance(30_000);
    expect(result.current.announcement).toBe('1 new notification');
    act(() => {
      markFeedSeen(OWNER, feed.fixtures());
    });
    await advance(30_000);
    expect(result.current).toStrictEqual({ count: 0, announcement: '' });
  });

  it.each([500, 'invalidBody'] as const)(
    'should_hide_the_badge_on_%s_and_show_it_again_after_a_good_refresh',
    async (failure) => {
      const feed = serve(manyNotifications(2));
      const { result } = renderBadge();
      await settle();
      expect(result.current.count).toBe(2);
      feed.answerWith(failure);
      await advance(30_000);
      expect(result.current).toStrictEqual({ count: null, announcement: '' });
      feed.answerWith('ok');
      feed.push(arrival());
      await advance(30_000);
      // Recovering from an error is silent, even though the count is higher than before.
      expect(result.current).toStrictEqual({ count: 3, announcement: '' });
    },
  );

  it('should_log_a_failure_with_status_and_code_only', async () => {
    const warn = vi.spyOn(logger, 'warn');
    serve([]).answerWith(503);
    renderBadge();
    await settle();
    await vi.waitFor(() => {
      expect(warn).toHaveBeenCalledWith('notifications read failed', {
        read: 'head',
        status: 503,
        code: 'HTTP_503',
      });
    });
    expect(JSON.stringify(warn.mock.calls)).not.toContain(OWN_CUSTOMER_ID);
  });

  it('should_start_over_for_a_new_session', async () => {
    const feed = serve(manyNotifications(2));
    const { result } = renderBadge();
    await settle();
    expect(result.current.count).toBe(2);
    act(() => {
      resetSession();
    });
    expect(result.current.count).toBeNull();
    feed.push(arrival());
    act(() => {
      startTestSession();
    });
    await settle();
    // The first count of the new session is silent.
    expect(result.current).toStrictEqual({ count: 3, announcement: '' });
  });
});
