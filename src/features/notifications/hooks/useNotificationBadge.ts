import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useCallback, useEffect, useState } from 'react';
import type { NotificationsPage } from '@/shared/api/services/notifications';
import { isNewNotification, newNotificationsMessage } from '@/shared/lib/notifications';
import { useSeenMarker } from '@/shared/store/notificationsSeen';
import { useSession } from '@/shared/store/session';
import { logReadFailure } from '../lib/readFailure';
import { headQuery, notificationsKeys } from '../notificationsKeys';

/** How often the head read refreshes while the page is visible (research R4). */
export const BADGE_REFRESH_MS = 30_000;

/** The header badge (data-model "BadgeView"). */
export interface BadgeView {
  /** New notifications, or `null` when unknown: signed out, no customer, loading or failing. */
  readonly count: number | null;
  /** "N new notification(s)" after a rise between two good answers, else empty. */
  readonly announcement: string;
}

interface Tracked {
  readonly owner: string | null;
  readonly count: number | null;
  readonly announcement: string;
}

/** The next announcement state: only a rise between two known counts of one session speaks. */
function track(previous: Tracked, owner: string | null, count: number | null): Tracked {
  if (owner !== previous.owner || count === null || previous.count === null) {
    return { owner, count, announcement: '' };
  }
  if (count > previous.count) {
    return { owner, count, announcement: newNotificationsMessage(count - previous.count) };
  }
  return { owner, count, announcement: count < previous.count ? '' : previous.announcement };
}

/**
 * The number of new notifications for the header on every page (FR-010 to FR-016): the shared head
 * read, refreshed every 30 s while the page is visible, never while hidden, at once on return
 * (research R4). "New" is decided from `createdAt` and the session's seen marker, so opening the
 * feed clears the count without a request. Any failure hides the badge until the next good answer;
 * failures are logged with status and code only. Without a customer account nothing is sent.
 */
export function useNotificationBadge(): BadgeView {
  const client = useQueryClient();
  const { profile } = useSession();
  const customerId = profile?.customerId ?? null;
  const ownerId = profile?.userId ?? null;
  const marker = useSeenMarker(ownerId);

  const select = useCallback(
    (page: NotificationsPage): number =>
      page.items.filter((item) => item.customerId === customerId && isNewNotification(item, marker))
        .length,
    [customerId, marker],
  );

  const query = useQuery({
    ...headQuery(customerId ?? ''),
    enabled: customerId !== null,
    refetchInterval: BADGE_REFRESH_MS,
    refetchIntervalInBackground: false,
    refetchOnWindowFocus: 'always',
    select,
  });

  // When the session's customer goes away, its read is cancelled and forgotten, so the next
  // sign-in starts with a fresh count (the session wiring also clears the whole cache).
  useEffect(() => {
    if (customerId === null) return undefined;
    const key = notificationsKeys.head(customerId);
    return () => {
      void client.cancelQueries({ queryKey: key, exact: true });
      client.removeQueries({ queryKey: key, exact: true });
    };
  }, [client, customerId]);

  useEffect(() => {
    if (query.error) logReadFailure('head', query.error);
  }, [query.error, query.errorUpdatedAt]);

  const count = customerId === null || query.isError ? null : (query.data ?? null);
  const owner = customerId === null ? null : ownerId;
  const [tracked, setTracked] = useState<Tracked>({ owner, count, announcement: '' });
  if (tracked.owner !== owner || tracked.count !== count) {
    // Adjusting state while rendering: React re-renders at once, before anything is committed.
    setTracked(track(tracked, owner, count));
  }

  return { count, announcement: tracked.owner === owner ? tracked.announcement : '' };
}
