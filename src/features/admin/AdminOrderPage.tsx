import type { ReactNode } from 'react';
import { Link, useParams } from 'react-router';
import { shortOrderId } from '@/shared/lib/orders';
import { BUTTON_VARIANTS, buttonBase } from '@/shared/ui/buttonStyles';
import { NoAccessActions, NoAccessState } from '@/shared/ui/NoAccessState';
import { OrderRail } from '@/shared/ui/OrderRail';
import { PageTitle } from '@/shared/ui/PageTitle';
import { LoadingRegion, Skeleton } from '@/shared/ui/Skeleton';
import { UpdatingIndicator } from '@/shared/ui/UpdatingIndicator';
import { AdminFailureState } from './components/AdminFailureState';
import { AdminOrderItemsTable } from './components/AdminOrderItemsTable';
import { AdminOrderSummary } from './components/AdminOrderSummary';
import { useAdminOrder, type UseAdminOrderResult } from './hooks/useAdminOrder';
import {
  BACK_TO_ALL_ORDERS,
  BREADCRUMB_ADMIN,
  BREADCRUMB_ALL_ORDERS,
  BREADCRUMB_LABEL,
  LOADING_ORDER,
  NO_ACCESS_DESCRIPTION,
  NO_ACCESS_PAGE,
  NO_ACCESS_TITLE,
  ORDER_NOT_FOUND,
  ORDER_NOT_FOUND_DESCRIPTION,
  ORDER_PAGE,
  ORDER_TIMELINE_LABEL,
  orderDocumentTitle,
  orderTitle,
  SECTION_ITEMS,
  SECTION_SUMMARY,
  SECTION_TIMELINE,
} from './lib/copy';

const linkClasses =
  'inline-flex min-h-11 min-w-11 items-center font-semibold text-spruce underline-offset-2 hover:underline';

/** Admin › All orders › Order 2EF4C203, the last one the current page. */
function Breadcrumb({ current }: { readonly current: string }) {
  return (
    <nav aria-label={BREADCRUMB_LABEL}>
      <ol className="flex flex-wrap items-center gap-x-2 text-sm text-ink-soft">
        <li>
          <Link to="/admin" className={linkClasses}>
            {BREADCRUMB_ADMIN}
          </Link>
        </li>
        <li aria-hidden="true">›</li>
        <li>
          <Link to="/admin/orders" className={linkClasses}>
            {BREADCRUMB_ALL_ORDERS}
          </Link>
        </li>
        <li aria-hidden="true">›</li>
        <li aria-current="page" className="text-ink">
          {current}
        </li>
      </ol>
    </nav>
  );
}

function Heading({
  title,
  documentTitle,
  children,
}: {
  readonly title: string;
  readonly documentTitle: string;
  readonly children?: ReactNode;
}) {
  return (
    <div className="flex flex-wrap items-center gap-3">
      <PageTitle page={documentTitle} />
      <h1 tabIndex={-1} className="text-2xl font-semibold break-words text-ink">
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

/**
 * `/admin/orders/:orderId` (contracts/ui.md "Order"): any customer's order, read-only: summary,
 * timeline and items as Orders returned them, in loading, not-found, error, no-access and order
 * states. A pending order updates by itself, with "Updating" and a polite announcement. There is
 * no confirm, cancel or any other action (FR-006).
 */
export function AdminOrderPage() {
  const { orderId = '' } = useParams();
  const view = useAdminOrder(orderId);

  if (view.state === 'forbidden') {
    return (
      <>
        <PageTitle page={NO_ACCESS_PAGE} />
        <NoAccessState
          headingLevel={1}
          title={NO_ACCESS_TITLE}
          description={NO_ACCESS_DESCRIPTION}
          actions={<NoAccessActions />}
        />
      </>
    );
  }

  const short = shortOrderId(orderId);
  return (
    <section className="flex min-w-0 flex-col gap-6">
      <Breadcrumb current={orderTitle(short)} />
      <p role="status" data-live="admin-order" className="sr-only">
        {view.announcement}
      </p>
      <Content view={view} short={short} />
    </section>
  );
}

function Content({ view, short }: { readonly view: UseAdminOrderResult; readonly short: string }) {
  // The short id joins the title only once the order is loaded (contracts/ui.md § Page titles).
  const heading = <Heading title={orderTitle(short)} documentTitle={ORDER_PAGE} />;
  switch (view.state) {
    case 'loading':
      return (
        <>
          {heading}
          <LoadingRegion label={LOADING_ORDER}>
            <Skeleton className="h-32 w-full rounded-panel" />
            <Skeleton className="h-24 w-full rounded-panel" />
            <Skeleton className="h-40 w-full rounded-panel" />
          </LoadingRegion>
        </>
      );
    case 'notFound':
      return (
        <>
          <Heading title={ORDER_NOT_FOUND} documentTitle={ORDER_PAGE} />
          <div className="flex flex-col items-start gap-3 rounded-panel border border-line bg-paper p-6">
            <p className="max-w-prose text-base text-ink-soft">{ORDER_NOT_FOUND_DESCRIPTION}</p>
            <Link to="/admin/orders" className={`${buttonBase} ${BUTTON_VARIANTS.outline}`}>
              {BACK_TO_ALL_ORDERS}
            </Link>
          </div>
        </>
      );
    case 'error':
      return (
        <>
          {heading}
          {view.failure ? <AdminFailureState failure={view.failure} onRetry={view.retry} /> : null}
        </>
      );
    case 'forbidden':
      return null;
    case 'order':
      return view.order ? (
        <>
          <Heading title={orderTitle(short)} documentTitle={orderDocumentTitle(short)}>
            {view.isPolling ? <UpdatingIndicator /> : null}
          </Heading>
          <Section title={SECTION_SUMMARY}>
            <AdminOrderSummary order={view.order} />
          </Section>
          <Section title={SECTION_TIMELINE}>
            <OrderRail label={ORDER_TIMELINE_LABEL} steps={[...view.timeline]} />
          </Section>
          <Section title={SECTION_ITEMS}>
            <AdminOrderItemsTable items={view.order.items} totalAmount={view.order.totalAmount} />
          </Section>
        </>
      ) : null;
  }
}
