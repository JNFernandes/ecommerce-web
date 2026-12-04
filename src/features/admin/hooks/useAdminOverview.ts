import { useQuery } from '@tanstack/react-query';
import { useCallback, useState } from 'react';
import { getUsageSummary, type UsageMeasures } from '@/shared/api/services/aiUsage';
import { listAllOrders } from '@/shared/api/services/orders';
import { adminKeys } from '../adminKeys';
import { adminFailure, resolveView, type AdminFailure, type AdminView } from '../lib/failure';
import { countByStatus, type StatusCounts } from '../lib/statusCounts';
import { utcToday } from '../lib/usageRange';

export interface OverviewOrders {
  readonly state: AdminView | 'empty';
  /** Counts over the newest page, in the `success` state only. */
  readonly counts: StatusCounts | null;
  readonly failure: AdminFailure | null;
  readonly retry: () => void;
}

export interface OverviewUsage {
  /** No `empty`: zero calls today is a value, shown as "0" (contracts/ui.md "Overview"). */
  readonly state: AdminView;
  /** Today's totals, in the `success` state only. */
  readonly totals: UsageMeasures | null;
  readonly failure: AdminFailure | null;
  readonly retry: () => void;
}

export interface UseAdminOverviewResult {
  readonly orders: OverviewOrders;
  /** Feeds both the Assistant and the Guardrails cards (one read, research R13). */
  readonly usage: OverviewUsage;
}

const failureOf = (view: AdminView, error: unknown) =>
  view === 'error' || view === 'forbidden' ? adminFailure(error) : null;

/**
 * The Overview's data (research R13): two independent reads, so one failing never hides the
 * other. Orders: the newest page of every order, counted by status. Usage: today's UTC day grouped
 * by day, whose totals give calls, cost and guardrail blocks. "Today" is fixed at mount. No
 * polling. A `forbidden` answer gives that read no data.
 */
export function useAdminOverview(): UseAdminOverviewResult {
  const [today] = useState(() => utcToday(Date.now()));

  const ordersQuery = useQuery({
    queryKey: adminKeys.ordersOverview(),
    queryFn: ({ signal }) => listAllOrders({ offset: 0 }, { signal }),
    // A snapshot of the newest orders: fresh for 30 s, re-read on focus, never polled.
    staleTime: 30_000,
    refetchOnWindowFocus: true,
  });
  const usageQuery = useQuery({
    queryKey: adminKeys.usage({ from: today, to: today, groupBy: 'day' }),
    queryFn: ({ signal }) =>
      getUsageSummary({ from: today, to: today, groupBy: 'day' }, { signal }),
    // Today's usage totals: fresh for 30 s, re-read on focus, never polled.
    staleTime: 30_000,
    refetchOnWindowFocus: true,
  });

  const refetchOrders = ordersQuery.refetch;
  const retryOrders = useCallback(() => {
    void refetchOrders();
  }, [refetchOrders]);
  const refetchUsage = usageQuery.refetch;
  const retryUsage = useCallback(() => {
    void refetchUsage();
  }, [refetchUsage]);

  const ordersView = resolveView({
    isPending: ordersQuery.isPending,
    error: ordersQuery.error,
    hasData: ordersQuery.data !== undefined,
  });
  const page = ordersView === 'success' ? ordersQuery.data : undefined;
  const counts = page ? countByStatus(page.items, page.totalCount) : null;

  const usageView = resolveView({
    isPending: usageQuery.isPending,
    error: usageQuery.error,
    hasData: usageQuery.data !== undefined,
  });
  const totals = usageView === 'success' ? (usageQuery.data?.totals ?? null) : null;

  return {
    orders: {
      state: counts !== null && counts.totalCount === 0 ? 'empty' : ordersView,
      counts,
      failure: failureOf(ordersView, ordersQuery.error),
      retry: retryOrders,
    },
    usage: {
      state: usageView,
      totals,
      failure: failureOf(usageView, usageQuery.error),
      retry: retryUsage,
    },
  };
}
