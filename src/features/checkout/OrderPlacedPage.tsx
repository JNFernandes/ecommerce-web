import type { ReactNode } from 'react';
import { Link, useParams } from 'react-router';
import { formatAmount, formatMoney, isSupportedCurrency } from '@/shared/lib/money';
import { shortOrderId } from '@/shared/lib/orders';
import { BUTTON_VARIANTS, buttonBase } from '@/shared/ui/buttonStyles';
import { ErrorState } from '@/shared/ui/ErrorState';
import { PageTitle } from '@/shared/ui/PageTitle';
import { LoadingRegion, Skeleton } from '@/shared/ui/Skeleton';
import { StatusBadge } from '@/shared/ui/StatusBadge';
import { usePlacedOrder, type UsePlacedOrderResult } from './hooks/usePlacedOrder';

const headingClasses = 'text-2xl font-semibold text-ink';

const EXPLANATION =
  'We are confirming payment and stock. This usually takes a few seconds. You can follow it under Orders.';

/**
 * `/orders/placed/:orderId` (contracts/ui.md): what happened to a just-placed order, read from the
 * read model and never placed again (SC-005). It shows the order id, the status badge, the total
 * from the read model and the honest explanation while the order is being recorded or pending,
 * plus not-found and error states. Status changes are announced in one polite live region.
 */
export function OrderPlacedPage() {
  const { orderId = '' } = useParams();
  const view = usePlacedOrder(orderId);
  // The short id joins the title once the order is known (recorded or read back).
  const known = view.state === 'order' || view.state === 'recording';
  return (
    <section className="flex flex-col gap-6">
      <PageTitle page={known ? `Order placed ${shortOrderId(orderId)}` : 'Order placed'} />
      <p role="status" aria-live="polite" className="sr-only">
        {view.announcement}
      </p>
      <PlacedContent orderId={orderId} view={view} />
    </section>
  );
}

function PlacedContent({
  orderId,
  view,
}: {
  readonly orderId: string;
  readonly view: UsePlacedOrderResult;
}) {
  switch (view.state) {
    case 'loading':
      return (
        <>
          <Heading>Order placed</Heading>
          <LoadingRegion label="Loading your order">
            <div className="flex flex-col gap-3 rounded-panel border border-line bg-paper p-6">
              <Skeleton className="h-5 w-72 max-w-full" />
              <Skeleton className="h-7 w-28 rounded-full" />
              <Skeleton className="h-5 w-40" />
            </div>
          </LoadingRegion>
        </>
      );
    case 'notFound':
      return (
        <>
          <Heading>We can&apos;t find this order yet</Heading>
          <p className="text-base text-ink">It may take a little longer to appear under Orders.</p>
          <OrderLinks orderId={orderId} />
        </>
      );
    case 'error':
      return (
        <>
          <Heading>Order placed</Heading>
          <ErrorState
            title="We couldn't load this order"
            description={
              <>
                <p>Your order was placed. Try again in a moment to see its status.</p>
                <OrderId orderId={orderId} />
              </>
            }
            requestId={view.error?.requestId}
            onRetry={view.retry}
          />
          <OrderLinks orderId={orderId} />
        </>
      );
    case 'recording':
      return (
        <>
          <Heading>Order placed</Heading>
          <SummaryCard>
            <OrderId orderId={orderId} />
            {view.justPlaced ? <StatusBadge status="PENDING" className="self-start" /> : null}
            <p className="text-base text-ink">We&apos;re recording your order.</p>
            <p className="max-w-prose text-base text-ink-soft">{EXPLANATION}</p>
          </SummaryCard>
          <OrderLinks orderId={orderId} />
        </>
      );
    case 'order': {
      const total = view.order?.totalAmount ?? null;
      return (
        <>
          <Heading>Order placed</Heading>
          <SummaryCard>
            <OrderId orderId={view.order?.orderId ?? orderId} />
            <StatusBadge status={view.order?.status ?? ''} className="self-start" />
            <p className="text-base font-semibold text-ink">
              {total === null
                ? 'Total not available yet'
                : `Total ${totalText(total, view.currency)}`}
            </p>
            <p className="max-w-prose text-base text-ink-soft">{EXPLANATION}</p>
          </SummaryCard>
          <OrderLinks orderId={orderId} />
        </>
      );
    }
  }
}

/**
 * The read model's total, never recomputed (A-16): in the cart's currency when the placement just
 * happened in this tab (navigation state), otherwise without a currency symbol.
 */
function totalText(total: number, currency: string | null): string {
  return currency !== null && isSupportedCurrency(currency)
    ? formatMoney({ amount: total, currency })
    : formatAmount(total);
}

function Heading({ children }: { readonly children: ReactNode }) {
  return (
    <h1 tabIndex={-1} className={headingClasses}>
      {children}
    </h1>
  );
}

function SummaryCard({ children }: { readonly children: ReactNode }) {
  return (
    <div className="flex flex-col gap-3 rounded-panel border border-line bg-paper p-6">
      {children}
    </div>
  );
}

function OrderId({ orderId }: { readonly orderId: string }) {
  return (
    <p className="text-base break-all text-ink">
      Order <code className="font-sans select-all">{orderId}</code>
    </p>
  );
}

/** "View order" opens the order's own page (FR-011); "All orders" the list. */
function OrderLinks({ orderId }: { readonly orderId: string }) {
  return (
    <div className="flex flex-wrap gap-3">
      <Link
        to={`/orders/${encodeURIComponent(orderId)}`}
        className={`${buttonBase} ${BUTTON_VARIANTS.primary}`}
      >
        View order
      </Link>
      <Link to="/orders" className={`${buttonBase} ${BUTTON_VARIANTS.outline}`}>
        All orders
      </Link>
      <Link to="/" className={`${buttonBase} ${BUTTON_VARIANTS.outline}`}>
        Go to the shop
      </Link>
    </div>
  );
}
