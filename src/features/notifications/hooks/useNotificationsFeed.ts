import {
  hashKey,
  useInfiniteQuery,
  useQueryClient,
  type InfiniteData,
} from '@tanstack/react-query';
import { useCallback, useEffect, useMemo, useState } from 'react';
import type { ApiError } from '@/shared/api/errors';
import {
  listNotifications,
  type NotificationItem,
  type NotificationsPage,
} from '@/shared/api/services/notifications';
import {
  dedupeNotifications,
  isNewNotification,
  isOrderUpdate,
  kindWord,
  newNotificationsMessage,
  notificationKind,
  type NotificationKind,
} from '@/shared/lib/notifications';
import { getSeenMarker, markFeedSeen } from '@/shared/store/notificationsSeen';
import { useSession } from '@/shared/store/session';
import type { FeedFilter } from '../lib/feedFilter';
import { mergeHead } from '../lib/mergeHead';
import { asApiError, logReadFailure } from '../lib/readFailure';
import { HEAD_LIMIT, headQuery, notificationsKeys } from '../notificationsKeys';
import { useFeedFilter } from './useFeedFilter';

/** One feed entry (data-model "NotificationRow"): only what the screens show. */
export interface NotificationRow {
  readonly id: string;
  readonly kind: NotificationKind;
  /** The type's word, also the heading (A-21). */
  readonly word: string;
  /** Plain text; always rendered as a text node. */
  readonly message: string;
  readonly createdAt: string;
  readonly orderId: string | null;
  /** Counted as new when this visit of the feed began (FR-004). */
  readonly isNew: boolean;
}

export type FeedState =
  'loading' | 'noCustomer' | 'forbidden' | 'error' | 'empty' | 'filteredEmpty' | 'success';

export interface UseNotificationsFeedResult {
  readonly state: FeedState;
  /** The customer's own notifications, newest first, each once, after the filter. */
  readonly rows: readonly NotificationRow[];
  /** Distinct own rows loaded so far, whatever the filter ("Showing X of …"). */
  readonly loadedCount: number;
  /** The platform's latest `total` ("… of Y"). */
  readonly total: number;
  readonly hasMore: boolean;
  readonly isLoadingMore: boolean;
  readonly loadMore: () => void;
  /** Why the last "Load more" failed; the rows already shown stay. */
  readonly moreError: ApiError | null;
  readonly retryMore: () => void;
  /** Why the first page failed, in the `error` state. */
  readonly error: ApiError | null;
  readonly retry: () => void;
  /** Text for the page's polite status region. */
  readonly announcement: string;
  /** After "Load more": the first row that page added (the focus target), else `null`. */
  readonly firstNewRowId: string | null;
  /** All, or order updates only (`?filter=orders`), applied to the loaded rows (A-22). */
  readonly filter: FeedFilter;
  readonly setFilter: (filter: FeedFilter) => void;
}

/** Every item received so far, before scoping: the next page's offset (research R6). */
function received(pages: readonly NotificationsPage[]): number {
  return pages.reduce((sum, page) => sum + page.items.length, 0);
}

export function toRow(item: NotificationItem, isNew: boolean): NotificationRow {
  const kind = notificationKind(item.type);
  return {
    id: item.id,
    kind,
    word: kindWord(kind),
    message: item.message,
    createdAt: item.createdAt,
    orderId: item.orderId,
    isNew,
  };
}

const NO_ITEMS: readonly NotificationItem[] = [];

/**
 * The signed-in customer's notification feed (research R6, R7): an infinite query whose first page
 * is the shared head read (one request that also refreshes the badge), then 20 at a time by offset.
 * Rows are the customer's own items, each once. When the feed first has data in a visit it notes
 * which rows are new by the session's seen marker, keeps those "New" markers for the visit, and
 * marks everything shown as seen, which clears the badge. Without a customer account nothing is
 * sent. The "Order updates" filter (`?filter=orders`) keeps received, confirmed and cancelled rows
 * of what is loaded; `type` is never sent.
 */
