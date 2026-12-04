import type { MouseEvent, ReactNode } from 'react';
import { Link, useLocation, useNavigate, useParams } from 'react-router';
import type { ApiError } from '@/shared/api/errors';
import { formatDateTime } from '@/shared/lib/time';
import { AssistantExplanation } from '@/shared/ui/AssistantExplanation';
import { ErrorState } from '@/shared/ui/ErrorState';
import { ChevronLeftIcon } from '@/shared/ui/icons';
import { NoAccessActions, NoAccessState } from '@/shared/ui/NoAccessState';
import { PageTitle } from '@/shared/ui/PageTitle';
import { LoadingRegion, Skeleton } from '@/shared/ui/Skeleton';
import { NotificationTypeLabel } from './components/NotificationTypeLabel';
import { useNotification, type UseNotificationResult } from './hooks/useNotification';
import type { NotificationRow } from './hooks/useNotificationsFeed';

const FEED_PATH = '/notifications';

/** Whether the detail was opened from the feed (history state `{ fromFeed: true }`). */
function isFromFeed(state: unknown): boolean {
  return (
    typeof state === 'object' && state !== null && 'fromFeed' in state && state.fromFeed === true
  );
}

/** A short cause for the error state, in plain words (never a raw code). */
function errorCause(error: ApiError | null): string {
  return error?.messageKey === 'network' || error?.messageKey === 'timeout'
    ? 'Check your connection and try again.'
    : 'Try again in a moment.';
}

/**
 * `/notifications/:notificationId` (contracts/ui.md "Detail"): one notification with its type as
 * icon + word (also the heading and title), the exact time, the full message as text and "View
 * order"; an explanation is shown inside `AssistantExplanation` with "View order" inside it. The
 * not-found view is the same for unknown, malformed and other customers' ids. "Back to
 * notifications" goes back in history when opened from the feed (focus returns to the entry), else
 * links to the feed.
 */
export function NotificationDetailPage() {
  const { notificationId = '' } = useParams();
  const location = useLocation();
  const navigate = useNavigate();
  const fromFeed = isFromFeed(location.state);
  const view = useNotification(notificationId);

  const back = (event: MouseEvent<HTMLAnchorElement>) => {
    if (!fromFeed || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey) {
      return;
    }
    event.preventDefault();
    void navigate(-1);
  };

  return (
    <section className="flex min-w-0 flex-col gap-6">
      <Link
        to={FEED_PATH}
        onClick={back}
        className="inline-flex min-h-11 items-center gap-1 self-start text-sm font-semibold text-spruce hover:underline"
      >
        <ChevronLeftIcon className="size-4" />
        Back to notifications
      </Link>
      <DetailContent view={view} />
    </section>
  );
}

function DetailContent({ view }: { readonly view: UseNotificationResult }) {
  switch (view.state) {
    case 'loading':
      return (
        <>
          <Heading title="Notification" />
          <LoadingRegion label="Loading this notification">
            <Skeleton className="h-5 w-40" />
            <Skeleton className="h-24 w-full rounded-panel" />
          </LoadingRegion>
        </>
      );
    case 'notFound':
      return (
        <>
          <Heading title="Notification not found" />
          <p className="max-w-prose text-base text-ink">
            It may have been removed, or the link is wrong.
          </p>
        </>
      );
    case 'forbidden':
      return (
        <>
          <Heading title="Notification" />
          <NoAccessState
            title="You don't have access to notifications."
            description="This account can't view notifications."
            actions={<NoAccessActions />}
          />
        </>
      );
    case 'error':
      return (
        <>
          <Heading title="Notification" />
          <ErrorState
            title="We couldn't load this notification"
            description={errorCause(view.error)}
            requestId={view.error?.requestId}
            onRetry={view.retry}
          />
        </>
      );
    case 'notification':
      return view.notification ? (
        <NotificationView notification={view.notification} isExplanation={view.isExplanation} />
      ) : null;
  }
}

function Heading({
  title,
  page = 'Notification',
  children,
}: {
  readonly title: string;
  /** The page name for the document title: the type label once loaded, else "Notification". */
  readonly page?: string;
  readonly children?: ReactNode;
}) {
  return (
    <>
      <PageTitle page={page} />
      <h1 tabIndex={-1} className="text-2xl font-semibold break-words text-ink">
        {children ?? title}
      </h1>
    </>
  );
}

function NotificationView({
  notification,
  isExplanation,
}: {
  readonly notification: NotificationRow;
  readonly isExplanation: boolean;
}) {
  const exact = formatDateTime(notification.createdAt);
  const valid = exact !== formatDateTime(null);
  const viewOrder =
    notification.orderId !== null ? (
      <Link
        to={`/orders/${encodeURIComponent(notification.orderId)}`}
        className="inline-flex min-h-11 items-center self-start font-semibold text-spruce underline-offset-4 hover:underline"
      >
        View order
      </Link>
    ) : null;
  return (
    <>
      <Heading title={notification.word} page={notification.word}>
        <NotificationTypeLabel kind={notification.kind} />
      </Heading>
      <time dateTime={valid ? notification.createdAt : undefined} className="text-sm text-ink-soft">
        {exact}
      </time>
      {isExplanation ? (
        <AssistantExplanation text={notification.message} headingLevel={2}>
          {viewOrder}
        </AssistantExplanation>
      ) : (
        <>
          <p className="max-w-prose text-base break-words whitespace-pre-line text-ink">
            {notification.message}
          </p>
          {viewOrder}
        </>
      )}
    </>
  );
}
