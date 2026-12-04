import { ErrorState } from '@/shared/ui/ErrorState';
import { PageTitle } from '@/shared/ui/PageTitle';
import { LoadingRegion, Skeleton } from '@/shared/ui/Skeleton';
import { tabIdOf } from '@/shared/ui/tabIds';
import { Tabs } from '@/shared/ui/Tabs';
import { UpdatingIndicator } from '@/shared/ui/UpdatingIndicator';
import { CheckFailedAlert } from './components/CheckFailedAlert';
import { OrderList } from './components/OrderList';
import { OrdersEmpty } from './components/OrdersEmpty';
import { useOrdersList, type UseOrdersListResult } from './hooks/useOrdersList';
import { useOrdersLiveStatus } from './hooks/useOrdersLiveStatus';
import { useOrdersTab } from './hooks/useOrdersTab';
import { useStatusAnnouncements } from '@/shared/lib/useStatusAnnouncements';
import { errorCause } from './lib/errorCause';
import { ORDERS_TABS, type OrdersTab } from './lib/tabs';

const PANEL_ID = 'orders-panel';

/**
 * `/orders` (contracts/ui.md): the signed-in customer's own orders, newest first, filtered by
 * URL tabs and extended with "Load more", in four states. Pending rows update by themselves
 * (research R3, R9, R12): "Updating" shows while they are checked, each change is announced once in
 * the page's polite status region, and a failed check stops checking with a Retry above the list.
 */
export function OrdersPage() {
  const { tab, selectTab } = useOrdersTab();
  const list = useOrdersList(tab);
  const live = useOrdersLiveStatus(list.rows);
  const announcement = useStatusAnnouncements(list.rows);
  return (
    <section className="flex min-w-0 flex-col gap-6">
      <PageTitle page="Orders" />
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 tabIndex={-1} className="text-2xl font-semibold text-ink">
          Your orders
        </h1>
        {live.isPolling ? <UpdatingIndicator /> : null}
      </div>
      <p role="status" data-live="orders" className="sr-only">
        {announcement}
      </p>
      {live.checkError ? <CheckFailedAlert error={live.checkError} onRetry={live.retry} /> : null}
      <Tabs
        label="Filter orders"
        tabs={ORDERS_TABS}
        selected={tab}
        onSelect={(id) => {
          selectTab(ORDERS_TABS.find((entry) => entry.id === id)?.id ?? 'all');
        }}
        panelId={PANEL_ID}
      />
      <div
        role="tabpanel"
        id={PANEL_ID}
        aria-labelledby={tabIdOf(PANEL_ID, tab)}
        className="min-w-0"
      >
        <PanelContent tab={tab} list={list} />
      </div>
    </section>
  );
}

function PanelContent({
  tab,
  list,
}: {
  readonly tab: OrdersTab;
  readonly list: UseOrdersListResult;
}) {
  switch (list.state) {
    case 'loading':
      return (
        <LoadingRegion label="Loading your orders">
          {[0, 1, 2, 3].map((row) => (
            <Skeleton key={row} className="h-16 w-full rounded-panel" />
          ))}
        </LoadingRegion>
      );
    case 'error':
      return list.isForbidden ? (
        <ErrorState
          title="We couldn't load your orders"
          description="This account can't view orders. Sign in with a customer account to see them."
        />
      ) : (
        <ErrorState
          title="We couldn't load your orders"
          description={errorCause(list.error)}
          requestId={list.error?.requestId}
          onRetry={list.retry}
        />
      );
    case 'empty':
      return <OrdersEmpty tab={tab} />;
    case 'success':
      return (
        <OrderList
          rows={list.rows}
          fromTab={tab}
          hasNextPage={list.hasNextPage}
          isFetchingNextPage={list.isFetchingNextPage}
          onLoadMore={list.loadMore}
          nextPageError={list.nextPageError}
          onRetryNextPage={list.retryNextPage}
          focusOrderId={list.firstNewRowId}
        />
      );
  }
}
