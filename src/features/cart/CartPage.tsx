import { useId, useRef, type ReactNode } from 'react';
import { flushSync } from 'react-dom';
import type { CheckoutInput } from '@/shared/lib/cart';
import { useDelayedFlag } from '@/shared/lib/useDelayedFlag';
import { Alert } from '@/shared/ui/Alert';
import { Button } from '@/shared/ui/Button';
import { PageTitle } from '@/shared/ui/PageTitle';
import { CartEmpty } from './components/CartEmpty';
import { CartLineItem } from './components/CartLineItem';
import { CartNotices } from './components/CartNotices';
import { CartSummary } from './components/CartSummary';
import { useCart } from './hooks/useCart';

export interface CartPageProps {
  /**
   * Renders the checkout panel inside the "Order summary" section, after the estimate (research
   * R6). The app passes it; without it, only the summary renders.
   */
  readonly renderCheckout?: (input: CheckoutInput) => ReactNode;
}

/**
 * `/cart` (contracts/ui.md): the lines straight from the in-memory cart, re-checked against the
 * catalog (badges, prices, notices, "Checking availability…" after 300 ms, one alert with Try again
 * when a check failed), quantity changes, removal and notices announced in one polite live
 * region, predictable focus after Remove (research R15), the empty state, and the "Order summary"
 * section: the review list, the estimated subtotal and the checkout slot. From `lg` the lines take
 * two of three columns and the summary the third; the DOM order is lines then summary at every
 * width (research R14).
 */
export function CartPage({ renderCheckout }: CartPageProps) {
  const cart = useCart();
  const removeButtons = useRef(new Map<string, HTMLButtonElement>());
  const emptyHeading = useRef<HTMLHeadingElement>(null);
  const summaryHeadingId = useId();
  // True only once the check has run for 300 ms; a fast answer never shows the skeleton text.
  const showChecking = useDelayedFlag(cart.checking);

  const handleRemove = (productId: string) => {
    // Commit the removal first, so the focus target is the rendered next button or the heading.
    const next = flushSync(() => cart.remove(productId));
    if (next === null) emptyHeading.current?.focus();
    else removeButtons.current.get(next)?.focus();
  };

  return (
    <section className="flex flex-col gap-6">
      <PageTitle page="Cart" />
      <h1 tabIndex={-1} className="text-2xl font-semibold text-ink">
        Your cart
      </h1>
      <p role="status" aria-live="polite" className="sr-only">
        {cart.announcement}
      </p>
      {cart.status === 'empty' ? (
        <CartEmpty headingRef={emptyHeading} />
      ) : (
        <div className="flex flex-col gap-6 lg:grid lg:grid-cols-3 lg:items-start lg:gap-8">
          <div className="flex flex-col gap-4 lg:col-span-2">
            {cart.stockError ? (
              <Alert tone="danger" title="We couldn't check availability. Try again.">
                <div className="flex flex-col items-start gap-2">
                  {cart.stockError.requestId ? (
                    <p>
                      Reference:{' '}
                      <code className="font-sans select-all">{cart.stockError.requestId}</code>
                    </p>
                  ) : null}
                  <Button variant="outline" onClick={cart.retryStock}>
                    Try again
                  </Button>
                </div>
              </Alert>
            ) : null}
            <CartNotices
              notices={cart.notices}
              onDismiss={cart.dismissNotice}
              unconfirmedOrder={cart.unconfirmedOrder}
              onDismissUnconfirmedOrder={cart.dismissUnconfirmedOrder}
            />
            <ol aria-label="Items in your cart" className="flex flex-col gap-4">
              {cart.lines.map(({ line, availability, badge }) => (
                <CartLineItem
                  key={line.productId}
                  line={line}
                  badge={badge}
                  unavailable={availability === 'unavailable'}
                  checking={showChecking && availability === 'checking'}
                  onQuantityChange={(quantity) => {
                    cart.setQuantity(line.productId, quantity);
                  }}
                  onRemove={() => {
                    handleRemove(line.productId);
                  }}
                  removeButtonRef={(button) => {
                    if (button) removeButtons.current.set(line.productId, button);
                    else removeButtons.current.delete(line.productId);
                  }}
                />
              ))}
            </ol>
          </div>
          <section
            aria-labelledby={summaryHeadingId}
            className="flex flex-col gap-4 rounded-panel border border-line bg-paper p-6"
          >
            <h2 id={summaryHeadingId} className="text-lg font-semibold text-ink">
              Order summary
            </h2>
            <CartSummary
              items={cart.checkout.items}
              estimate={cart.checkout.estimate}
              mixedCurrency={cart.mixedCurrency}
            />
            {renderCheckout ? renderCheckout(cart.checkout) : null}
          </section>
        </div>
      )}
    </section>
  );
}
