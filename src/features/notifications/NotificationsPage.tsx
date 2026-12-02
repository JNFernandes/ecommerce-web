import type { ApiError } from '@/shared/api/errors';
import { ErrorState } from '@/shared/ui/ErrorState';
import { NoAccessState } from '@/shared/ui/NoAccessState';
import { LoadingRegion, Skeleton } from '@/shared/ui/Skeleton';
import { NotificationList } from './components/NotificationList';
import { NotificationsEmpty } from './components/NotificationsEmpty';
import {
  useNotificationsFeed,
  type UseNotificationsFeedResult,
} from './hooks/useNotificationsFeed';

/** A short cause for the error state, in plain words (never a raw code). */
function errorCause(error: ApiError | null): string {
  return error?.messageKey === 'network' || error?.messageKey === 'timeout'
    ? 'Check your connection and try again.'
    : 'Try again in a moment.';
}

/**
 * `/notifications` (contracts/ui.md "Feed"): the signed-in customer's own notifications, newest
 * first, with "New" markers and "Load more", in every state: loading (skeletons after 300 ms),
 * empty, no customer account, no access, error with Retry and success. Arrivals are announced in
 * the page's polite status region.
 */
export function NotificationsPage() {
  const feed = useNotificationsFeed();
  return (
    <section className="flex min-w-0 flex-col gap-6">
      <title>Notifications</title>
      <h1 tabIndex={-1} className="text-2xl font-semibold text-ink">
        Notifications
      </h1>
      <p role="status" data-live="notifications" className="sr-only">
        {feed.announcement}
      </p>
      <FeedContent feed={feed} />
    </section>
  );
}

function FeedContent({ feed }: { readonly feed: UseNotificationsFeedResult }) {
  switch (feed.state) {
    case 'loading':
      return (
        <LoadingRegion label="Loading notifications">
          {[0, 1, 2, 3].map((row) => (
            <Skeleton key={row} className="h-28 w-full rounded-panel" />
          ))}
        </LoadingRegion>
      );
    case 'noCustomer':
      return (
        <NoAccessState
          title="Notifications are available for customer accounts."
          description="Updates about orders are sent to the customer who placed them."
        />
      );
    case 'forbidden':
      return (
        <NoAccessState
          title="You don't have access to notifications."
          description="This account can't view notifications."
        />
      );
    case 'error':
      return (
        <ErrorState
          title="We couldn't load your notifications."
          description={errorCause(feed.error)}
          requestId={feed.error?.requestId}
          onRetry={feed.retry}
          retryLabel="Retry"
        />
      );
    case 'empty':
    case 'filteredEmpty':
      return <NotificationsEmpty />;
    case 'success':
      return (
        <NotificationList
          rows={feed.rows}
          loadedCount={feed.loadedCount}
          total={feed.total}
          hasMore={feed.hasMore}
          isLoadingMore={feed.isLoadingMore}
          onLoadMore={feed.loadMore}
          moreError={feed.moreError}
          onRetryMore={feed.retryMore}
          focusRowId={feed.firstNewRowId}
        />
      );
  }
}
