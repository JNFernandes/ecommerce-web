import type { UsageSummary } from '@/shared/api/services/aiUsage';
import { BarChart } from '@/shared/ui/BarChart';
import { CHART_DESCRIPTION, CHART_X_LABEL, chartTitle, groupingWord } from '../lib/copy';
import { formatCount, groupLabel } from '../lib/usageFormat';

export interface UsageChartProps {
  readonly summary: UsageSummary;
  /** The id of the groups table holding the same numbers. */
  readonly tableId: string;
}

const formatCalls = (value: number) => formatCount(value) ?? String(value);

/**
 * Calls per group as a bar chart (contracts/ui.md "AI usage"), in the service's order. Calls is the
 * only charted measure (cost is never charted), and every number is also in the groups table
 * (SC-006), which the chart points to.
 */
export function UsageChart({ summary, tableId }: UsageChartProps) {
  const { groupBy } = summary;
  return (
    <BarChart
      title={chartTitle(groupBy)}
      description={CHART_DESCRIPTION}
      xLabel={CHART_X_LABEL}
      yLabel={groupingWord(groupBy)}
      data={summary.groups.map((group) => ({
        label: groupLabel(groupBy, group.key),
        value: group.calls,
      }))}
      valueFormat={formatCalls}
      dataTableId={tableId}
    />
  );
}
