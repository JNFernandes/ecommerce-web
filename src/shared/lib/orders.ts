import type { RailStep } from '@/shared/ui/OrderRail';

/**
 * Pure order helpers shared by the placed screen and the orders feature (specs/004-my-orders
 * data-model). They only read documented fields and never invent a step, a total or a status.
 */

const STATUS_WORDS: Readonly<Record<string, string>> = {
  PENDING: 'Pending',
  CONFIRMED: 'Confirmed',
  CANCELLED: 'Cancelled',
};

/** The first 8 characters of an order id, upper case (`2ef4c203-…` → `2EF4C203`). */
export function shortOrderId(orderId: string): string {
  return orderId.slice(0, 8).toUpperCase();
}

/** True only for `PENDING`; an unknown status is never pending, so it is never polled. */
export function isPendingStatus(status: string): boolean {
  return status === 'PENDING';
}

/** The word shown for a status: Pending, Confirmed, Cancelled, or Unknown for anything else. */
export function statusWord(status: string): string {
  return Object.hasOwn(STATUS_WORDS, status) ? (STATUS_WORDS[status] ?? 'Unknown') : 'Unknown';
}

/** The number of units in an order (sum of quantities), or `null` while the items are unknown. */
export function itemCount(items: readonly { readonly quantity: number }[] | null): number | null {
  if (items === null) return null;
  return items.reduce((sum, item) => sum + item.quantity, 0);
}

/** The polite announcement for an order whose status just changed to `status`. */
export function statusChangeMessage(orderId: string, status: string): string {
  const short = shortOrderId(orderId);
  if (status === 'CONFIRMED') return `Order ${short} is now confirmed`;
  if (status === 'CANCELLED') return `Order ${short} is now cancelled`;
  return `Order ${short} status changed`;
}

/** The order fields the timeline is built from. */
export interface TimelineOrder {
  readonly status: string;
  readonly placedAt: string | null;
  readonly confirmedAt: string | null;
  readonly cancelledAt: string | null;
}

/**
 * The order's timeline from documented times only (data-model "TimelineStep", A-17): the placed
 * step, then one step for the status, plus "Payment refunded" for a cancelled order with a refund
 * notification. No other step is ever produced.
 */
export function buildOrderTimeline(order: TimelineOrder, refundedAt: string | null): RailStep[] {
  const placed: RailStep = {
    id: 'placed',
    at: order.placedAt,
    title: 'Order placed',
    source: 'Orders',
    state: 'done',
  };
  switch (order.status) {
    case 'PENDING':
      return [
        placed,
        {
          id: 'waiting',
          at: null,
          title: 'Confirming payment and stock',
          source: 'We are confirming payment and stock',
          state: 'pending',
        },
      ];
    case 'CONFIRMED':
      return [
        placed,
        {
          id: 'confirmed',
          at: order.confirmedAt,
          title: 'Confirmed',
          source: 'Orders',
          state: 'done',
        },
      ];
    case 'CANCELLED': {
      const steps: RailStep[] = [
        placed,
        {
          id: 'cancelled',
          at: order.cancelledAt,
          title: 'Cancelled',
          source: 'Orders',
          state: 'failed',
        },
      ];
      if (refundedAt !== null) {
        steps.push({
          id: 'refunded',
          at: refundedAt,
          title: 'Payment refunded',
          source: 'Payments',
          state: 'done',
        });
      }
      return steps;
    }
    default:
      return [
        placed,
        { id: 'unknown', at: null, title: 'Status: Unknown', source: 'Orders', state: 'terminal' },
      ];
  }
}

/** The notification fields the order page reads (contracts/notifications-api.md). */
export interface NoticeItem {
  readonly customerId: string;
  readonly orderId: string | null;
  readonly type: string;
  readonly message: string;
  readonly createdAt: string;
}

export interface OrderExplanation {
  readonly message: string;
  readonly createdAt: string;
}

export interface OrderNotices {
  readonly explanation: OrderExplanation | null;
  readonly refundedAt: string | null;
}

/**
 * The explanation and the refund time of one order, from notifications listed newest first
 * (A-18): the first matching `ORDER_FAILURE_EXPLANATION` and `PAYMENT_REFUNDED` win. Items of
 * another customer or order, and unknown types, are ignored.
 */
export function deriveOrderNotices(
  items: readonly NoticeItem[],
  scope: { readonly customerId: string; readonly orderId: string },
): OrderNotices {
  const own = items.filter(
    (item) => item.customerId === scope.customerId && item.orderId === scope.orderId,
  );
  const explanation = own.find((item) => item.type === 'ORDER_FAILURE_EXPLANATION');
  const refund = own.find((item) => item.type === 'PAYMENT_REFUNDED');
  return {
    explanation: explanation
      ? { message: explanation.message, createdAt: explanation.createdAt }
      : null,
    refundedAt: refund ? refund.createdAt : null,
  };
}

/** The label that marks assistant-written text (principle III transparency). */
export const EXPLANATION_LABEL = 'Written by the assistant from the order events';

export type CancellationOutcome =
  | { readonly kind: 'explained'; readonly text: string; readonly label: string }
  | { readonly kind: 'reason'; readonly text: string }
  | { readonly kind: 'plain' };

/**
 * Why a cancelled order was cancelled: the assistant's explanation when there is one, else the
 * cancellation reason, else a plain message. An empty reason counts as none.
 */
export function cancellationOutcome(
  order: { readonly cancellationReason: string | null },
  explanation: OrderExplanation | null,
): CancellationOutcome {
  if (explanation)
    return { kind: 'explained', text: explanation.message, label: EXPLANATION_LABEL };
  if (order.cancellationReason) return { kind: 'reason', text: order.cancellationReason };
  return { kind: 'plain' };
}

/**
 * The rows of a paged order list: pages flattened in order, each order kept at its first
 * occurrence (offset paging can repeat one when an order is placed meanwhile). No customer filter:
 * the admin list (US-07) shows every customer's orders.
 */
export function uniqueOrders<T extends { readonly orderId: string }>(
  pages: readonly { readonly items: readonly T[] }[],
): T[] {
  const seen = new Set<string>();
  const rows: T[] = [];
  for (const page of pages) {
    for (const order of page.items) {
      if (seen.has(order.orderId)) continue;
      seen.add(order.orderId);
      rows.push(order);
    }
  }
  return rows;
}

/**
 * The rows of the customer's paged order list: `uniqueOrders`, with orders of another customer
 * dropped.
 */
export function dedupeOrders<T extends { readonly orderId: string; readonly customerId: string }>(
  pages: readonly { readonly items: readonly T[] }[],
  customerId: string,
): T[] {
  return uniqueOrders(pages).filter((order) => order.customerId === customerId);
}
