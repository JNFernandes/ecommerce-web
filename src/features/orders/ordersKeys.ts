import { ORDERS_QUERY_ROOT } from '@/shared/api/services/orders';
import type { OrdersTab } from './lib/tabs';

/**
 * The orders feature's single key factory (principle I), built on `ORDERS_QUERY_ROOT` so a
 * placement's invalidation reaches every orders read. Customer-scoped keys carry the customer id,
 * so one user's cache is never shown to another.
 */
export const ordersKeys = {
  all: ORDERS_QUERY_ROOT,
  lists: (customerId: string) => [...ORDERS_QUERY_ROOT, 'list', customerId] as const,
  list: (customerId: string, tab: OrdersTab) =>
    [...ORDERS_QUERY_ROOT, 'list', customerId, tab] as const,
  pendingWatch: (customerId: string) =>
    [...ORDERS_QUERY_ROOT, 'pending-watch', customerId] as const,
  detail: (orderId: string) => [...ORDERS_QUERY_ROOT, 'detail', orderId] as const,
  orderNotifications: (orderId: string) =>
    [...ORDERS_QUERY_ROOT, 'notifications', orderId] as const,
  product: (productId: string) => [...ORDERS_QUERY_ROOT, 'product', productId] as const,
};
