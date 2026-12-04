import type { UsageGroup, UsageSummary } from '@/shared/api/services/aiUsage';
import { cn } from '@/shared/lib/cn';
import { TableScroll } from '@/shared/ui/TableScroll';
import {
  COLUMN_P50,
  COLUMN_P95,
  groupingWord,
  TILE_CALLS,
  TILE_COST,
  TILE_ERROR_RATE,
  TILE_FALLBACK_RATE,
  TILE_GUARDRAIL_BLOCKS,
  TILE_INPUT_TOKENS,
  TILE_OUTPUT_TOKENS,
  usageTableCaption,
} from '../lib/copy';
import { formatCost, formatCount, formatLatency, formatRate, groupLabel } from '../lib/usageFormat';
import {
  headClasses,
  NotAvailable,
  numberClasses,
  tableClasses,
  tdClasses,
  thClasses,
} from './cells';

export interface UsageGroupsTableProps {
  readonly summary: UsageSummary;
  /** The table's id, so the chart can point to it. */
  readonly tableId: string;
}

interface Column {
  readonly header: string;
  readonly value: (group: UsageGroup) => string | null;
}

const MEASURES: readonly Column[] = [
  { header: TILE_CALLS, value: (group) => formatCount(group.calls) },
  { header: TILE_INPUT_TOKENS, value: (group) => formatCount(group.inputTokens) },
  { header: TILE_OUTPUT_TOKENS, value: (group) => formatCount(group.outputTokens) },
  { header: TILE_COST, value: (group) => formatCost(group.estimatedCostUsd) },
  { header: COLUMN_P50, value: (group) => formatLatency(group.latencyP50Ms) },
  { header: COLUMN_P95, value: (group) => formatLatency(group.latencyP95Ms) },
  { header: TILE_ERROR_RATE, value: (group) => formatRate(group.errorRate) },
  { header: TILE_FALLBACK_RATE, value: (group) => formatRate(group.fallbackRate) },
];

const GUARDRAILS: Column = {
  header: TILE_GUARDRAIL_BLOCKS,
  value: (group) => formatCount(group.guardrailBlocks),
};

/**
 * The usage groups as a table (contracts/ui.md "AI usage"), one row per group in the service's
 * order (never re-sorted). The grouping comes from the **response**, so the table matches the data
 * even while an older answer is shown; guardrail blocks are a column only for `day` (research R10).
 */
export function UsageGroupsTable({ summary, tableId }: UsageGroupsTableProps) {
  const { groupBy } = summary;
  const columns = groupBy === 'day' ? [...MEASURES, GUARDRAILS] : MEASURES;
  const caption = usageTableCaption(groupBy);
  return (
    <TableScroll label={`${caption} table`}>
      <table id={tableId} className={tableClasses}>
        <caption className="sr-only">{caption}</caption>
        <thead className={headClasses}>
          <tr>
            <th scope="col" className={thClasses}>
              {groupingWord(groupBy)}
            </th>
            {columns.map((column) => (
              <th key={column.header} scope="col" className={cn(thClasses, numberClasses)}>
                {column.header}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {summary.groups.map((group, index) => (
            <tr key={`${group.key ?? 'none'}-${String(index)}`}>
              <th scope="row" className={cn(tdClasses, 'min-w-32 font-medium wrap-anywhere')}>
                {groupLabel(groupBy, group.key)}
              </th>
              {columns.map((column) => {
                const value = column.value(group);
                return (
                  <td
                    key={column.header}
                    className={cn(tdClasses, numberClasses, 'whitespace-nowrap')}
                  >
                    {value === null ? <NotAvailable /> : value}
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
    </TableScroll>
  );
}
