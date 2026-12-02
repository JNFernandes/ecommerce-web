import { useEffect, useId, useRef } from 'react';
import type { CheckoutInput } from '@/shared/lib/cart';
import { Alert } from '@/shared/ui/Alert';
import { Button } from '@/shared/ui/Button';
import { useCheckout, type CheckoutBlock } from '../hooks/useCheckout';
import { CheckoutError } from './CheckoutError';

/** The sentence under Place order for each reason it is disabled (contracts/ui.md). */
const BLOCKED_COPY: Readonly<Record<CheckoutBlock, string>> = {
  unavailable: 'Remove the items that are no longer available to place your order.',
  unknown: 'We need to check availability before you can order. Try again.',
  priceMissing: 'Some items have no price right now. Remove them to place your order.',
  mixedCurrency: "Items in different currencies can't be ordered together.",
  notCustomer: "This account can't place orders. Sign in with a customer account to order.",
};

const CHANGED_COPY = 'Your cart changed. Check it and place your order again.';

export interface CheckoutPanelProps {
  /** What the cart hands over through its `renderCheckout` slot (research R6). */
  readonly cart: CheckoutInput;
}

/**
 * The checkout part of the cart's "Order summary" (contracts/ui.md "Summary / review"): what
 * happens after placing, the primary "Place order" button (busy "Placing order…" with
 * `aria-busy`), the sentence explaining why it is disabled (linked with `aria-describedby`), the
 * notice when the re-check changed the cart, and the failure alert. When the request settles,
 * focus returns to Place order if it was lost, or to the message when the button stays disabled.
 */
export function CheckoutPanel({ cart }: CheckoutPanelProps) {
  const checkout = useCheckout(cart);
  const headingId = useId();
  const reasonId = useId();
  const button = useRef<HTMLButtonElement>(null);
  const messages = useRef<HTMLDivElement>(null);
  const busy = checkout.phase === 'checking' || checkout.phase === 'placing';
  const reason = checkout.blockedReason ? BLOCKED_COPY[checkout.blockedReason] : null;
  const { failure, cartChanged, canPlace } = checkout;

  useEffect(() => {
    if (!failure && !cartChanged) return;
    const active = document.activeElement;
    if (active !== null && active !== document.body) return;
    if (canPlace) button.current?.focus();
    else messages.current?.focus();
  }, [failure, cartChanged, canPlace]);

  return (
    <div className="flex flex-col gap-4 border-t border-line pt-4">
      <div className="flex flex-col gap-1">
        <h3 id={headingId} className="text-base font-semibold text-ink">
          What happens next
        </h3>
        <p className="text-sm text-ink-soft">
          Payment and stock are confirmed after you place the order. This usually takes a few
          seconds. There is no payment step here.
        </p>
      </div>
      <div ref={messages} tabIndex={-1} className="flex flex-col gap-3 outline-none">
        {cartChanged ? <Alert tone="info" title={CHANGED_COPY} /> : null}
        {failure ? (
          <CheckoutError failure={failure} onAcknowledge={checkout.acknowledgeUnconfirmed} />
        ) : null}
      </div>
      <Button
        ref={button}
        onClick={checkout.placeOrder}
        disabled={!canPlace}
        aria-busy={busy}
        aria-describedby={reason ? reasonId : undefined}
        className="w-full"
      >
        {busy ? 'Placing order…' : 'Place order'}
      </Button>
      {reason ? (
        <p id={reasonId} className="text-sm text-ink">
          {reason}
        </p>
      ) : null}
    </div>
  );
}
