import { useMemo, type ReactNode } from 'react';
import { Link, useLocation, useParams } from 'react-router';
import { z } from 'zod';
import type { OrderDetail } from '@/shared/api/services/orders';
import { buildOrderTimeline, shortOrderId } from '@/shared/lib/orders';
import { formatDateTime } from '@/shared/lib/time';
import { Button } from '@/shared/ui/Button';
import { ErrorState } from '@/shared/ui/ErrorState';
import { ChevronLeftIcon } from '@/shared/ui/icons';
import { OrderRail } from '@/shared/ui/OrderRail';
import { PageTitle } from '@/shared/ui/PageTitle';
import { LoadingRegion, Skeleton } from '@/shared/ui/Skeleton';
import { StatusBadge } from '@/shared/ui/StatusBadge';
import { UpdatingIndicator } from '@/shared/ui/UpdatingIndicator';
import { CheckFailedAlert } from './components/CheckFailedAlert';
import { OrderAgain } from './components/OrderAgain';
import { OrderOutcome } from './components/OrderOutcome';
import { OrderItems } from './components/OrderItems';
import { useOrder, type UseOrderResult } from './hooks/useOrder';
import { canOrderAgain } from './hooks/useOrderAgain';
import { useOrderNotices, type UseOrderNoticesResult } from './hooks/useOrderNotices';
import { useProductNames } from './hooks/useProductNames';
import { useStatusAnnouncements } from '@/shared/lib/useStatusAnnouncements';
import { errorCause } from './lib/errorCause';

const navigationStateSchema = z.object({ fromTab: z.enum(['active', 'confirmed', 'cancelled']) });

/** "Back to orders" returns to the tab the order was opened from (navigation state), else All. */
function backHref(state: unknown): string {
  const parsed = navigationStateSchema.safeParse(state);
  return parsed.success ? `/orders?tab=${parsed.data.fromTab}` : '/orders';
}

const headingClasses = 'text-2xl font-semibold break-words text-ink';
const panelClasses = 'flex flex-col gap-3 rounded-panel border border-line bg-paper p-6';

/**
 * `/orders/:orderId` (contracts/ui.md): one order's summary, items with names, total and a
 * timeline from documented times, in four states plus a not-found state that is the same for
 * unknown, malformed and other customers' ids. A pending order updates by itself (research R5,
 * R9, R12): "Updating" shows while it is checked, a change is announced once in the page's polite
 * status region, and a failed check keeps the order with a Retry. There is no cancel action
 * (FR-030).
 */
export function OrderDetailPage() {
  const { orderId = '' } = useParams();
  const location = useLocation();
  const back = backHref(location.state);
  const view = useOrder(orderId);
  const short = shortOrderId(orderId);
  const { order } = view;
  const shown = useMemo(
    () => (order ? [{ orderId: order.orderId, status: order.status }] : []),
    [order],
  );
  const announcement = useStatusAnnouncements(shown);
  // Called here, not in the order view, so an order turning cancelled on screen is noticed.
  const notices = useOrderNotices(order);

  return (
    <section className="flex min-w-0 flex-col gap-6">
      <Link
        to={back}
        className="inline-flex min-h-11 items-center gap-1 self-start text-sm font-semibold text-spruce hover:underline"
      >
        <ChevronLeftIcon className="size-4" />
        Back to orders
      </Link>
      <p role="status" data-live="order" className="sr-only">
        {announcement}
      </p>
      <DetailContent view={view} short={short} notices={notices} />
    </section>
  );
}

function DetailContent({
  view,
  short,
  notices,
}: {
  readonly view: UseOrderResult;
  readonly short: string;
  readonly notices: UseOrderNoticesResult;
}) {
  switch (view.state) {
    case 'loading':
      return (
        <>
          <Heading title={`Order ${short}`} />
          <LoadingRegion label="Loading this order">
            <Skeleton className="h-7 w-28 rounded-full" />
            <div className="grid gap-6 md:grid-cols-2">
              <div className="flex flex-col gap-3">
                {[0, 1, 2].map((row) => (
                  <Skeleton key={row} className="h-16 w-full rounded-panel" />
                ))}
              </div>
              <Skeleton className="h-40 w-full rounded-panel" />
            </div>
          </LoadingRegion>
        </>
      );
    case 'notFound':
      return (
        <>
          <Heading title="Order not found" />
          <div className={panelClasses}>
            <p className="max-w-prose text-base text-ink">
              We can&apos;t find this order. If you just placed it, try again in a moment.
            </p>
            <Button variant="outline" className="self-start" onClick={view.retry}>
              Try again
            </Button>
          </div>
        </>
      );
    case 'forbidden':
      return (
        <>
          <Heading title={`Order ${short}`} />
          <ErrorState
            title="We couldn't load this order"
            description="This account can't view orders. Sign in with a customer account to see them."
          />
        </>
      );
    case 'error':
      return (
        <>
          <Heading title={`Order ${short}`} />
          <ErrorState
            title="We couldn't load this order"
            description={errorCause(view.error)}
            requestId={view.error?.requestId}
            onRetry={view.retry}
          />
        </>
      );
    case 'order':
      return view.order ? <OrderView order={view.order} view={view} notices={notices} /> : null;
  }
}

function Heading({
  title,
  page = 'Order',
  children,
}: {
  readonly title: string;
  /** The page name for the document title: "Order" until the order is loaded. */
  readonly page?: string;
  readonly children?: ReactNode;
}) {
  return (
    <div className="flex flex-wrap items-center gap-3">
      <PageTitle page={page} />
      <h1 tabIndex={-1} className={headingClasses}>
        {title}
      </h1>
      {children}
    </div>
  );
}

function Section({ title, children }: { readonly title: string; readonly children: ReactNode }) {
  return (
    <section className="flex min-w-0 flex-col gap-3">
      <h2 className="text-lg font-semibold text-ink">{title}</h2>
      {children}
    </section>
  );
}

function OrderView({
  order,
  view,
  notices,
}: {
  readonly order: OrderDetail;
  readonly view: UseOrderResult;
  readonly notices: UseOrderNoticesResult;
}) {
  const { labelOf } = useProductNames(order.items?.map((item) => item.productId) ?? []);
  return (
    <>
      <Heading
        title={`Order ${shortOrderId(order.orderId)}`}
        page={`Order ${shortOrderId(order.orderId)}`}
      >
        <StatusBadge status={order.status} />
        {view.isPolling ? <UpdatingIndicator /> : null}
      </Heading>
      {view.checkError ? <CheckFailedAlert error={view.checkError} onRetry={view.retry} /> : null}
      <div className="grid gap-8 md:grid-cols-2">
        <div className="flex min-w-0 flex-col gap-6">
          <Section title="Summary">
            <p className="text-base text-ink">
              {order.placedAt === null
                ? 'Not available yet'
                : `Placed ${formatDateTime(order.placedAt)}`}
            </p>
          </Section>
          <Section title="Items">
            <OrderItems items={order.items} totalAmount={order.totalAmount} labelOf={labelOf} />
          </Section>
          {canOrderAgain(order) ? (
            <Section title="Order again">
              <OrderAgain order={order} />
            </Section>
          ) : null}
        </div>
        <div className="flex min-w-0 flex-col gap-6">
          <Section title="Timeline">
            <OrderRail
              label="Order timeline"
              steps={buildOrderTimeline(order, notices.refundedAt)}
            />
          </Section>
          {notices.outcome ? (
            <Section title="Outcome">
              <OrderOutcome outcome={notices.outcome} />
            </Section>
          ) : null}
        </div>
      </div>
    </>
  );
}
