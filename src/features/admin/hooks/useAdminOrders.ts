import { useInfiniteQuery, useQueryClient, type InfiniteData } from '@tanstack/react-query';
import { useCallback, useMemo, useState } from 'react';
import {
  listAllOrders,
  type OrderStatusFilter,
  type OrderSummary,
  type OrdersPage,
} from '@/shared/api/services/orders';
import { isPendingStatus, uniqueOrders } from '@/shared/lib/orders';
import { usePendingPolling } from '@/shared/lib/usePendingPolling';
import { useStatusAnnouncements } from '@/shared/lib/useStatusAnnouncements';
import { adminKeys } from '../adminKeys';
import { showingCount } from '../lib/copy';
import { adminFailure, resolveView, type AdminFailure } from '../lib/failure';

export type AdminOrdersState = 'loading' | 'error' | 'forbidden' | 'empty' | 'success';

export interface UseAdminOrdersResult {
  readonly state: AdminOrdersState;
  /** Every customer's orders, newest first, each once; empty unless `success`. */
  readonly rows: readonly OrderSummary[];
  /** The service's count of all matching orders (from the newest page). */
  readonly totalCount: number;
  readonly hasNextPage: boolean;
  readonly isFetchingNextPage: boolean;
  readonly loadMore: () => void;
  /** "Load more" failed; the rows already shown stay. */
  readonly nextPageError: AdminFailure | null;
  readonly retryNextPage: () => void;
  /** After "Load more": the first row that page added (the focus target), else `null`. */
  readonly firstNewRowId: string | null;
  /** Why the list failed, in the `error` and `forbidden` states. */
  readonly failure: AdminFailure | null;
  readonly retry: () => void;
  /** Pending rows are being re-read (shows "Updating"). */
  readonly isPolling: boolean;
  /** The polite region's text: counts after a filter change or Load more, and status changes. */
  readonly announcement: string;
}

/** The next page's offset: every row received so far (offset paging, research R4). */
function nextOffset(last: OrdersPage, all: readonly OrdersPage[]): number | undefined {
  return last.hasNextPage ? all.reduce((sum, page) => sum + page.items.length, 0) : undefined;
}

const hasPending = (rows: readonly OrderSummary[]) =>
  rows.some((row) => isPendingStatus(row.status));

/** The pending rows' ids, so the polling back-off restarts when one of them changes. */
const pendingKey = (rows: readonly OrderSummary[]) =>
  rows
    .filter((row) => isPendingStatus(row.status))
    .map((row) => row.orderId)
    .join(',');

interface CountAnnouncement {
  readonly status: OrderStatusFilter | undefined;
  /** Rows shown when last seen; `null` before the first answer (never announced). */
  readonly shown: number | null;
  readonly statusMessage: string;
  readonly message: string;
}

/**
 * Every order on the platform for an administrator (research R3–R5, R8): an infinite query over
 * `AdminOrders` (no `customerId`), 20 at a time, filtered by the service. Rows are de-duplicated by
 * id across pages. While any shown row is `PENDING` the loaded pages are re-read on the shared
 * back-off, paused while the tab is hidden. A `forbidden` answer, even after earlier pages, gives
 * `forbidden` with no rows.
 */
export function useAdminOrders(status: OrderStatusFilter | undefined): UseAdminOrdersResult {
  const client = useQueryClient();
  const key = adminKeys.orders(status);

  // The cached rows decide the schedule, read before the query so the schedule is current.
  const cached = client.getQueryData<InfiniteData<OrdersPage, number>>(key);
  const cachedRows = cached ? uniqueOrders(cached.pages) : [];
  const polling = usePendingPolling({
    active: hasPending(cachedRows),
    watch: pendingKey(cachedRows),
  });

  const query = useInfiniteQuery({
    queryKey: key,
    queryFn: ({ pageParam, signal }) => listAllOrders({ status, offset: pageParam }, { signal }),
    initialPageParam: 0,
    getNextPageParam: nextOffset,
    // Fresh for 30 s and re-read on focus: other customers' orders change without a signal here.
    // While a shown row is pending, the polling schedule decides instead (FR-062).
    staleTime: 30_000,
    refetchOnWindowFocus: polling.refetchOnWindowFocus,
    refetchInterval: polling.refetchInterval,
    refetchIntervalInBackground: false,
  });
  const { data, fetchNextPage, refetch } = query;

  // A failed "Load more" keeps the rows, unless the service now refuses access (research R8).
  const pageFailure = query.isFetchNextPageError ? adminFailure(query.error) : null;
  const viewError = pageFailure !== null && pageFailure.kind !== 'forbidden' ? null : query.error;
  const view = resolveView({ isPending: query.isPending, error: viewError, hasData: !!data });
  const allRows = useMemo(() => (data ? uniqueOrders(data.pages) : []), [data]);
  const rows = view === 'success' ? allRows : [];
  const totalCount = data?.pages.at(-1)?.totalCount ?? 0;

  const [loadedFrom, setLoadedFrom] = useState<{
    status: OrderStatusFilter | undefined;
    count: number;
  } | null>(null);
  const loadMore = useCallback(() => {
    if (query.isFetchingNextPage) return;
    setLoadedFrom({ status, count: allRows.length });
    void fetchNextPage();
  }, [allRows.length, fetchNextPage, query.isFetchingNextPage, status]);
  const retryNextPage = useCallback(() => {
    void fetchNextPage();
  }, [fetchNextPage]);
  const retry = useCallback(() => {
    void refetch();
  }, [refetch]);

  const statusMessage = useStatusAnnouncements(rows);
  const [announced, setAnnounced] = useState<CountAnnouncement>(() => ({
    status,
    shown: null,
    statusMessage,
    message: '',
  }));
  // Derived state, adjusted while rendering: only when something changed.
  let next = announced;
  if (statusMessage !== next.statusMessage) {
    next = { ...next, statusMessage, message: statusMessage };
  }
  if (view === 'success' && (status !== next.status || rows.length !== next.shown)) {
    const silent = (next.shown === null && status === next.status) || rows.length === 0;
    const message = silent ? next.message : showingCount(rows.length, totalCount);
    next = { ...next, status, shown: rows.length, message };
  }
  if (next !== announced) setAnnounced(next);

  const firstNewRowId =
    loadedFrom !== null && loadedFrom.status === status && !query.isFetchingNextPage
      ? (rows[loadedFrom.count]?.orderId ?? null)
      : null;

  let state: AdminOrdersState = view;
  if (view === 'success' && allRows.length === 0) state = 'empty';

  return {
    state,
    rows,
    totalCount: view === 'success' ? totalCount : 0,
    hasNextPage: view === 'success' && query.hasNextPage,
    isFetchingNextPage: query.isFetchingNextPage,
    loadMore,
    nextPageError: view === 'success' ? pageFailure : null,
    retryNextPage,
    firstNewRowId,
    failure: view === 'error' || view === 'forbidden' ? adminFailure(viewError) : null,
    retry,
    isPolling: view === 'success' && polling.isPolling && hasPending(rows),
    announcement: next.message,
  };
}
