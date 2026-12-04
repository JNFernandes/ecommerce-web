import { useCallback } from 'react';
import { useSearchParams } from 'react-router';
import type { OrderStatusFilter } from '@/shared/api/services/orders';
import { statusFilterOf } from '../lib/statusFilter';

export interface UseAdminOrdersFilterResult {
  /** The status filter; `undefined` for All. */
  readonly status: OrderStatusFilter | undefined;
  readonly selectStatus: (status: OrderStatusFilter | undefined) => void;
}

/**
 * The All orders status filter, kept in the URL (data-model "OrdersStatusFilter"):
 * `?status=PENDING|CONFIRMED|CANCELLED`, absent or unknown meaning All. Selecting pushes a history
 * entry, so Back returns to the previous filter; other parameters are kept.
 */
export function useAdminOrdersFilter(): UseAdminOrdersFilterResult {
  const [params, setParams] = useSearchParams();
  const status = statusFilterOf(params.get('status'));
  const selectStatus = useCallback(
    (next: OrderStatusFilter | undefined) => {
      setParams((previous) => {
        const updated = new URLSearchParams(previous);
        if (next === undefined) updated.delete('status');
        else updated.set('status', next);
        return updated;
      });
    },
    [setParams],
  );
  return { status, selectStatus };
}
