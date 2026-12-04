import { ORDER_STATUSES, type OrderStatusFilter } from '@/shared/api/services/orders';

/**
 * The status a `?status=` value filters by: exactly `PENDING`, `CONFIRMED` or `CANCELLED`.
 * Anything else (absent, lower case, unknown, `__proto__`) means All, so nothing unknown is ever
 * sent to Orders.
 */
export function statusFilterOf(param: string | null): OrderStatusFilter | undefined {
  return ORDER_STATUSES.find((status) => status === param);
}
