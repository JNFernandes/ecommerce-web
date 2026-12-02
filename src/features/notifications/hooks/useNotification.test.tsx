import type { InfiniteData } from '@tanstack/react-query';
import { act, renderHook, waitFor } from '@testing-library/react';
import { delay, http, HttpResponse } from 'msw';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { NotificationsPage } from '@/shared/api/services/notifications';
import { logger } from '@/shared/lib/logger';
import { getSeenMarker, resetSeenMarker } from '@/shared/store/notificationsSeen';
import {
  explanationFixture,
  notificationDetailHandlers,
  notificationFixture,
  notificationsUrls,
  NOTIFICATIONS_REQUEST_ID,
  type NotificationFixture,
} from '@/shared/test/handlers/notifications';
import {
  FOREIGN_CUSTOMER_ID,
  OWN_CUSTOMER_ID,
  type RecordingHandler,
} from '@/shared/test/handlers/orders';
import { createTestQueryClient, queryWrapper } from '@/shared/test/render';
import { server } from '@/shared/test/server';
import {
  resetSession,
  startTestSession,
  testAdminProfile,
  testCustomerProfile,
} from '@/shared/test/session';
import { notificationsKeys } from '../notificationsKeys';
import { useNotification } from './useNotification';

const OWNER = testCustomerProfile.userId;

function serveDetail(handler: RecordingHandler): RecordingHandler {
  server.use(handler.handler);
  return handler;
}

