import { queryOptions } from '@tanstack/react-query';
import { listNotifications, NOTIFICATIONS_QUERY_ROOT } from '@/shared/api/services/notifications';

/** Notifications per page: the feed's page size and the platform's default (research R2). */
export const HEAD_LIMIT = 20;

/**
 * The notifications feature's single key factory (principle I), built on
 * `NOTIFICATIONS_QUERY_ROOT` so another feature's invalidation reaches every notifications read.
 * Customer-scoped keys carry the customer id, so one person's notifications are never shown to
 * another; the session wiring clears the whole cache when a session ends.
 */
export const notificationsKeys = {
  all: NOTIFICATIONS_QUERY_ROOT,
  /** The newest page: the badge on every page and the feed's first page (research R2). */
  head: (customerId: string) => [...NOTIFICATIONS_QUERY_ROOT, 'head', customerId] as const,
  /** The feed's loaded pages (an infinite query whose first page is the head). */
  feed: (customerId: string) => [...NOTIFICATIONS_QUERY_ROOT, 'feed', customerId] as const,
  detail: (id: string) => [...NOTIFICATIONS_QUERY_ROOT, 'detail', id] as const,
};

/**
 * The head read: `GET /notifications?customerId={own}&limit=20&offset=0`. Never sends `type`
 * (the filter is applied in the browser, A-22). The badge adds its refresh rhythm on top.
 */
export function headQuery(customerId: string) {
  return queryOptions({
    queryKey: notificationsKeys.head(customerId),
    queryFn: ({ signal }) =>
      listNotifications({ customerId, limit: HEAD_LIMIT, offset: 0 }, { signal }),
    staleTime: 25_000,
  });
}
