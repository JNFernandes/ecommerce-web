import type { UsageMeasures } from '@/shared/api/services/aiUsage';
import { StatTile } from '@/shared/ui/StatTile';
import {
  TILE_CALLS,
  TILE_COST,
  TILE_ERROR_RATE,
  TILE_FALLBACK_RATE,
  TILE_GUARDRAIL_BLOCKS,
  TILE_INPUT_TOKENS,
  TILE_OUTPUT_TOKENS,
  TILE_P50,
  TILE_P95,
} from '../lib/copy';
import { formatCost, formatCount, formatLatency, formatRate } from '../lib/usageFormat';

export interface UsageTilesProps {
  /** The range's totals, the only source of the tiles: never summed from the groups. */
  readonly totals: UsageMeasures;
}

/**
 * The nine usage tiles from `totals` (contracts/ui.md "AI usage"), in a grid that is one column at
 * 360 px. The cost is shown exactly as returned; a `null` measure is "not available".
 */
export function UsageTiles({ totals }: UsageTilesProps) {
  const tiles = [
    [TILE_CALLS, formatCount(totals.calls)],
    [TILE_INPUT_TOKENS, formatCount(totals.inputTokens)],
    [TILE_OUTPUT_TOKENS, formatCount(totals.outputTokens)],
    [TILE_COST, formatCost(totals.estimatedCostUsd)],
    [TILE_P50, formatLatency(totals.latencyP50Ms)],
    [TILE_P95, formatLatency(totals.latencyP95Ms)],
    [TILE_ERROR_RATE, formatRate(totals.errorRate)],
    [TILE_FALLBACK_RATE, formatRate(totals.fallbackRate)],
    [TILE_GUARDRAIL_BLOCKS, formatCount(totals.guardrailBlocks)],
  ] as const;
  return (
    <dl className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
      {tiles.map(([label, value]) => (
        <StatTile key={label} label={label} value={value} />
      ))}
    </dl>
  );
}
