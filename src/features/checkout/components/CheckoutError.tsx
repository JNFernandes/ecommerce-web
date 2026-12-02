import { Link } from 'react-router';
import { Alert } from '@/shared/ui/Alert';
import { Button } from '@/shared/ui/Button';
import type { CheckoutFailure, CheckoutFailureKind } from '../lib/checkoutFailure';

/** The words for each failure (contracts/ui.md "Failures"); never a status code or backend text. */
const FAILURE_COPY: Readonly<Record<CheckoutFailureKind, string>> = {
  rejected:
    "We couldn't place this order because some items in your cart weren't accepted. Check the quantities and try again.",
  notAllowed: "This account can't place orders. Sign in with a customer account to order.",
  accountNotReady: 'Your account is still being set up. Please try again in a minute.',
  busy: 'Too many requests right now. Your order was not placed. Please try again in a moment.',
  unavailable:
    'Ordering is temporarily unavailable. Your order was not placed. Please try again shortly.',
  server: 'Something went wrong on our side. Your order was not placed. Please try again.',
  unconfirmed:
    "We couldn't confirm whether your order was placed. Check Orders before trying again so you don't order twice.",
};

export interface CheckoutErrorProps {
  readonly failure: CheckoutFailure;
  /** "I've checked Orders", for an `unconfirmed` failure. */
  readonly onAcknowledge: () => void;
}

/**
 * Why the order was not placed, or might not have been (research R8): an assertive `danger`
 * alert with the plain words for the failure, the reference when the response carried one, and,
 * when the outcome is unknown, a link to Orders and the "I've checked Orders" button that lets the
 * customer try again.
 */
export function CheckoutError({ failure, onAcknowledge }: CheckoutErrorProps) {
  const unconfirmed = failure.kind === 'unconfirmed';
  const hasDetails = unconfirmed || failure.requestId !== undefined;
  return (
    <Alert tone="danger" title={FAILURE_COPY[failure.kind]}>
      {hasDetails ? (
        <div className="flex flex-col items-start gap-3">
          {failure.requestId === undefined ? null : (
            <p>
              Reference: <code className="font-sans select-all">{failure.requestId}</code>
            </p>
          )}
          {unconfirmed ? (
            <div className="flex flex-wrap items-center gap-3">
              <Link
                to="/orders"
                className="inline-flex min-h-11 items-center font-semibold underline underline-offset-4"
              >
                Check Orders
              </Link>
              <Button variant="outline" onClick={onAcknowledge}>
                I&apos;ve checked Orders
              </Button>
            </div>
          ) : null}
        </div>
      ) : null}
    </Alert>
  );
}
