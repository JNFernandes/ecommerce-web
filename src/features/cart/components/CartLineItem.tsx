import { useId, type Ref } from 'react';
import { Link } from 'react-router';
import type { CartLine } from '@/shared/lib/cart';
import { formatMoney } from '@/shared/lib/money';
import type { StockState } from '@/shared/lib/stock';
import { Button } from '@/shared/ui/Button';
import { ProductPlate } from '@/shared/ui/ProductPlate';
import { QuantityStepper } from '@/shared/ui/QuantityStepper';
import { Skeleton } from '@/shared/ui/Skeleton';
import { StockBadge } from '@/shared/ui/StockBadge';

export interface CartLineItemProps {
  readonly line: CartLine;
  readonly onQuantityChange: (quantity: number) => void;
  readonly onRemove: () => void;
  /** The Remove button, so the page can move focus to it after another line is removed. */
  readonly removeButtonRef?: Ref<HTMLButtonElement>;
  /** The availability badge ("Only N left", "Availability unknown", "No longer available"). */
  readonly badge?: StockState | null;
  /** The product can no longer be ordered: dimmed plate, no stepper, only Remove. */
  readonly unavailable?: boolean;
  /** Shows "Checking availability…" (the page sets it only after 300 ms). */
  readonly checking?: boolean;
}

/**
 * One cart line (contracts/ui.md "Line"): an `article` named by the product, a decorative plate,
 * the name linking to the product, the SKU, the unit price (or "Price unavailable"), the availability badge (linked to the stepper with
 * `aria-describedby`), the quantity stepper capped at the known stock, and Remove. An unavailable
 * line is dimmed and offers only Remove. At 360 px it stacks plate, text, then the stepper and
 * Remove (research R14).
 */
export function CartLineItem({
  line,
  onQuantityChange,
  onRemove,
  removeButtonRef,
  badge = null,
  unavailable = false,
  checking = false,
}: CartLineItemProps) {
  const nameId = useId();
  const badgeId = useId();
  return (
    <li>
      <article
        aria-labelledby={nameId}
        className="flex flex-col gap-4 rounded-panel border border-line bg-paper p-4 sm:flex-row"
      >
        <div className="w-20 shrink-0">
          <ProductPlate name={line.name} dimmed={unavailable} />
        </div>
        <div className="flex min-w-0 flex-1 flex-col gap-3">
          <div className="flex flex-col gap-1">
            <h2 id={nameId} className="text-lg font-semibold break-words text-ink">
              <Link
                to={`/products/${encodeURIComponent(line.productId)}`}
                className="inline-flex min-h-11 items-center underline-offset-4 hover:underline"
              >
                {line.name}
              </Link>
            </h2>
            <p className="text-sm text-ink-soft">SKU {line.productId}</p>
            {line.unitPrice ? (
              <p className="text-base text-ink">
                <span className="sr-only">Unit price </span>
                <span className="font-semibold">{formatMoney(line.unitPrice)}</span>
              </p>
            ) : (
              <p className="text-base text-ink-soft">Price unavailable</p>
            )}
            {badge ? (
              <p id={badgeId} className="self-start">
                <StockBadge state={badge} />
              </p>
            ) : null}
            {checking && !badge ? (
              <p className="flex items-center gap-2 text-sm text-ink-soft">
                <Skeleton className="size-4 rounded-full" />
                Checking availability…
              </p>
            ) : null}
          </div>
          <div className="flex flex-wrap items-end justify-between gap-3">
            {unavailable ? null : (
              <QuantityStepper
                label={`Quantity of ${line.name}`}
                value={line.quantity}
                onChange={onQuantityChange}
                max={line.available}
                describedBy={badge ? badgeId : undefined}
              />
            )}
            <Button ref={removeButtonRef} variant="neutral" onClick={onRemove}>
              {/* WCAG 2.5.3: the visible word "Remove" starts the accessible name. */}
              <span>
                Remove <span className="sr-only">{line.name}</span>
              </span>
            </Button>
          </div>
        </div>
      </article>
    </li>
  );
}
