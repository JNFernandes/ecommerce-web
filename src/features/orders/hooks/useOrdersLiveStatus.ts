import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useCallback, useEffect, useMemo, useRef } from 'react';
import { ApiError } from '@/shared/api/errors';
import {
  getOrderDetail,
  listPendingOrderIds,
  type OrderSummary,
} from '@/shared/api/services/orders';
import { isPendingStatus } from '@/shared/lib/orders';
import { usePendingPolling } from '@/shared/lib/usePendingPolling';
import { useSession } from '@/shared/store/session';
import { applyOrderUpdate } from '../lib/applyOrderUpdate';
import { ordersKeys } from '../ordersKeys';

export interface UseOrdersLiveStatusResult {
  /** Some shown order is pending and the tab is visible: shows "Updating". */
  readonly isPolling: boolean;
  /** Why the last check failed (checking has stopped); `null` otherwise. */
  readonly checkError: ApiError | null;
  /** Checks again at once and restarts the fast interval. */
  readonly retry: () => void;
}

function asApiError(error: unknown): ApiError {
  return error instanceof ApiError
    ? error
    : new ApiError({ status: 0, code: 'UNKNOWN', messageKey: 'server' });
}

/**
 * Live status for the shown rows of the Orders list (research R3, R4, R12). While a shown row is
 * `PENDING`, one "pending watch" request per check lists the customer's pending ids; each shown
 * pending order missing from that answer is read once and patched in place into the cached list
 * pages and its detail (`applyOrderUpdate`). Checks follow the shared back-off, pause while the
 * tab is hidden and stop on the first failure until `retry`.
 */
export function useOrdersLiveStatus(rows: readonly OrderSummary[]): UseOrdersLiveStatusResult {
  const client = useQueryClient();
  const { profile } = useSession();
  const customerId = profile?.customerId ?? null;

  const pendingIds = useMemo(
    () => rows.filter((row) => isPendingStatus(row.status)).map((row) => row.orderId),
    [rows],
  );
  const pendingRef = useRef(pendingIds);
  useEffect(() => {
    pendingRef.current = pendingIds;
  }, [pendingIds]);

  const active = customerId !== null && pendingIds.length > 0;
  const polling = usePendingPolling({ active, watch: pendingIds.join(',') });

  const query = useQuery({
    queryKey: ordersKeys.pendingWatch(customerId ?? ''),
    queryFn: async ({ signal }) => {
      const owner = customerId ?? '';
      const watched = await listPendingOrderIds(owner, { signal });
      const stillPending = new Set(
        watched.filter((entry) => entry.customerId === owner).map((entry) => entry.orderId),
      );
      const changed = pendingRef.current.filter((orderId) => !stillPending.has(orderId));
      for (const orderId of changed) {
        const order = await getOrderDetail(orderId, { signal });
        if (order !== null && order.customerId === owner) applyOrderUpdate(client, order);
      }
      return watched;
    },
    enabled: active,
    staleTime: 0,
    refetchInterval: polling.refetchInterval,
    refetchIntervalInBackground: false,
    refetchOnWindowFocus: polling.refetchOnWindowFocus,
  });

  const { refetch } = query;
  const retry = useCallback(() => {
    void refetch();
  }, [refetch]);

  const checkError = active && query.isError ? asApiError(query.error) : null;
  return { isPolling: polling.isPolling && checkError === null, checkError, retry };
}
