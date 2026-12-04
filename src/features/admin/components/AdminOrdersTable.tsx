import { useEffect, useRef } from 'react';
import { Link } from 'react-router';
import type { OrderSummary } from '@/shared/api/services/orders';
import { cn } from '@/shared/lib/cn';
import { formatAmount } from '@/shared/lib/money';
import { itemCount } from '@/shared/lib/orders';
import { formatDate } from '@/shared/lib/time';
import { StatusBadge } from '@/shared/ui/StatusBadge';
import { TableScroll } from '@/shared/ui/TableScroll';
import {
  COLUMN_CUSTOMER,
  COLUMN_ITEMS,
  COLUMN_ORDER,
  COLUMN_PLACED,
  COLUMN_STATUS,
  COLUMN_TOTAL,
  ORDERS_TABLE_CAPTION,
  ORDERS_TABLE_LABEL,
} from '../lib/copy';
import {
  headClasses,
  NotAvailable,
  numberClasses,
  ShortId,
  tableClasses,
  tdClasses,
  thClasses,
} from './cells';

export interface AdminOrdersTableProps {
  readonly rows: readonly OrderSummary[];
  /** The row whose order link takes focus (the first one "Load more" added). */
  readonly focusOrderId: string | null;
}

/** The order page of `orderId`, with the id encoded for the path. */
const adminOrderHref = (orderId: string) => `/admin/orders/${encodeURIComponent(orderId)}`;

/**
 * Every customer's orders as a table (contracts/ui.md "All orders"): status, order (a link to its
 * admin page), customer, placed date, item count and total, exactly as Orders returned them. It
 * scrolls inside its own region on narrow screens. Read-only: the only controls are the links.
 */
export function AdminOrdersTable({ rows, focusOrderId }: AdminOrdersTableProps) {
  const links = useRef(new Map<string, HTMLAnchorElement>());
  useEffect(() => {
    if (focusOrderId !== null) links.current.get(focusOrderId)?.focus();
  }, [focusOrderId]);

  return (
    <TableScroll label={ORDERS_TABLE_LABEL}>
      <table className={tableClasses}>
        <caption className="sr-only">{ORDERS_TABLE_CAPTION}</caption>
        <thead className={headClasses}>
          <tr>
            <th scope="col" className={thClasses}>
              {COLUMN_STATUS}
            </th>
            <th scope="col" className={thClasses}>
              {COLUMN_ORDER}
            </th>
            <th scope="col" className={thClasses}>
              {COLUMN_CUSTOMER}
            </th>
            <th scope="col" className={thClasses}>
              {COLUMN_PLACED}
            </th>
            <th scope="col" className={cn(thClasses, numberClasses)}>
              {COLUMN_ITEMS}
            </th>
            <th scope="col" className={cn(thClasses, numberClasses)}>
              {COLUMN_TOTAL}
            </th>
          </tr>
        </thead>
        <tbody>
          {rows.map((order) => {
            const count = itemCount(order.items);
            return (
              <tr key={order.orderId}>
                <td className={tdClasses}>
                  <StatusBadge status={order.status} />
                </td>
                <td className={tdClasses}>
                  <Link
                    ref={(element) => {
                      if (element) links.current.set(order.orderId, element);
                      else links.current.delete(order.orderId);
                    }}
                    to={adminOrderHref(order.orderId)}
                    className="inline-flex min-h-11 min-w-11 items-center text-spruce underline-offset-2 hover:underline"
                  >
                    <ShortId id={order.orderId} />
                  </Link>
                </td>
                <td className={tdClasses}>
                  <ShortId id={order.customerId} />
                </td>
                <td className={cn(tdClasses, 'whitespace-nowrap')}>
                  {order.placedAt === null ? <NotAvailable /> : formatDate(order.placedAt)}
                </td>
                <td className={cn(tdClasses, numberClasses)}>
                  {count === null ? <NotAvailable /> : count}
                </td>
                <td className={cn(tdClasses, numberClasses, 'whitespace-nowrap')}>
                  {order.totalAmount === null ? <NotAvailable /> : formatAmount(order.totalAmount)}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </TableScroll>
  );
}
