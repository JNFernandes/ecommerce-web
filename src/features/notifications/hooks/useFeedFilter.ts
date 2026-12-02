import { useCallback, useEffect } from 'react';
import { useSearchParams } from 'react-router';
import { FILTER_PARAM, isValidFilterParam, parseFilter, type FeedFilter } from '../lib/feedFilter';

export interface UseFeedFilterResult {
  readonly filter: FeedFilter;
  readonly setFilter: (filter: FeedFilter) => void;
}

/**
 * The feed's filter, kept in the URL (data-model "Routing state"): `?filter=orders` for order
 * updates, absent for All. Choosing a filter pushes a history entry so Back returns to the previous
 * one; an invalid value is replaced with All without adding a history entry. Other parameters are
 * kept.
 */
export function useFeedFilter(): UseFeedFilterResult {
  const [params, setParams] = useSearchParams();
  const filter = parseFilter(params);

  const write = useCallback(
    (next: FeedFilter, replace: boolean) => {
      setParams(
        (previous) => {
          const updated = new URLSearchParams(previous);
          updated.delete(FILTER_PARAM);
          if (next === 'orders') updated.set(FILTER_PARAM, next);
          return updated;
        },
        { replace },
      );
    },
    [setParams],
  );

  const valid = isValidFilterParam(params);
  useEffect(() => {
    if (!valid) write('all', true);
  }, [valid, write]);

  const setFilter = useCallback(
    (next: FeedFilter) => {
      write(next, false);
    },
    [write],
  );
  return { filter, setFilter };
}
