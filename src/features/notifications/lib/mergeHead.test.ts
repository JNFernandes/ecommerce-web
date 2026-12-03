import type { InfiniteData } from '@tanstack/react-query';
import { describe, expect, it } from 'vitest';
import type { NotificationItem, NotificationsPage } from '@/shared/api/services/notifications';
import { createTestQueryClient } from '@/shared/test/render';
import { notificationsKeys } from '../notificationsKeys';
import { mergeHead } from './mergeHead';

const OWN = 'customer-fake-1';
const FOREIGN = 'customer-fake-2';
const KEY = notificationsKeys.feed(OWN);

const item = (n: number, customerId = OWN): NotificationItem => ({
  id: `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`,
  customerId,
  orderId: null,
  type: 'ORDER_CONFIRMED',
  message: `Fake notification ${String(n)}`,
  createdAt: new Date(Date.parse('2026-12-02T12:00:00.000Z') + n * 60_000).toISOString(),
});

/** Items `from` down to `to`, newest (highest n) first. */
const range = (from: number, to: number) =>
  Array.from({ length: from - to + 1 }, (_, index) => item(from - index));

const page = (
  items: readonly NotificationItem[],
  total: number,
  offset = 0,
): NotificationsPage => ({
  items,
  total,
  limit: 20,
  offset,
});

function seed(pages: readonly NotificationsPage[]) {
  const client = createTestQueryClient();
  client.setQueryData<InfiniteData<NotificationsPage, number>>(KEY, {
    pages: [...pages],
    pageParams: pages.map((_, index) => index * 20),
  });
  return client;
}

const feedOf = (client: ReturnType<typeof createTestQueryClient>) =>
  client.getQueryData<InfiniteData<NotificationsPage, number>>(KEY);

describe('mergeHead', () => {
  it('should_prepend_head_items_the_feed_does_not_have_in_head_order', () => {
    // The feed holds 40..21 and 20..1; two arrivals (42, 41) are in the head.
    const client = seed([page(range(40, 21), 40), page(range(20, 1), 40, 20)]);
    const result = mergeHead(client, OWN, page(range(42, 23), 42));
    expect(result).toStrictEqual({ added: [item(42).id, item(41).id], reset: false });
    const feed = feedOf(client);
    expect(feed?.pages[0]?.items.map((i) => i.id)).toEqual(
      [...range(42, 41), ...range(40, 21)].map((i) => i.id),
    );
    expect(feed?.pages[0]?.total).toBe(42);
    expect(feed?.pages[1]?.items).toHaveLength(20);
    expect(feed?.pageParams).toEqual([0, 20]);
  });

  it('should_change_nothing_when_every_head_item_is_loaded', () => {
    const client = seed([page(range(20, 1), 20)]);
    const before = feedOf(client);
    expect(mergeHead(client, OWN, page(range(20, 1), 20))).toStrictEqual({
      added: [],
      reset: false,
    });
    expect(feedOf(client)).toBe(before);
  });

  it('should_reset_the_feed_instead_of_leaving_a_gap', () => {
    // More than a page arrived since the last refresh: the head shares no id with the feed.
    const client = seed([page(range(20, 1), 25)]);
    const result = mergeHead(client, OWN, page(range(60, 41), 60));
    expect(result).toStrictEqual({ added: range(60, 41).map((i) => i.id), reset: true });
    expect(feedOf(client)).toBeUndefined();
  });

  it('should_add_to_an_empty_feed_without_resetting_it', () => {
    const client = seed([page([], 0)]);
    const result = mergeHead(client, OWN, page(range(3, 1), 3));
    expect(result).toStrictEqual({ added: range(3, 1).map((i) => i.id), reset: false });
    expect(feedOf(client)?.pages[0]?.items).toHaveLength(3);
  });

  it('should_ignore_items_of_another_customer', () => {
    const client = seed([page(range(5, 1), 5)]);
    const result = mergeHead(client, OWN, page([item(7, FOREIGN), ...range(5, 1)], 6));
    expect(result).toStrictEqual({ added: [], reset: false });
    expect(feedOf(client)?.pages[0]?.items.map((i) => i.customerId)).not.toContain(FOREIGN);
  });

  it('should_do_nothing_without_a_loaded_feed', () => {
    const client = createTestQueryClient();
    expect(mergeHead(client, OWN, page(range(3, 1), 3))).toStrictEqual({
      added: [],
      reset: false,
    });
    expect(feedOf(client)).toBeUndefined();
  });
});
