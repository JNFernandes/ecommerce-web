import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { NOTIFICATIONS_QUERY_ROOT } from '@/shared/api/services/notifications';
import { feedHandler, manyNotifications } from '@/shared/test/handlers/notifications';
import { OWN_CUSTOMER_ID } from '@/shared/test/handlers/orders';
import { createTestQueryClient } from '@/shared/test/render';
import { server } from '@/shared/test/server';
import { resetSession, startTestSession } from '@/shared/test/session';
import { HEAD_LIMIT, headQuery, notificationsKeys } from './notificationsKeys';

beforeEach(() => {
  startTestSession();
});

afterEach(() => {
  resetSession();
});

describe('notificationsKeys', () => {
  it('should_scope_the_head_and_the_feed_by_customer', () => {
    expect(notificationsKeys.head('c-1')).toEqual(['notifications', 'head', 'c-1']);
    expect(notificationsKeys.feed('c-1')).toEqual(['notifications', 'feed', 'c-1']);
  });

  it('should_key_one_notification_by_its_id', () => {
    expect(notificationsKeys.detail('n-1')).toEqual(['notifications', 'detail', 'n-1']);
  });

  it('should_start_every_key_with_the_notifications_root', () => {
    expect(notificationsKeys.all).toEqual(['notifications']);
    for (const key of [
      notificationsKeys.head('c-1'),
      notificationsKeys.feed('c-1'),
      notificationsKeys.detail('n-1'),
    ]) {
      expect(key.slice(0, NOTIFICATIONS_QUERY_ROOT.length)).toEqual([...NOTIFICATIONS_QUERY_ROOT]);
    }
  });

  it('should_read_20_at_a_time', () => {
    expect(HEAD_LIMIT).toBe(20);
  });
});

describe('headQuery', () => {
  it('should_read_the_newest_page_of_the_customer_without_a_type', async () => {
    const feed = feedHandler(manyNotifications(3));
    server.use(feed.handler);
    const client = createTestQueryClient();
    const page = await client.query(headQuery(OWN_CUSTOMER_ID));
    const url = new URL(feed.requests[0]?.url ?? '');
    expect(url.pathname).toBe('/api/notifications');
    expect(Object.fromEntries(url.searchParams)).toStrictEqual({
      customerId: OWN_CUSTOMER_ID,
      limit: '20',
      offset: '0',
    });
    expect(page.items).toHaveLength(3);
    expect(client.getQueryData(notificationsKeys.head(OWN_CUSTOMER_ID))).toBe(page);
  });
});
