import { AI_USAGE_QUERY_ROOT, type UsageGrouping } from '@/shared/api/services/aiUsage';
import { ORDERS_QUERY_ROOT, type OrderStatusFilter } from '@/shared/api/services/orders';

/**
 * The admin feature's single key factory (principle I, research R14). Order keys build on
 * `ORDERS_QUERY_ROOT` with `'admin'` second, so they never share an entry with a customer's
 * `['orders', 'detail', id]` while a placement's invalidation of the root still reaches them.
 * Usage keys build on `AI_USAGE_QUERY_ROOT`. Ending the session clears them all.
 */
export const adminKeys = {
  orders: (status?: OrderStatusFilter) =>
    [...ORDERS_QUERY_ROOT, 'admin', 'list', status ?? 'all'] as const,
  ordersOverview: () => [...ORDERS_QUERY_ROOT, 'admin', 'overview'] as const,
  order: (orderId: string) => [...ORDERS_QUERY_ROOT, 'admin', 'detail', orderId] as const,
  usage: (query: { readonly from: string; readonly to: string; readonly groupBy: UsageGrouping }) =>
    [...AI_USAGE_QUERY_ROOT, 'summary', query.from, query.to, query.groupBy] as const,
};
