import type { InfiniteData, QueryClient } from '@tanstack/react-query';
import type { NotificationsPage } from '@/shared/api/services/notifications';
import { HEAD_LIMIT, notificationsKeys } from '../notificationsKeys';

export interface MergeHeadResult {
  /** Ids of the customer's own items the feed did not have, in head order (newest first). */
  readonly added: readonly string[];
  /** Whether the feed was reset to the head because the arrivals did not join the loaded rows. */
  readonly reset: boolean;
}

const NOTHING: MergeHeadResult = Object.freeze({ added: [], reset: false });

/**
 * Merges a fresh head answer into the open feed (research R6, FR-018): the customer's own items the
 * feed does not have yet are prepended to its first page, in head order, and the first page takes
 * the head's `total`. When a full head shares no id with a feed that has rows, more arrived than
 * one page holds: the feed is reset (refetched from the head) rather than shown with a gap. Writes
 * only through the query cache; without a loaded feed it does nothing.
 */
export function mergeHead(
  client: QueryClient,
  customerId: string,
  head: NotificationsPage,
): MergeHeadResult {
  const key = notificationsKeys.feed(customerId);
  const feed = client.getQueryData<InfiniteData<NotificationsPage, number>>(key);
  const [first, ...rest] = feed?.pages ?? [];
  if (!feed || !first) return NOTHING;

  const loaded = new Set(feed.pages.flatMap((page) => page.items.map((item) => item.id)));
  const own = head.items.filter((item) => item.customerId === customerId);
  const fresh = own.filter((item) => !loaded.has(item.id));
  if (fresh.length === 0) return NOTHING;

  const added = fresh.map((item) => item.id);
  const joins = own.length > fresh.length || head.items.length < HEAD_LIMIT;
  if (loaded.size > 0 && !joins) {
    void client.resetQueries({ queryKey: key, exact: true });
    return { added, reset: true };
  }

  client.setQueryData<InfiniteData<NotificationsPage, number>>(key, {
    ...feed,
    pages: [{ ...first, items: [...fresh, ...first.items], total: head.total }, ...rest],
  });
  return { added, reset: false };
}
