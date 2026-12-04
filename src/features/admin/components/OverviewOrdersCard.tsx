import { InfoIcon } from '@/shared/ui/icons';
import { StatusBadge } from '@/shared/ui/StatusBadge';
import type { OverviewOrders } from '../hooks/useAdminOverview';
import {
  LOADING_ORDERS,
  newestSample,
  OTHER_STATUS,
  OVERVIEW_NO_ORDERS,
  OVERVIEW_ORDERS_HEADING,
  VIEW_ALL_ORDERS,
} from '../lib/copy';
import { formatCount } from '../lib/usageFormat';
import { OverviewCard } from './OverviewCard';

export interface OverviewOrdersCardProps {
  readonly orders: OverviewOrders;
}

/** "Other": neutral like the unknown status badge, with an icon and the word (principle VI). */
function OtherBadge() {
  return (
    <span className="inline-flex min-h-7 items-center gap-1.5 rounded-full border border-line bg-bone px-2.5 text-sm font-semibold text-ink-soft">
      <InfoIcon className="size-4" />
      <span>{OTHER_STATUS}</span>
    </span>
  );
}

/**
 * The Overview's orders card: the newest page counted by status (each a status badge and a
 * count), the sample size and the service's total, and a link to all orders.
 */
export function OverviewOrdersCard({ orders }: OverviewOrdersCardProps) {
  const { counts } = orders;
  return (
    <OverviewCard
      heading={OVERVIEW_ORDERS_HEADING}
      state={orders.state}
      failure={orders.failure}
      onRetry={orders.retry}
      loadingLabel={LOADING_ORDERS}
      link={{ to: '/admin/orders', label: VIEW_ALL_ORDERS }}
      empty={OVERVIEW_NO_ORDERS}
    >
      {counts ? (
        <>
          <dl className="grid grid-cols-2 gap-3">
            {(
              [
                ['PENDING', counts.pending],
                ['CONFIRMED', counts.confirmed],
                ['CANCELLED', counts.cancelled],
                ['OTHER', counts.other],
              ] as const
            ).map(([status, count]) => (
              <div key={status} className="flex flex-col items-start gap-1">
                <dt>{status === 'OTHER' ? <OtherBadge /> : <StatusBadge status={status} />}</dt>
                <dd className="text-2xl font-semibold text-ink tabular-nums">
                  {formatCount(count)}
                </dd>
              </div>
            ))}
          </dl>
          <p className="text-sm text-ink-soft">
            {newestSample(counts.sampleSize, counts.totalCount)}
          </p>
        </>
      ) : null}
    </OverviewCard>
  );
}
