import type { OrderItem } from '@/shared/api/services/orders';
import { formatAmount } from '@/shared/lib/money';
import { Alert } from '@/shared/ui/Alert';

export interface OrderItemsProps {
  /** The order's items, or `null` while the read model has not filled them in. */
  readonly items: readonly OrderItem[] | null;
  readonly totalAmount: number | null;
  /** The product name, or its neutral reference. */
  readonly labelOf: (productId: string) => string;
}

/**
 * The items of an order exactly as Orders returned them, and the total from `totalAmount`: never
 * a sum computed here. Each name sits on a one-line row of fixed height, so names arriving after
 * the neutral reference cause no layout shift.
 */
export function OrderItems({ items, totalAmount, labelOf }: OrderItemsProps) {
  if (items === null) return <Alert tone="info" title="Order details will appear shortly" />;
  return (
    <div className="flex flex-col gap-4">
      <ul className="flex flex-col divide-y divide-line rounded-panel border border-line bg-paper">
        {items.map((item, index) => (
          <li key={`${item.productId}-${String(index)}`} className="flex flex-col gap-1 p-4">
            <span className="block h-6 truncate font-semibold text-ink">
              {labelOf(item.productId)}
            </span>
            <span className="flex flex-wrap gap-x-4 gap-y-1 text-sm text-ink-soft">
              <span>Qty {item.quantity}</span>
              <span>Unit price {formatAmount(item.unitPrice)}</span>
              <span className="text-ink">Subtotal {formatAmount(item.subtotal)}</span>
            </span>
          </li>
        ))}
      </ul>
      {totalAmount === null ? null : (
        <p className="self-end text-lg font-semibold text-ink">Total {formatAmount(totalAmount)}</p>
      )}
    </div>
  );
}
