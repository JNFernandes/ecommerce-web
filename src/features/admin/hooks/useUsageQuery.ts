import { useCallback, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router';
import type { UsageGrouping } from '@/shared/api/services/aiUsage';
import { readUsageParams, utcToday, type UsageQuery } from '../lib/usageRange';

export interface UseUsageQueryResult {
  /** The applied range and grouping (always valid: invalid address values read as defaults). */
  readonly query: UsageQuery;
  /** Shows `grouping`, keeping the range; `day` is left out of the address. */
  readonly selectGrouping: (grouping: UsageGrouping) => void;
  /** Shows the range `from`–`to` (already validated), keeping the grouping; the same range is a no-op. */
  readonly apply: (range: { readonly from: string; readonly to: string }) => void;
}

/**
 * The AI usage query, kept in the URL (data-model "UsageQuery"): `?from&to&groupBy`. "Today" is
 * the browser's UTC day, fixed at mount (A-30). Invalid values in the address are read as the
 * defaults without rewriting history, so nothing invalid is ever requested.
 */
export function useUsageQuery(): UseUsageQueryResult {
  const [params, setParams] = useSearchParams();
  const [today] = useState(() => utcToday(Date.now()));
  const query = useMemo(() => readUsageParams(params, today), [params, today]);

  const selectGrouping = useCallback(
    (grouping: UsageGrouping) => {
      setParams((previous) => {
        const updated = new URLSearchParams(previous);
        if (grouping === 'day') updated.delete('groupBy');
        else updated.set('groupBy', grouping);
        return updated;
      });
    },
    [setParams],
  );

  const apply = useCallback(
    (range: { readonly from: string; readonly to: string }) => {
      if (range.from === query.from && range.to === query.to) return;
      setParams((previous) => {
        const updated = new URLSearchParams(previous);
        updated.set('from', range.from);
        updated.set('to', range.to);
        return updated;
      });
    },
    [query.from, query.to, setParams],
  );

  return { query, selectGrouping, apply };
}
