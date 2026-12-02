import type { Ref } from 'react';
import { Link } from 'react-router';
import type { OrderSummary } from '@/shared/api/services/orders';
import { formatAmount } from '@/shared/lib/money';
import { itemCount, shortOrderId, statusWord } from '@/shared/lib/orders';
import { formatDate } from '@/shared/lib/time';
import { StatusBadge } from '@/shared/ui/StatusBadge';
import type { OrdersTab } from '../lib/tabs';

export interface OrderRowProps {
  readonly order: OrderSummary;
  /** The tab the list shows, so the detail's "Back to orders" returns to it. */
  readonly fromTab: OrdersTab;
  /** The row's link, for moving focus to it after "Load more". */
  readonly linkRef?: Ref<HTMLAnchorElement>;
}

const countText = (count: number) => (count === 1 ? '1 item' : `${String(count)} items`);

/**
 * One order in the list (contracts/ui.md): the whole row is one link to the order, named with
 * everything it shows and with nothing it does not show (WCAG 2.5.3, label in name: a speech user
 * can say any visible words). Missing placement data (not filled in yet) reads "Not available yet".
 */
export function OrderRow({ order, fromTab, linkRef }: OrderRowProps) {
  const short = shortOrderId(order.orderId);
  const word = statusWord(order.status);
  const count = itemCount(order.items);
  const known = order.placedAt !== null && order.totalAmount !== null && count !== null;
  const name = known
    ? `Order ${short}, ${word}, placed ${formatDate(order.placedAt)}, ${countText(count)}, total ${formatAmount(order.totalAmount ?? 0)}`
    : `Order ${short}, ${word}, not available yet`;

  return (
    <li>
      <Link
        ref={linkRef}
        to={`/orders/${encodeURIComponent(order.orderId)}`}
        state={{ fromTab }}
        aria-label={name}
        className="flex min-h-11 flex-wrap items-center gap-x-4 gap-y-2 rounded-panel border border-line bg-paper p-4 text-ink transition-colors hover:border-spruce"
      >
        {/* The spaces keep the parts separate words for assistive technology (label in name). */}
        <span className="min-w-0 font-semibold break-words">Order {short}</span>{' '}
        <StatusBadge status={order.status} />{' '}
        {known ? (
          <>
            <span className="text-sm text-ink-soft">
              Placed{' '}
              <time dateTime={order.placedAt ?? undefined}>{formatDate(order.placedAt)}</time>
            </span>{' '}
            <span className="text-sm text-ink-soft">{countText(count)}</span>{' '}
            <span className="ml-auto font-semibold">
              Total {formatAmount(order.totalAmount ?? 0)}
            </span>
          </>
        ) : (
          <span className="text-sm text-ink-soft">Not available yet</span>
        )}
      </Link>
    </li>
  );
}
