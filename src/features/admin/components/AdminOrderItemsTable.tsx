import type { OrderItem } from '@/shared/api/services/orders';
import { cn } from '@/shared/lib/cn';
import { formatAmount } from '@/shared/lib/money';
import { TableScroll } from '@/shared/ui/TableScroll';
import {
  COLUMN_PRODUCT,
  COLUMN_QUANTITY,
  COLUMN_SUBTOTAL,
  COLUMN_TOTAL,
  COLUMN_UNIT_PRICE,
  ITEMS_NOT_AVAILABLE,
  ITEMS_TABLE_CAPTION,
  ITEMS_TABLE_LABEL,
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

export interface AdminOrderItemsTableProps {
  /** The order's items, or `null` while the read model has not filled them in. */
  readonly items: readonly OrderItem[] | null;
  readonly totalAmount: number | null;
}

const COLUMNS = [COLUMN_PRODUCT, COLUMN_QUANTITY, COLUMN_UNIT_PRICE, COLUMN_SUBTOTAL] as const;

/**
 * One order's items as Orders returned them (contracts/ui.md "Order"): product reference,
 * quantity, unit price and subtotal, with the order's `totalAmount` in the footer, never a sum
 * computed here.
 */
export function AdminOrderItemsTable({ items, totalAmount }: AdminOrderItemsTableProps) {
  return (
    <TableScroll label={ITEMS_TABLE_LABEL}>
      <table className={tableClasses}>
        <caption className="sr-only">{ITEMS_TABLE_CAPTION}</caption>
        <thead className={headClasses}>
          <tr>
            {COLUMNS.map((column, index) => (
              <th key={column} scope="col" className={cn(thClasses, index > 0 && numberClasses)}>
                {column}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {items === null ? (
            <tr>
              <td colSpan={COLUMNS.length} className={tdClasses}>
                {ITEMS_NOT_AVAILABLE}
              </td>
            </tr>
          ) : (
            items.map((item, index) => (
              <tr key={`${item.productId}-${String(index)}`}>
                <td className={tdClasses}>
                  <ShortId id={item.productId} />
                </td>
                <td className={cn(tdClasses, numberClasses)}>{item.quantity}</td>
                <td className={cn(tdClasses, numberClasses)}>{formatAmount(item.unitPrice)}</td>
                <td className={cn(tdClasses, numberClasses)}>{formatAmount(item.subtotal)}</td>
              </tr>
            ))
          )}
        </tbody>
        <tfoot>
          <tr>
            <th scope="row" colSpan={COLUMNS.length - 1} className={cn(thClasses, tdClasses)}>
              {COLUMN_TOTAL}
            </th>
            <td className={cn(tdClasses, numberClasses, 'font-semibold')}>
              {totalAmount === null ? <NotAvailable /> : formatAmount(totalAmount)}
            </td>
          </tr>
        </tfoot>
      </table>
    </TableScroll>
  );
}
