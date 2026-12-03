import { useQuery, useQueryClient, type InfiniteData } from '@tanstack/react-query';
import { useCallback, useEffect, useMemo } from 'react';
import { z } from 'zod';
import type { ApiError } from '@/shared/api/errors';
import {
  getNotification,
  type NotificationItem,
  type NotificationsPage,
} from '@/shared/api/services/notifications';
import { markOpened } from '@/shared/store/notificationsSeen';
import { useSession } from '@/shared/store/session';
import { asApiError, logReadFailure } from '../lib/readFailure';
import { notificationsKeys } from '../notificationsKeys';
import { toRow, type NotificationRow } from './useNotificationsFeed';

export type DetailState = 'loading' | 'notFound' | 'forbidden' | 'error' | 'notification';

/** One notification (data-model "DetailView"). */
export interface UseNotificationResult {
  readonly state: DetailState;
  /** The notification, in the `notification` state. */
  readonly notification: NotificationRow | null;
  /** An `ORDER_FAILURE_EXPLANATION`: shown inside `AssistantExplanation`. */
  readonly isExplanation: boolean;
  /** Why the read failed, in the `error` state. */
  readonly error: ApiError | null;
  readonly retry: () => void;
}

const isUuid = (id: string): boolean => z.uuid().safeParse(id).success;

/** The item with `id` in the customer's cached feed or head, shown while the read confirms. */
function cachedItem(
  client: ReturnType<typeof useQueryClient>,
  customerId: string,
  id: string,
): NotificationItem | undefined {
  const feed = client.getQueryData<InfiniteData<NotificationsPage, number>>(
    notificationsKeys.feed(customerId),
  );
  const head = client.getQueryData<NotificationsPage>(notificationsKeys.head(customerId));
  const pages = [...(feed?.pages ?? []), ...(head ? [head] : [])];
  return pages
    .flatMap((page) => page.items)
    .find((item) => item.id === id && item.customerId === customerId);
}

/**
 * One notification of the signed-in customer (FR-019 to FR-024). The id must be a UUID and the
 * person must have a customer account, otherwise it is not found without a request. An unknown id
 * (`404`), an id Notifications refuses (`422`) and another customer's notification (possible with
 * an ADMIN token) are the same "not found", so nothing reveals that a notification exists. A row
 * already in the feed or head cache is shown at once while the read confirms it. Once shown, the
 * notification counts as opened, so the badge no longer counts it.
 */
export function useNotification(id: string): UseNotificationResult {
  const client = useQueryClient();
  const { profile } = useSession();
  const customerId = profile?.customerId ?? null;
  const ownerId = profile?.userId ?? null;
  const enabled = customerId !== null && isUuid(id);

  const query = useQuery<
    NotificationItem,
    Error,
    NotificationItem,
    ReturnType<typeof notificationsKeys.detail>
  >({
    queryKey: notificationsKeys.detail(id),
    queryFn: ({ signal }) => getNotification(id, { signal }),
    enabled,
    // A notification never changes: read once per visit of the cache.
    staleTime: Infinity,
    refetchOnWindowFocus: false,
    placeholderData: () => (customerId === null ? undefined : cachedItem(client, customerId, id)),
  });
  const { data, refetch } = query;

  const own = data !== undefined && data.customerId === customerId ? data : null;
  const notification = useMemo(() => (own ? toRow(own, false) : null), [own]);

  useEffect(() => {
    if (notification !== null && ownerId !== null) markOpened(ownerId, notification.id);
  }, [notification, ownerId]);

  useEffect(() => {
    if (query.error) logReadFailure('detail', query.error);
  }, [query.error, query.errorUpdatedAt]);

  const retry = useCallback(() => {
    if (enabled) void refetch();
  }, [enabled, refetch]);

  const base = { notification: null, isExplanation: false, error: null, retry };
  if (!enabled) return { ...base, state: 'notFound' };
  if (data !== undefined) {
    if (notification === null) return { ...base, state: 'notFound' };
    return {
      ...base,
      state: 'notification',
      notification,
      isExplanation: notification.kind === 'explanation',
    };
  }
  if (query.isError) {
    const error = asApiError(query.error);
    if (error.messageKey === 'notFound' || error.messageKey === 'badRequest') {
      return { ...base, state: 'notFound' };
    }
    if (error.messageKey === 'forbidden') return { ...base, state: 'forbidden' };
    return { ...base, state: 'error', error };
  }
  return { ...base, state: 'loading' };
}
