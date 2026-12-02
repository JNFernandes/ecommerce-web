import { useCallback } from 'react';
import { useSearchParams } from 'react-router';
import type { OrderStatusFilter } from '@/shared/api/services/orders';
import { filterOf, tabOf, type OrdersTab } from '../lib/tabs';

export interface UseOrdersTabResult {
  readonly tab: OrdersTab;
  /** The status the tab filters by; `undefined` for all orders. */
  readonly filter: OrderStatusFilter | undefined;
  readonly selectTab: (tab: OrdersTab) => void;
}

/**
 * The list's tab, kept in the URL (research R10): `?tab=active|confirmed|cancelled`, absent or
 * unknown meaning all. Selecting a tab pushes a history entry so Back and Forward move between
 * tabs; other parameters are kept.
 */
export function useOrdersTab(): UseOrdersTabResult {
  const [params, setParams] = useSearchParams();
  const tab = tabOf(params.get('tab'));
  const selectTab = useCallback(
    (next: OrdersTab) => {
      setParams(
        (previous) => {
          const updated = new URLSearchParams(previous);
          if (next === 'all') updated.delete('tab');
          else updated.set('tab', next);
          return updated;
        },
        { replace: false },
      );
    },
    [setParams],
  );
  return { tab, filter: filterOf(tab), selectTab };
}
