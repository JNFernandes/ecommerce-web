import { ORDERS_QUERY_ROOT } from '@/shared/api/services/orders';

/**
 * The checkout feature's TanStack Query key factory. Built on `ORDERS_QUERY_ROOT`, so invalidating
 * the root after a placement also reaches these reads.
 */
export const checkoutKeys = {
  placedOrder: (id: string) => [...ORDERS_QUERY_ROOT, 'placed', id] as const,
};
