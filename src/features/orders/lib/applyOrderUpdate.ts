import type { InfiniteData, QueryClient } from '@tanstack/react-query';
import type { OrderDetail, OrderSummary, OrdersPage } from '@/shared/api/services/orders';
import { ordersKeys } from '../ordersKeys';

/** The list row an order reads as. */
function summaryOf(order: OrderDetail): OrderSummary {
  return {
    orderId: order.orderId,
    customerId: order.customerId,
    status: order.status,
    placedAt: order.placedAt,
    totalAmount: order.totalAmount,
    items: order.items === null ? null : order.items.map(({ quantity }) => ({ quantity })),
  };
}

function sameJson(a: unknown, b: unknown): boolean {
  return JSON.stringify(a) === JSON.stringify(b);
}

/**
 * Writes a freshly read order into the caches (research R3, R5): the matching row of every cached
 * tab and page of the customer's list is replaced in place (never removed or moved, even when it no
 * longer matches the tab), and the order's detail is set. Caches that already agree are left
 * alone, so a poll that brings nothing new causes no update.
 */
export function applyOrderUpdate(client: QueryClient, order: OrderDetail): void {
  const row = summaryOf(order);
  client.setQueriesData<InfiniteData<OrdersPage, number>>(
    { queryKey: ordersKeys.lists(order.customerId) },
    (data) => {
      if (!data) return undefined;
      const pages = data.pages.map((page) => {
        const index = page.items.findIndex((item) => item.orderId === order.orderId);
        const current = page.items[index];
        if (current === undefined || sameJson(current, row)) return page;
        return { ...page, items: page.items.map((item, i) => (i === index ? row : item)) };
      });
      return pages.some((page, i) => page !== data.pages[i]) ? { ...data, pages } : undefined;
    },
  );
  const detailKey = ordersKeys.detail(order.orderId);
  if (!sameJson(client.getQueryData(detailKey), order)) client.setQueryData(detailKey, order);
}
