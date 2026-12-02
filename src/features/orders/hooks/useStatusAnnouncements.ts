import { useState } from 'react';
import { statusChangeMessage } from '@/shared/lib/orders';

/** What the announcements follow of an order. */
export interface AnnouncedOrder {
  readonly orderId: string;
  readonly status: string;
}

interface Announcements {
  /** The last status seen per order id. */
  readonly seen: ReadonlyMap<string, string>;
  readonly message: string;
}

const seenOf = (orders: readonly AnnouncedOrder[]): ReadonlyMap<string, string> =>
  new Map(orders.map(({ orderId, status }) => [orderId, status]));

/**
 * The text of a page's polite live region (research R9): "Order {SHORT} is now confirmed" (or
 * cancelled, or "status changed") when a shown order's status differs from the last status seen
 * for that order id. An order seen for the first time is never announced, an equal status is never
 * announced again, and changes seen together are joined into one message. Statuses are remembered
 * by id, so paging and tab changes do not re-announce an order.
 */
export function useStatusAnnouncements(orders: readonly AnnouncedOrder[]): string {
  const [state, setState] = useState<Announcements>(() => ({
    seen: seenOf(orders),
    message: '',
  }));

  // Derived state, adjusted while rendering (React's documented pattern): only when something new
  // was seen, so the next render finds nothing to adjust.
  const changes: string[] = [];
  let next: Map<string, string> | null = null;
  for (const { orderId, status } of orders) {
    const previous = state.seen.get(orderId);
    if (previous === status) continue;
    if (previous !== undefined) changes.push(statusChangeMessage(orderId, status));
    next ??= new Map(state.seen);
    next.set(orderId, status);
  }
  if (next !== null) {
    const message = changes.length > 0 ? changes.join('. ') : state.message;
    setState({ seen: next, message });
    return message;
  }
  return state.message;
}
