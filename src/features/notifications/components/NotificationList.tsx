import { useEffect, useRef } from 'react';
import type { ApiError } from '@/shared/api/errors';
import { Alert } from '@/shared/ui/Alert';
import { Button } from '@/shared/ui/Button';
import type { NotificationRow } from '../hooks/useNotificationsFeed';
import { NotificationEntry } from './NotificationEntry';

export interface NotificationListProps {
  readonly rows: readonly NotificationRow[];
  readonly loadedCount: number;
  readonly total: number;
  readonly hasMore: boolean;
  readonly isLoadingMore: boolean;
  readonly onLoadMore: () => void;
  readonly moreError: ApiError | null;
  readonly onRetryMore: () => void;
  /** The entry whose link takes focus (the first one "Load more" added). */
  readonly focusRowId: string | null;
}

/**
 * The feed's list with "Showing X of Y" and "Load more" (contracts/ui.md, FR-005, FR-006): one
 * list item per notification in reading order; after a page loads, focus moves to the first new
 * entry's link. A failed page keeps the entries and shows an inline error with Try again.
 */
export function NotificationList({
  rows,
  loadedCount,
  total,
  hasMore,
  isLoadingMore,
  onLoadMore,
  moreError,
  onRetryMore,
  focusRowId,
}: NotificationListProps) {
  const links = useRef(new Map<string, HTMLAnchorElement>());
  useEffect(() => {
    if (focusRowId !== null) links.current.get(focusRowId)?.focus();
  }, [focusRowId]);

  return (
    <div className="flex min-w-0 flex-col gap-4">
      <ul className="flex flex-col gap-3">
        {rows.map((row) => (
          <NotificationEntry
            key={row.id}
            row={row}
            linkRef={(element) => {
              if (element) links.current.set(row.id, element);
              else links.current.delete(row.id);
            }}
          />
        ))}
      </ul>
      <p className="text-sm text-ink-soft">
        Showing {loadedCount} of {total}
      </p>
      {moreError ? (
        <Alert tone="danger" title="We couldn't load more notifications.">
          <div className="flex flex-col items-start gap-2">
            {moreError.requestId ? (
              <p>
                Reference: <code className="font-sans select-all">{moreError.requestId}</code>
              </p>
            ) : null}
            <Button variant="outline" onClick={onRetryMore}>
              Try again
            </Button>
          </div>
        </Alert>
      ) : hasMore ? (
        <Button
          variant="outline"
          className="self-center"
          aria-busy={isLoadingMore}
          onClick={onLoadMore}
        >
          Load more
        </Button>
      ) : null}
    </div>
  );
}
