import { useQuery } from '@tanstack/react-query';
import { useCallback, useState } from 'react';
import { getUsageSummary, type UsageSummary } from '@/shared/api/services/aiUsage';
import { adminKeys } from '../adminKeys';
import { usageAnnouncement } from '../lib/copy';
import { adminFailure, resolveView, type AdminFailure } from '../lib/failure';
import { daysInclusive, type UsageQuery } from '../lib/usageRange';

export type UsageSummaryState = 'loading' | 'empty' | 'error' | 'forbidden' | 'success';

export interface UseUsageSummaryResult {
  readonly state: UsageSummaryState;
  /** The summary, in the `empty` and `success` states only. */
  readonly summary: UsageSummary | null;
  /** Why the read failed, in the `error` and `forbidden` states. */
  readonly failure: AdminFailure | null;
  readonly retry: () => void;
  /** The previous result is shown while a new range or grouping loads. */
  readonly isUpdating: boolean;
  /** "Usage for 7 days, grouped by day", once a changed query's result has loaded. */
  readonly announcement: string;
}

const keyOf = (query: UsageQuery) => `${query.from}|${query.to}|${query.groupBy}`;

interface Announced {
  /** The query last loaded; `null` before the first result (never announced). */
  readonly key: string | null;
  readonly message: string;
}

/**
 * The assistant's usage summary for `query` (research R6, R8, R13): exactly `from`, `to` and
 * `groupBy` are sent. While a changed query loads, the previous result stays with `isUpdating`
 * (kept only from a success). A `forbidden` answer gives `forbidden` with no summary, even after an
 * earlier result; `totals.calls === 0` is `empty`.
 */
export function useUsageSummary(query: UsageQuery): UseUsageSummaryResult {
  const result = useQuery({
    queryKey: adminKeys.usage(query),
    queryFn: ({ signal }) => getUsageSummary(query, { signal }),
    // Usage totals for a chosen range: fresh for 30 s and re-read on focus, never polled.
    staleTime: 30_000,
    refetchOnWindowFocus: true,
    placeholderData: (previous, previousQuery) =>
      previousQuery?.state.status === 'success' ? previous : undefined,
  });
  const { data, refetch } = result;
  const view = resolveView({
    isPending: result.isPending,
    error: result.error,
    hasData: data !== undefined,
  });
  const summary = view === 'success' && data ? data : null;
  const isUpdating = summary !== null && result.isPlaceholderData;

  const retry = useCallback(() => {
    void refetch();
  }, [refetch]);

  const [announced, setAnnounced] = useState<Announced>({ key: null, message: '' });
  const key = keyOf(query);
  if (summary !== null && !isUpdating && announced.key !== key) {
    // Derived state, adjusted while rendering: the first result is not announced.
    setAnnounced({
      key,
      message:
        announced.key === null
          ? announced.message
          : usageAnnouncement(daysInclusive(query.from, query.to), query.groupBy),
    });
  }

  let state: UsageSummaryState = view;
  if (summary !== null && summary.totals.calls === 0) state = 'empty';

  return {
    state,
    summary,
    failure: view === 'error' || view === 'forbidden' ? adminFailure(result.error) : null,
    retry,
    isUpdating,
    announcement: announced.message,
  };
}
