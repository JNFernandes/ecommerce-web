import { StatTile } from '@/shared/ui/StatTile';
import type { OverviewUsage } from '../hooks/useAdminOverview';
import {
  LOADING_USAGE,
  OVERVIEW_GUARDRAILS_HEADING,
  TILE_GUARDRAIL_BLOCKS,
  TODAY_UTC,
  VIEW_AI_USAGE,
} from '../lib/copy';
import { formatCount } from '../lib/usageFormat';
import { OverviewCard } from './OverviewCard';

export interface OverviewGuardrailsCardProps {
  readonly usage: OverviewUsage;
}

/** The Overview's guardrails card: today's guardrail blocks (UTC); `null` is "not available". */
export function OverviewGuardrailsCard({ usage }: OverviewGuardrailsCardProps) {
  const { totals } = usage;
  return (
    <OverviewCard
      heading={OVERVIEW_GUARDRAILS_HEADING}
      state={usage.state}
      failure={usage.failure}
      onRetry={usage.retry}
      loadingLabel={LOADING_USAGE}
      link={{ to: '/admin/ai-usage', label: VIEW_AI_USAGE }}
    >
      {totals ? (
        <dl>
          <StatTile
            label={TILE_GUARDRAIL_BLOCKS}
            value={formatCount(totals.guardrailBlocks)}
            hint={TODAY_UTC}
          />
        </dl>
      ) : null}
    </OverviewCard>
  );
}