function renderDetail(id: string, client = createTestQueryClient()) {
  const view = renderHook(() => useNotification(id), { wrapper: queryWrapper(client) });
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

const pageOf = (items: readonly NotificationFixture[]): NotificationsPage => ({
  items,
  total: items.length,
  limit: 20,
  offset: 0,
});

beforeEach(() => {
  startTestSession();
});

afterEach(() => {
  resetSession();
  resetSeenMarker();
  vi.restoreAllMocks();
});

describe('useNotification', () => {
  it('should_show_an_own_notification_as_a_row', async () => {
    const item = notificationFixture({ type: 'ORDER_CONFIRMED', message: 'Fake: confirmed.' });
    const detail = serveDetail(notificationDetailHandlers.one([item]));
    const { result } = renderDetail(item.id);
    expect(result.current.state).toBe('loading');
    await waitFor(() => {
      expect(result.current.state).toBe('notification');
    });
    expect(result.current.notification).toStrictEqual({
      id: item.id,
      kind: 'confirmed',
      word: 'Order confirmed',
      message: 'Fake: confirmed.',
      createdAt: item.createdAt,
      orderId: item.orderId,
      isNew: false,
    });
    expect(result.current.isExplanation).toBe(false);
    expect(detail.requests[0]?.url).toContain(`/api/notifications/${item.id}`);
  });

  it('should_mark_an_explanation', async () => {
    const item = explanationFixture();
    serveDetail(notificationDetailHandlers.one([item]));
    const { result } = renderDetail(item.id);
    await waitFor(() => {
      expect(result.current.state).toBe('notification');
    });
    expect(result.current.isExplanation).toBe(true);
    expect(result.current.notification?.word).toBe('Cancellation explained');
  });

  it('should_count_a_shown_notification_as_opened', async () => {
    const item = notificationFixture();
    serveDetail(notificationDetailHandlers.one([item]));
    renderDetail(item.id);
    await waitFor(() => {
      expect(getSeenMarker(OWNER).openedIds.has(item.id)).toBe(true);
    });
  });

  it.each(['not-a-uuid', ''])(
    'should_not_find_the_malformed_id_%j_without_a_request',
    async (id) => {
      const detail = serveDetail(notificationDetailHandlers.one([]));
      const { result } = renderDetail(id);
      expect(result.current.state).toBe('notFound');
      await settle();
      expect(detail.requests).toHaveLength(0);
    },
  );

  it('should_not_find_anything_without_a_customer_account', async () => {
    resetSession();
    startTestSession(testAdminProfile);
    const item = notificationFixture();
    const detail = serveDetail(notificationDetailHandlers.one([item]));
    const { result } = renderDetail(item.id);
    expect(result.current.state).toBe('notFound');
    await settle();
    expect(detail.requests).toHaveLength(0);
  });

  it.each([404, 422])('should_not_find_a_notification_answered_with_%i', async (status) => {
    serveDetail(notificationDetailHandlers.failure(status));
    const { result } = renderDetail(notificationFixture().id);
    await waitFor(() => {
      expect(result.current.state).toBe('notFound');
    });
    expect(result.current.notification).toBeNull();
  });

  it('should_not_find_another_customers_notification', async () => {
    const item = notificationFixture({ customerId: FOREIGN_CUSTOMER_ID });
    const detail = serveDetail(notificationDetailHandlers.one([item]));
    const { result } = renderDetail(item.id);
    await waitFor(() => {
      expect(detail.requests).toHaveLength(1);
    });
    await settle();
    expect(result.current.state).toBe('notFound');
    expect(result.current.notification).toBeNull();
    expect(getSeenMarker(OWNER).openedIds.size).toBe(0);
  });

  it('should_say_forbidden_on_403', async () => {
    serveDetail(notificationDetailHandlers.failure(403));
    const { result } = renderDetail(notificationFixture().id);
    await waitFor(() => {
      expect(result.current.state).toBe('forbidden');
    });
  });

  it.each([500, 'invalidBody'] as const)(
    'should_show_an_error_with_retry_on_%s',
    async (failure) => {
      const item = notificationFixture();
      serveDetail(
        failure === 'invalidBody'
          ? notificationDetailHandlers.invalidBody()
          : notificationDetailHandlers.failure(failure),
      );
      const { result } = renderDetail(item.id);
      await waitFor(() => {
        expect(result.current.state).toBe('error');
      });
      if (failure === 500) expect(result.current.error?.requestId).toBe(NOTIFICATIONS_REQUEST_ID);
      serveDetail(notificationDetailHandlers.one([item]));
      act(() => {
        result.current.retry();
      });
      await waitFor(() => {
        expect(result.current.state).toBe('notification');
      });
    },
  );

  it('should_show_an_error_when_the_read_times_out', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    try {
      const detail = serveDetail(notificationDetailHandlers.timeout());
      const { result } = renderDetail(notificationFixture().id);
      for (let attempt = 1; attempt <= 3; attempt++) {
        for (let turn = 0; turn < 1000 && detail.requests.length < attempt; turn++) {
          await act(async () => {
            await vi.advanceTimersByTimeAsync(0);
          });
        }
        await act(async () => {
          await vi.advanceTimersByTimeAsync(16_000);
        });
      }
      expect(result.current.state).toBe('error');
      expect(result.current.error?.messageKey).toBe('timeout');
    } finally {
      vi.useRealTimers();
    }
  });

  it('should_show_a_cached_feed_row_at_once_while_the_read_confirms', async () => {
    const item = notificationFixture({ type: 'PAYMENT_REFUNDED' });
    let answer: () => void = () => undefined;
    server.use(
      http.get(notificationsUrls.one, async () => {
        await new Promise<void>((resolve) => {
          answer = resolve;
        });
        return HttpResponse.json(item);
      }),
    );
    const client = createTestQueryClient();
    client.setQueryData<InfiniteData<NotificationsPage, number>>(
      notificationsKeys.feed(OWN_CUSTOMER_ID),
      { pages: [pageOf([item])], pageParams: [0] },
    );
    const { result } = renderDetail(item.id, client);
    expect(result.current.state).toBe('notification');
    expect(result.current.notification?.word).toBe('Payment refunded');
    answer();
    await settle();
    expect(result.current.state).toBe('notification');
  });

  it('should_show_a_cached_head_row_at_once', () => {
    const item = notificationFixture();
    server.use(
      http.get(notificationsUrls.one, async () => {
        await delay('infinite');
        return HttpResponse.json(item);
      }),
    );
    const client = createTestQueryClient();
    client.setQueryData(notificationsKeys.head(OWN_CUSTOMER_ID), pageOf([item]));
    const { result } = renderDetail(item.id, client);
    expect(result.current.state).toBe('notification');
    expect(result.current.notification?.id).toBe(item.id);
  });

  it('should_never_use_a_cached_row_of_another_customer', () => {
    const item = notificationFixture({ customerId: FOREIGN_CUSTOMER_ID });
    server.use(
      http.get(notificationsUrls.one, async () => {
        await delay('infinite');
        return HttpResponse.json(item);
      }),
    );
    const client = createTestQueryClient();
    client.setQueryData(notificationsKeys.head(OWN_CUSTOMER_ID), pageOf([item]));
    const { result } = renderDetail(item.id, client);
    expect(result.current.state).toBe('loading');
  });

  it('should_log_a_failure_with_status_and_code_only', async () => {
    const warn = vi.spyOn(logger, 'warn');
    const item = notificationFixture();
    serveDetail(notificationDetailHandlers.failure(500));
    renderDetail(item.id);
    await waitFor(() => {
      expect(warn).toHaveBeenCalledWith('notifications read failed', {
        read: 'detail',
        status: 500,
        code: 'HTTP_500',
      });
    });
    const logged = JSON.stringify(warn.mock.calls);
    expect(logged).not.toContain(item.id);
    expect(logged).not.toContain(OWN_CUSTOMER_ID);
  });
});