export function useNotificationsFeed(): UseNotificationsFeedResult {
  const client = useQueryClient();
  const { profile } = useSession();
  const customerId = profile?.customerId ?? null;
  const ownerId = profile?.userId ?? null;

  const query = useInfiniteQuery<
    NotificationsPage,
    Error,
    InfiniteData<NotificationsPage, number>,
    readonly string[],
    number
  >({
    queryKey: notificationsKeys.feed(customerId ?? ''),
    queryFn: ({ pageParam, signal }) =>
      pageParam === 0
        ? client.query({ ...headQuery(customerId ?? ''), staleTime: 0 })
        : listNotifications(
            { customerId: customerId ?? '', limit: HEAD_LIMIT, offset: pageParam },
            { signal },
          ),
    initialPageParam: 0,
    getNextPageParam: (last, all) => {
      const count = received(all);
      return count < last.total && last.items.length > 0 ? count : undefined;
    },
    enabled: customerId !== null,
    // Never refetched as a whole: arrivals are merged into the first page (research R6).
    staleTime: Infinity,
    refetchOnWindowFocus: false,
  });
  const { data, fetchNextPage, refetch } = query;

  const items = useMemo(
    () => (customerId !== null && data ? dedupeNotifications(data.pages, customerId) : NO_ITEMS),
    [customerId, data],
  );

  // Which rows were new when this visit's first data arrived (research R7).
  const [visitNewIds, setVisitNewIds] = useState<ReadonlySet<string> | null>(null);
  if (visitNewIds === null && data !== undefined) {
    const marker = getSeenMarker(ownerId);
    setVisitNewIds(
      new Set(items.filter((item) => isNewNotification(item, marker)).map((i) => i.id)),
    );
  }

  // Arrivals while the feed is open (FR-018): each new head answer (the badge's 30 s refresh) is
  // merged at the top, marked New for this visit, counted as seen at once so the badge stays clear,
  // and announced. Answers already in the cache when the feed mounts are merged silently.
  const [announcement, setAnnouncement] = useState('');
  useEffect(() => {
    if (customerId === null || ownerId === null) return undefined;
    const headKey = notificationsKeys.head(customerId);
    const merge = (head: NotificationsPage, announce: boolean) => {
      const own = head.items.filter((item) => item.customerId === customerId);
      const { added } = mergeHead(client, customerId, head);
      if (added.length === 0) return;
      markFeedSeen(ownerId, own);
      setVisitNewIds((ids) => new Set([...(ids ?? []), ...added]));
      if (announce) setAnnouncement(newNotificationsMessage(added.length));
    };
    const cached = client.getQueryData<NotificationsPage>(headKey);
    if (cached) merge(cached, false);
    const headHash = hashKey(headKey);
    return client.getQueryCache().subscribe((event) => {
      if (
        event.type === 'updated' &&
        event.action.type === 'success' &&
        event.query.queryHash === headHash
      ) {
        merge(event.action.data as NotificationsPage, true);
      }
    });
  }, [client, customerId, ownerId]);

  // Everything shown counts as seen, so the badge stays clear while the feed is open.
  useEffect(() => {
    if (visitNewIds !== null && ownerId !== null && items.length > 0) markFeedSeen(ownerId, items);
  }, [items, ownerId, visitNewIds]);

  const allRows = useMemo(
    () => items.map((item) => toRow(item, visitNewIds?.has(item.id) ?? false)),
    [items, visitNewIds],
  );
  // The filter is applied in the browser: Notifications filters by one type only (A-22).
  const { filter, setFilter } = useFeedFilter();
  const rows = useMemo(
    () => (filter === 'orders' ? allRows.filter((row) => isOrderUpdate(row.kind)) : allRows),
    [allRows, filter],
  );

  useEffect(() => {
    if (query.error) logReadFailure('feed', query.error);
  }, [query.error]);

  const [loadedFrom, setLoadedFrom] = useState<number | null>(null);
  const loadMore = useCallback(() => {
    if (query.isFetchingNextPage) return;
    setLoadedFrom(rows.length);
    void fetchNextPage();
  }, [fetchNextPage, query.isFetchingNextPage, rows.length]);
  const retryMore = useCallback(() => {
    void fetchNextPage();
  }, [fetchNextPage]);
  const retry = useCallback(() => {
    void refetch();
  }, [refetch]);

  const firstNewRowId =
    loadedFrom !== null && !query.isFetchingNextPage ? (rows[loadedFrom]?.id ?? null) : null;
  const total = data ? Math.max(...data.pages.map((page) => page.total)) : 0;
  const error = query.isError && !data ? asApiError(query.error) : null;

  let state: FeedState;
  if (customerId === null) state = 'noCustomer';
  else if (data) {
    if (allRows.length === 0) state = 'empty';
    else state = rows.length > 0 ? 'success' : 'filteredEmpty';
  } else if (error) state = error.messageKey === 'forbidden' ? 'forbidden' : 'error';
  else state = 'loading';

  return {
    state,
    rows,
    loadedCount: allRows.length,
    total,
    hasMore: data ? query.hasNextPage : false,
    isLoadingMore: query.isFetchingNextPage,
    loadMore,
    moreError: query.isFetchNextPageError ? asApiError(query.error) : null,
    retryMore,
    error,
    retry,
    announcement,
    firstNewRowId,
    filter,
    setFilter,
  };
}
