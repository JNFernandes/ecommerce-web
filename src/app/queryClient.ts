import { focusManager, QueryClient } from '@tanstack/react-query';

/**
 * Server state lives only in TanStack Query (ADR 0002). Retries are off here because
 * `shared/api` already retries safe reads with backoff and never retries mutations.
 */
export function createQueryClient(): QueryClient {
  return new QueryClient({
    defaultOptions: {
      queries: { staleTime: 30_000, retry: false, refetchOnWindowFocus: true },
      mutations: { retry: false },
    },
  });
}

/**
 * Tells TanStack Query when the page is in view (research R4): a change of tab visibility and the
 * window regaining focus both re-check it, so the notifications head read pauses while the tab is
 * hidden and refreshes at once when it is shown or focused again. Losing window focus alone does
 * not pause it (the page is still visible). Returns the cleanup.
 */
export function setupFocusEvents(): () => void {
  let cleanup: () => void = () => undefined;
  focusManager.setEventListener((handleFocus) => {
    const onChange = () => {
      handleFocus();
    };
    window.addEventListener('visibilitychange', onChange, false);
    window.addEventListener('focus', onChange, false);
    cleanup = () => {
      window.removeEventListener('visibilitychange', onChange);
      window.removeEventListener('focus', onChange);
    };
    return cleanup;
  });
  return () => {
    cleanup();
  };
}
