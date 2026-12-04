import { StatTile } from '@/shared/ui/StatTile';
import type { OverviewUsage } from '../hooks/useAdminOverview';
import {
  LOADING_USAGE,
  OVERVIEW_ASSISTANT_HEADING,
  TILE_CALLS,
  TILE_COST,
  TODAY_UTC,
  VIEW_AI_USAGE,
} from '../lib/copy';
import { formatCost, formatCount } from '../lib/usageFormat';
import { OverviewCard } from './OverviewCard';

export interface OverviewAssistantCardProps {
  readonly usage: OverviewUsage;
}

/**
 * The Overview's assistant card: today's calls and estimated cost (UTC) from the totals, the cost
 * exactly as returned. Zero calls is a value ("0", "US$ 0.000000"), not an empty state.
 */
export function OverviewAssistantCard({ usage }: OverviewAssistantCardProps) {
  const { totals } = usage;
  return (
    <OverviewCard
      heading={OVERVIEW_ASSISTANT_HEADING}
      state={usage.state}
      failure={usage.failure}
      onRetry={usage.retry}
      loadingLabel={LOADING_USAGE}
      link={{ to: '/admin/ai-usage', label: VIEW_AI_USAGE }}
    >
      {totals ? (
        <dl className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <StatTile label={TILE_CALLS} value={formatCount(totals.calls)} hint={TODAY_UTC} />
          <StatTile
            label={TILE_COST}
            value={formatCost(totals.estimatedCostUsd)}
            hint={TODAY_UTC}
          />
        </dl>
      ) : null}
    </OverviewCard>
  );
}
