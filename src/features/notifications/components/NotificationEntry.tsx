import type { Ref } from 'react';
import { Link } from 'react-router';
import type { NotificationRow } from '../hooks/useNotificationsFeed';
import { useOpenNotification } from '../hooks/useOpenNotification';
import { entryLinkId } from '../lib/entryLinkId';
import { NotificationTime } from './NotificationTime';
import { NotificationTypeLabel } from './NotificationTypeLabel';

export interface NotificationEntryProps {
  readonly row: NotificationRow;
  /** The entry's link, for moving focus to it after "Load more". */
  readonly linkRef?: Ref<HTMLAnchorElement>;
}

/**
 * One notification in the feed (contracts/ui.md "Entry"): the heading is the link to the detail,
 * with a "New" pill (a word, never colour alone) that is part of its name; the message shortened
 * to two lines, as text; when it happened; and "View order" when there is an order, described by
 * the heading so each one is distinguishable. A plain click opens the detail so that Back returns
 * focus to this entry; the `href` stays for opening in a new tab.
 */
export function NotificationEntry({ row, linkRef }: NotificationEntryProps) {
  const open = useOpenNotification();
  const linkId = entryLinkId(row.id);
  const headingId = `${linkId}-heading`;
  return (
    <li className="flex min-w-0 flex-col gap-2 rounded-panel border border-line bg-paper p-4">
      <h2 id={headingId} className="min-w-0 text-base font-semibold text-ink">
        <Link
          ref={linkRef}
          id={linkId}
          to={`/notifications/${encodeURIComponent(row.id)}`}
          onClick={(event) => {
            const plain =
              event.button === 0 &&
              !event.metaKey &&
              !event.ctrlKey &&
              !event.shiftKey &&
              !event.altKey;
            if (!plain) return;
            event.preventDefault();
            void open(row.id);
          }}
          className="inline-flex min-h-11 flex-wrap items-center gap-x-3 gap-y-1 rounded-control hover:text-spruce"
        >
          <NotificationTypeLabel kind={row.kind} />
          {/* The name is built from the visible words (WCAG 2.5.3): "Order confirmed, New". */}
          {row.isNew ? <span className="sr-only">, </span> : null}
          {row.isNew ? (
            <span className="rounded-full bg-spruce-tint px-2.5 py-0.5 text-sm font-semibold text-spruce">
              New
            </span>
          ) : null}
        </Link>
      </h2>
      <p className="line-clamp-2 max-w-prose text-base break-words text-ink">{row.message}</p>
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1">
        <NotificationTime iso={row.createdAt} />
        {row.orderId !== null ? (
          <Link
            to={`/orders/${encodeURIComponent(row.orderId)}`}
            aria-describedby={headingId}
            className="inline-flex min-h-11 items-center font-semibold text-spruce underline-offset-4 hover:underline"
          >
            View order
          </Link>
        ) : null}
      </div>
    </li>
  );
}
