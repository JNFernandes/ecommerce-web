import type { ReactNode } from 'react';
import type { OrderDetail } from '@/shared/api/services/orders';
import { formatAmount } from '@/shared/lib/money';
import { formatDateTime } from '@/shared/lib/time';
import { StatusBadge } from '@/shared/ui/StatusBadge';
import {
  COLUMN_CUSTOMER,
  COLUMN_PLACED,
  COLUMN_STATUS,
  COLUMN_TOTAL,
  SUMMARY_CANCELLED,
  SUMMARY_CONFIRMED,
  SUMMARY_REASON,
} from '../lib/copy';
import { NotAvailable, ShortId } from './cells';

export interface AdminOrderSummaryProps {
  readonly order: OrderDetail;
}

function Entry({ term, children }: { readonly term: string; readonly children: ReactNode }) {
  return (
    <div className="flex flex-col gap-1">
      <dt className="text-sm text-ink-soft">{term}</dt>
      <dd className="text-base break-words text-ink">{children}</dd>
    </div>
  );
}

const timeOrMissing = (iso: string | null) =>
  iso === null ? <NotAvailable /> : formatDateTime(iso);

/**
 * One order's facts as Orders returned them (contracts/ui.md "Order"): status, customer, placed,
 * the confirmed or cancelled time (only the one that applies), the cancellation reason as plain
 * text, and the total. Read-only: no action of any kind (FR-006).
 */
export function AdminOrderSummary({ order }: AdminOrderSummaryProps) {
  return (
    <dl className="grid gap-4 rounded-panel border border-line bg-paper p-6 sm:grid-cols-2">
      <Entry term={COLUMN_STATUS}>
        <StatusBadge status={order.status} />
      </Entry>
      <Entry term={COLUMN_CUSTOMER}>
        <ShortId id={order.customerId} />
      </Entry>
      <Entry term={COLUMN_PLACED}>{timeOrMissing(order.placedAt)}</Entry>
      {order.status === 'CONFIRMED' ? (
        <Entry term={SUMMARY_CONFIRMED}>{timeOrMissing(order.confirmedAt)}</Entry>
      ) : null}
      {order.status === 'CANCELLED' ? (
        <Entry term={SUMMARY_CANCELLED}>{timeOrMissing(order.cancelledAt)}</Entry>
      ) : null}
      {order.cancellationReason ? (
        <Entry term={SUMMARY_REASON}>{order.cancellationReason}</Entry>
      ) : null}
      <Entry term={COLUMN_TOTAL}>
        {order.totalAmount === null ? (
          <NotAvailable />
        ) : (
          <span className="tabular-nums">{formatAmount(order.totalAmount)}</span>
        )}
      </Entry>
    </dl>
  );
}
