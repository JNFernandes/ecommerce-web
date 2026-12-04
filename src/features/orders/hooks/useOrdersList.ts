import { useInfiniteQuery } from '@tanstack/react-query';
import { useCallback, useMemo, useState } from 'react';
import { ApiError } from '@/shared/api/errors';
import { listMyOrders, type OrderSummary, type OrdersPage } from '@/shared/api/services/orders';
import { dedupeOrders } from '@/shared/lib/orders';
import { useSession } from '@/shared/store/session';
import { filterOf, type OrdersTab } from '../lib/tabs';
import { ordersKeys } from '../ordersKeys';

export type OrdersListState = 'loading' | 'error' | 'empty' | 'success';

export interface UseOrdersListResult {
  readonly state: OrdersListState;
  /** The customer's own orders, newest first, each once. */
  readonly rows: readonly OrderSummary[];
  /** Why the first page failed, in the `error` state. */
  readonly error: ApiError | null;
  /** The account may not read orders (`FORBIDDEN`): no retry is offered. */
  readonly isForbidden: boolean;
  readonly retry: () => void;
  readonly hasNextPage: boolean;
  readonly isFetchingNextPage: boolean;
  readonly loadMore: () => void;
  /** Why the last "Load more" failed; the rows already shown stay. */
  readonly nextPageError: ApiError | null;
  readonly retryNextPage: () => void;
  /** After "Load more": the first row that page added (the focus target), else `null`. */
  readonly firstNewRowId: string | null;
}

function asApiError(error: unknown): ApiError {
  return error instanceof ApiError
    ? error
    : new ApiError({ status: 0, code: 'UNKNOWN', messageKey: 'server' });
}

/** The next page's offset: every row received so far, before any filtering (research R2). */
function nextOffset(last: OrdersPage, all: readonly OrdersPage[]): number | undefined {
  return last.hasNextPage ? all.reduce((sum, page) => sum + page.items.length, 0) : undefined;
}

/**
 * The signed-in customer's orders for one tab (research R2, R6, R11): an infinite query over
 * Orders' offset pages, 20 at a time, scoped by the session's `customerId` (sent as a variable
 * and enforced again here). Without a customer account nothing is sent and the list is empty.
 */
export function useOrdersList(tab: OrdersTab): UseOrdersListResult {
  const { profile } = useSession();
  const customerId = profile?.customerId ?? null;
  const query = useInfiniteQuery({
    queryKey: ordersKeys.list(customerId ?? '', tab),
    queryFn: ({ pageParam, signal }) =>
      listMyOrders(
        { customerId: customerId ?? '', status: filterOf(tab), offset: pageParam },
        { signal },
      ),
    initialPageParam: 0,
    getNextPageParam: nextOffset,
    enabled: customerId !== null,
    // Fresh for 30 s and re-read on focus; pending rows are kept live by `useOrdersLiveStatus`.
    staleTime: 30_000,
    refetchOnWindowFocus: true,
  });
  const { data, fetchNextPage, refetch } = query;

  const rows = useMemo(
    () => (customerId !== null && data ? dedupeOrders(data.pages, customerId) : []),
    [customerId, data],
  );

  // How many rows were shown when "Load more" was chosen, per tab.
  const [loadedFrom, setLoadedFrom] = useState<{ tab: OrdersTab; count: number } | null>(null);
  const loadMore = useCallback(() => {
    if (query.isFetchingNextPage) return;
    setLoadedFrom({ tab, count: rows.length });
    void fetchNextPage();
  }, [fetchNextPage, query.isFetchingNextPage, rows.length, tab]);
  const retryNextPage = useCallback(() => {
    void fetchNextPage();
  }, [fetchNextPage]);
  const retry = useCallback(() => {
    void refetch();
  }, [refetch]);

  const firstNewRowId =
    loadedFrom?.tab === tab && !query.isFetchingNextPage
      ? (rows[loadedFrom.count]?.orderId ?? null)
      : null;
  const error = query.isError && !data ? asApiError(query.error) : null;

  let state: OrdersListState;
  if (customerId === null) state = 'empty';
  else if (data) state = rows.length > 0 ? 'success' : 'empty';
  else if (error) state = 'error';
  else state = 'loading';

  return {
    state,
    rows,
    error,
    isForbidden: error?.code === 'FORBIDDEN',
    retry,
    hasNextPage: data ? query.hasNextPage : false,
    isFetchingNextPage: query.isFetchingNextPage,
    loadMore,
    nextPageError: query.isFetchNextPageError ? asApiError(query.error) : null,
    retryNextPage,
    firstNewRowId,
  };
}
