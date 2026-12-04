import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useCallback, useMemo } from 'react';
import { z } from 'zod';
import {
  getOrderDetail,
  isMalformedOrderIdError,
  type OrderDetail,
} from '@/shared/api/services/orders';
import { buildOrderTimeline, isPendingStatus } from '@/shared/lib/orders';
import { usePendingPolling } from '@/shared/lib/usePendingPolling';
import { useStatusAnnouncements } from '@/shared/lib/useStatusAnnouncements';
import type { RailStep } from '@/shared/ui/OrderRail';
import { adminKeys } from '../adminKeys';
import { adminFailure, resolveView, type AdminFailure } from '../lib/failure';

export type AdminOrderState = 'loading' | 'notFound' | 'error' | 'forbidden' | 'order';

export interface UseAdminOrderResult {
  readonly state: AdminOrderState;
  /** The order, in the `order` state only. */
  readonly order: OrderDetail | null;
  /** Its timeline from documented times (no refund step: notifications are customer-scoped). */
  readonly timeline: readonly RailStep[];
  /** Why the read failed, in the `error` and `forbidden` states. */
  readonly failure: AdminFailure | null;
  readonly retry: () => void;
  /** A pending order is being re-read (shows "Updating"). */
  readonly isPolling: boolean;
  /** The polite region's text: the order's status changes. */
  readonly announcement: string;
}

const isUuid = (id: string): boolean => z.uuid().safeParse(id).success;

/**
 * Any order on the platform, read-only, for an administrator (research R3, R5, R8). A malformed id
 * is "not found" without a request; so are an unknown order (`null`) and an id Orders refuses
 * (`BAD_USER_INPUT`). While the order is `PENDING` it is read again on the shared back-off, paused
 * while the tab is hidden, and a status change is announced. A `forbidden` answer, even after the
 * order was shown, gives `forbidden` with no order.
 */
export function useAdminOrder(orderId: string): UseAdminOrderResult {
  const client = useQueryClient();
  const enabled = isUuid(orderId);
  const key = adminKeys.order(orderId);

  // The cached answer decides the schedule, read before the query so the schedule is current.
  const cachedStatus = client.getQueryData<OrderDetail | null>(key)?.status ?? null;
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
  const malformed = query.isError && isMalformedOrderIdError(query.error);
  const view = resolveView({
    isPending: query.isPending,
    error: malformed ? null : query.error,
    hasData: data !== undefined,
  });
  const order = view === 'success' && data ? data : null;

  const shown = useMemo(
    () => (order ? [{ orderId: order.orderId, status: order.status }] : []),
    [order],
  );
  const announcement = useStatusAnnouncements(shown);
  const timeline = useMemo(() => (order ? buildOrderTimeline(order, null) : []), [order]);

  const retry = useCallback(() => {
    if (enabled) void refetch();
  }, [enabled, refetch]);

  let state: AdminOrderState;
  if (!enabled || malformed || (view === 'success' && data === null)) state = 'notFound';
  else if (view === 'success') state = 'order';
  else state = view;

  return {
    state,
    order: state === 'order' ? order : null,
    timeline,
    failure: state === 'error' || state === 'forbidden' ? adminFailure(query.error) : null,
    retry,
    isPolling:
      state === 'order' && polling.isPolling && order !== null && isPendingStatus(order.status),
    announcement,
  };
}
