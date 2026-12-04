import { focusManager } from '@tanstack/react-query';
import { useCallback, useEffect, useRef, useSyncExternalStore } from 'react';
import { pendingPollDelay } from './polling';

export interface UsePendingPollingArgs<T> {
  /** Some visible order is pending: polling runs only while this is true. */
  readonly active: boolean;
  /** A value that changes when a watched status changes (e.g. the status); restarts the back-off. */
  readonly watch: T;
}

/** What the schedule reads of a query; any TanStack `Query` fits. */
export interface PolledQuery {
  readonly state: {
    readonly status: string;
    readonly dataUpdateCount: number;
    readonly dataUpdatedAt: number;
  };
}

export interface UsePendingPollingResult {
  /** Pass as the query's `refetchInterval` (with `refetchIntervalInBackground: false`). */
  readonly refetchInterval: (query: PolledQuery) => number | false;
  /**
   * Pass as the query's `refetchOnWindowFocus`. While polling, a focus or visibility event re-reads
   * only when the tab was hidden since the last answer (a check was skipped); otherwise the
   * schedule alone decides (FR-062). When not polling, it is `true`, the usual behaviour.
   */
  readonly refetchOnWindowFocus: (query: PolledQuery) => boolean;
  /** `active` and the tab visible: shows the "Updating" indicator. */
  readonly isPolling: boolean;
}

const subscribeFocus = (onChange: () => void): (() => void) => focusManager.subscribe(onChange);
const readFocus = (): boolean => focusManager.isFocused();

/**
 * The single polling schedule for pending orders (research R4, ADR 0005): `pendingPollDelay`
 * (3 s ×10, then 6 s, 12 s and 15 s) while `active`. The schedule restarts at 3 s when `watch`
 * changes, when the tab becomes visible again after being hidden (and checks at once), and after
 * a failed check is retried. A focus or visibility event while the tab stays visible neither checks
 * nor restarts the schedule. A query in error is not polled (no silent retries), and callers pass
 * `refetchIntervalInBackground: false` so nothing is sent while the tab is hidden.
 */
export function usePendingPolling<T>({
  active,
  watch,
}: UsePendingPollingArgs<T>): UsePendingPollingResult {
  const activeRef = useRef(active);
  const watchRef = useRef(watch);
  /** `dataUpdateCount` the attempts count from; `null` restarts the count at the next answer. */
  const baseRef = useRef<number | null>(null);

  // Declared before the caller's query, so these run before it re-reads its options.
  useEffect(() => {
    activeRef.current = active;
  }, [active]);
  useEffect(() => {
    if (Object.is(watchRef.current, watch)) return;
    watchRef.current = watch;
    baseRef.current = null;
  }, [watch]);
  /** When the tab was last hidden (`null`: not since mount). */
  const hiddenAtRef = useRef<number | null>(null);
  useEffect(() => {
    let wasFocused = focusManager.isFocused();
    return focusManager.subscribe((focused) => {
      if (!focused) hiddenAtRef.current = Date.now();
      // TanStack reports every `visibilitychange`; only hidden → visible restarts the back-off.
      else if (!wasFocused) baseRef.current = null;
      wasFocused = focused;
    });
  }, []);

  const refetchInterval = useCallback((query: PolledQuery): number | false => {
    const { status, dataUpdateCount } = query.state;
    if (status === 'error') {
      baseRef.current = null;
      return false;
    }
    if (!activeRef.current) return false;
    if (dataUpdateCount === 0) return pendingPollDelay(0);
    baseRef.current ??= dataUpdateCount;
    return pendingPollDelay(dataUpdateCount - baseRef.current);
  }, []);

  const refetchOnWindowFocus = useCallback((query: PolledQuery): boolean => {
    if (!activeRef.current || query.state.status === 'error') return true;
    const hiddenAt = hiddenAtRef.current;
    return hiddenAt !== null && hiddenAt >= query.state.dataUpdatedAt;
  }, []);

  const visible = useSyncExternalStore(subscribeFocus, readFocus, readFocus);
  return { refetchInterval, refetchOnWindowFocus, isPolling: active && visible };
}
