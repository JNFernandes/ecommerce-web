import { Link } from 'react-router';
import { ORDER_STATUSES } from '@/shared/api/services/orders';
import { statusWord } from '@/shared/lib/orders';
import { Alert } from '@/shared/ui/Alert';
import { Button } from '@/shared/ui/Button';
import { BUTTON_VARIANTS, buttonBase } from '@/shared/ui/buttonStyles';
import { EmptyState } from '@/shared/ui/EmptyState';
import { NoAccessActions, NoAccessState } from '@/shared/ui/NoAccessState';
import { PageTitle } from '@/shared/ui/PageTitle';
import { LoadingRegion, Skeleton } from '@/shared/ui/Skeleton';
import { tabIdOf } from '@/shared/ui/tabIds';
import { Tabs } from '@/shared/ui/Tabs';
import { UpdatingIndicator } from '@/shared/ui/UpdatingIndicator';
import { AdminFailureState } from './components/AdminFailureState';
import { AdminOrdersTable } from './components/AdminOrdersTable';
import { useAdminOrders, type UseAdminOrdersResult } from './hooks/useAdminOrders';
import { useAdminOrdersFilter } from './hooks/useAdminOrdersFilter';
import {
  LOAD_MORE,
  LOAD_MORE_FAILED,
  LOADING_ORDERS,
  NO_ACCESS_DESCRIPTION,
  NO_ACCESS_PAGE,
  NO_ACCESS_TITLE,
  NO_ORDERS,
  NO_ORDERS_DESCRIPTION,
  noFilteredOrders,
  ORDERS_HEADING,
  ORDERS_INTRO,
  ORDERS_TITLE,
  REFERENCE_LABEL,
  SHOW_ALL_ORDERS,
  showingCount,
  STATUS_FILTER_ALL,
  STATUS_FILTER_LABEL,
  TRY_AGAIN,
} from './lib/copy';
import { statusFilterOf } from './lib/statusFilter';

const PANEL_ID = 'admin-orders-panel';
const ALL = 'all';

const STATUS_TABS = [
  { id: ALL, label: STATUS_FILTER_ALL },
  ...ORDER_STATUSES.map((status) => ({ id: status, label: statusWord(status) })),
];

/**
 * `/admin/orders` (contracts/ui.md "All orders"): every customer's orders, newest first, filtered
 * by status in the URL and extended with "Load more", in loading, empty, error, no-access and
 * success states. Pending rows update by themselves, with "Updating" and polite announcements.
 * Read-only: no action on any order (FR-006).
 */
export function AdminOrdersPage() {
  const { status, selectStatus } = useAdminOrdersFilter();
  const list = useAdminOrders(status);

  if (list.state === 'forbidden') {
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

  const selected = status ?? ALL;
  return (
    <section className="flex min-w-0 flex-col gap-6">
      <PageTitle page={ORDERS_TITLE} />
      <div className="flex flex-col gap-2">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h1 tabIndex={-1} className="text-2xl font-semibold text-ink">
            {ORDERS_HEADING}
          </h1>
          {list.isPolling ? <UpdatingIndicator /> : null}
        </div>
        <p className="max-w-prose text-base text-ink-soft">{ORDERS_INTRO}</p>
      </div>
      <p role="status" data-live="admin-orders" className="sr-only">
        {list.announcement}
      </p>
      <Tabs
        label={STATUS_FILTER_LABEL}
        tabs={STATUS_TABS}
        selected={selected}
        onSelect={(id) => {
          selectStatus(statusFilterOf(id));
        }}
        panelId={PANEL_ID}
      />
      <div
        role="tabpanel"
        id={PANEL_ID}
        aria-labelledby={tabIdOf(PANEL_ID, selected)}
        className="flex min-w-0 flex-col gap-4"
      >
        <PanelContent list={list} status={status} />
      </div>
    </section>
  );
}

function PanelContent({
  list,
  status,
}: {
  readonly list: UseAdminOrdersResult;
  readonly status: ReturnType<typeof statusFilterOf>;
}) {
  switch (list.state) {
    case 'loading':
      return (
        <LoadingRegion label={LOADING_ORDERS}>
          {[0, 1, 2, 3, 4].map((row) => (
            <Skeleton key={row} className="h-11 w-full" />
          ))}
        </LoadingRegion>
      );
    case 'error':
      return list.failure ? (
        <AdminFailureState failure={list.failure} onRetry={list.retry} />
      ) : null;
    case 'empty':
      return status === undefined ? (
        <EmptyState title={NO_ORDERS} description={NO_ORDERS_DESCRIPTION} />
      ) : (
        <EmptyState
          title={noFilteredOrders(status)}
          description={NO_ORDERS_DESCRIPTION}
          action={
            <Link to="/admin/orders" className={`${buttonBase} ${BUTTON_VARIANTS.outline}`}>
              {SHOW_ALL_ORDERS}
            </Link>
          }
        />
      );
    case 'forbidden':
      return null;
    case 'success':
      return (
        <>
          <AdminOrdersTable rows={list.rows} focusOrderId={list.firstNewRowId} />
          <p className="text-sm text-ink-soft">{showingCount(list.rows.length, list.totalCount)}</p>
          {list.nextPageError ? (
            <Alert tone="danger" title={LOAD_MORE_FAILED}>
              <div className="flex flex-col items-start gap-2">
                {list.nextPageError.requestId ? (
                  <p>
                    {REFERENCE_LABEL}{' '}
                    <code className="font-sans select-all">{list.nextPageError.requestId}</code>
                  </p>
                ) : null}
                <Button variant="outline" onClick={list.retryNextPage}>
                  {TRY_AGAIN}
                </Button>
              </div>
            </Alert>
          ) : list.hasNextPage ? (
            <Button
              variant="outline"
              className="self-center"
              aria-busy={list.isFetchingNextPage}
              onClick={list.loadMore}
            >
              {LOAD_MORE}
            </Button>
          ) : null}
        </>
      );
  }
}
