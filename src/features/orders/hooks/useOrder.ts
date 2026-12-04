import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useCallback, useEffect } from 'react';
import { z } from 'zod';
import { ApiError } from '@/shared/api/errors';
import { getOrderDetail, type OrderDetail } from '@/shared/api/services/orders';
import { isPendingStatus } from '@/shared/lib/orders';
import { usePendingPolling } from '@/shared/lib/usePendingPolling';
import { useSession } from '@/shared/store/session';
import { applyOrderUpdate } from '../lib/applyOrderUpdate';
import { ordersKeys } from '../ordersKeys';

export type OrderViewState = 'loading' | 'notFound' | 'forbidden' | 'error' | 'order';

export interface UseOrderResult {
  readonly state: OrderViewState;
  /** The order, in the `order` state. */
  readonly order: OrderDetail | null;
  /** Why the first read failed, in the `error` state. */
  readonly error: ApiError | null;
  /** Reads the order again (from not found or error, or after a failed check). */
  readonly retry: () => void;
  /** Why the last background check failed while the order stays shown; `null` otherwise. */
  readonly checkError: ApiError | null;
  /** The order is being checked for changes (shows "Updating"). */
  readonly isPolling: boolean;
}

const isUuid = (id: string): boolean => z.uuid().safeParse(id).success;

function asApiError(error: unknown): ApiError {
  return error instanceof ApiError
    ? error
    : new ApiError({ status: 0, code: 'UNKNOWN', messageKey: 'server' });
}

/** The answer is the customer's own order. */
function isOwn(
  data: OrderDetail | null | undefined,
  customerId: string | null,
): data is OrderDetail {
  return data !== undefined && data !== null && data.customerId === customerId;
}

/**
 * One order of the signed-in customer (research R5, R6, R12). The id must be a UUID and the user
 * must have a customer account, otherwise the order is not found without a request. An unknown
 * order (`null`), an id Orders refuses (`BAD_USER_INPUT`) and another customer's order (possible
 * with an ADMIN token) are all the same "not found". While the order is `PENDING` it is read again
 * on the shared back-off (`usePendingPolling`), paused while the tab is hidden; each answer is
 * written into the cached list rows too, and a failed check stops checking but keeps the order.
 */
export function useOrder(orderId: string): UseOrderResult {
  const client = useQueryClient();
  const { profile } = useSession();
  const customerId = profile?.customerId ?? null;
  const enabled = customerId !== null && isUuid(orderId);
  const key = ordersKeys.detail(orderId);

  // The cached answer decides the schedule, read before the query so the schedule is current.
  const cached = client.getQueryData<OrderDetail | null>(key);
  const cachedStatus = isOwn(cached, customerId) ? cached.status : null;
  const polling = usePendingPolling({
    active: enabled && cachedStatus !== null && isPendingStatus(cachedStatus),
    watch: cachedStatus,
  });

  const query = useQuery({
    queryKey: key,
    queryFn: ({ signal }) => getOrderDetail(orderId, { signal }),
    enabled,
    staleTime: 0,
    refetchInterval: polling.refetchInterval,
    refetchIntervalInBackground: false,
    refetchOnWindowFocus: polling.refetchOnWindowFocus,
  });
  const { data, refetch } = query;

  // Keep the customer's cached list rows in step with every answer.
  useEffect(() => {
    if (isOwn(data, customerId)) applyOrderUpdate(client, data);
  }, [client, customerId, data]);

  const retry = useCallback(() => {
    if (enabled) void refetch();
  }, [enabled, refetch]);

  const base = { order: null, error: null, retry, checkError: null, isPolling: false };
  if (!enabled) return { ...base, state: 'notFound' };
  if (data !== undefined) {
    if (!isOwn(data, customerId)) return { ...base, state: 'notFound' };
    const checkError = query.isError ? asApiError(query.error) : null;
    return {
      ...base,
      state: 'order',
      order: data,
      checkError,
      isPolling: polling.isPolling && isPendingStatus(data.status) && checkError === null,
    };
  }
  if (query.isError) {
    const error = asApiError(query.error);
    if (error.code === 'BAD_USER_INPUT') return { ...base, state: 'notFound' };
    if (error.code === 'FORBIDDEN') return { ...base, state: 'forbidden' };
    return { ...base, state: 'error', error };
  }
  return { ...base, state: 'loading' };
}
