import type { CheckoutItem } from '@/shared/lib/cart';
import { formatMoney, type Money } from '@/shared/lib/money';

export interface CartSummaryProps {
  /** The lines that can be ordered (available and priced). */
  readonly items: readonly CheckoutItem[];
  /** Their estimated subtotal, or `null` (no priced line, or mixed currencies). */
  readonly estimate: Money | null;
  /** The orderable lines are in more than one currency. */
  readonly mixedCurrency: boolean;
}

/**
 * The cart part of the "Order summary" (contracts/ui.md "Summary / review"): the review list
 * "{quantity} × {name}" and the estimated subtotal with its note, or the sentence that mixed
 * currencies cannot be estimated. An estimate is labelled as one; the order total comes only
 * from Orders once the order is placed.
 */
export function CartSummary({ items, estimate, mixedCurrency }: CartSummaryProps) {
  return (
    <div className="flex flex-col gap-4">
      {items.length > 0 ? (
        <ul aria-label="Items to order" className="flex flex-col gap-1 text-base text-ink">
          {items.map((item) => (
            <li key={item.productId} className="break-words">
              {item.quantity} × {item.name}
            </li>
          ))}
        </ul>
      ) : null}
      {mixedCurrency ? (
        <p className="text-base text-ink">
          We can&apos;t estimate a total for items in different currencies.
        </p>
      ) : null}
      {estimate ? (
        <div className="flex flex-col gap-1">
          <dl className="flex items-baseline justify-between gap-3 text-base text-ink">
            <dt>Estimated subtotal</dt>
            <dd className="text-lg font-semibold">{formatMoney(estimate)}</dd>
          </dl>
          <p className="text-sm text-ink-soft">
            Estimate based on current prices. The order total is confirmed when your order is
            placed.
          </p>
        </div>
      ) : null}
    </div>
  );
}
