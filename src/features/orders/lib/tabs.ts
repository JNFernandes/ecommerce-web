import type { OrderStatusFilter } from '@/shared/api/services/orders';

/** The list's tabs, in display order (contracts/ui.md). `all` has no `?tab=` parameter. */
export const ORDERS_TABS = [
  { id: 'all', label: 'All', filter: undefined },
  { id: 'active', label: 'Active', filter: 'PENDING' },
  { id: 'confirmed', label: 'Confirmed', filter: 'CONFIRMED' },
  { id: 'cancelled', label: 'Cancelled', filter: 'CANCELLED' },
] as const satisfies readonly {
  readonly id: string;
  readonly label: string;
  readonly filter: OrderStatusFilter | undefined;
}[];

export type OrdersTab = (typeof ORDERS_TABS)[number]['id'];

/** The tab a `?tab=` value names; absent or unknown values mean `all`. */
export function tabOf(value: string | null): OrdersTab {
  return ORDERS_TABS.find((tab) => tab.id === value && tab.id !== 'all')?.id ?? 'all';
}

/** The status filter of `tab` (`undefined` for all orders). */
export function filterOf(tab: OrdersTab): OrderStatusFilter | undefined {
  return ORDERS_TABS.find((entry) => entry.id === tab)?.filter;
}
