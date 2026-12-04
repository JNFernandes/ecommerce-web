import { focusManager, QueryClient } from '@tanstack/react-query';

/**
 * Server state lives only in TanStack Query (ADR 0002). Retries are off here because
 * `shared/api` already retries safe reads with backoff and never retries mutations.
 *
 * `networkMode: 'always'` (specs/008 research R6): while the browser is offline a request fails
 * at once with the normal error state instead of pausing. TanStack's default (`'online'`) would
 * hold a mutation and send it on reconnect, so an order placed offline could be sent later
 * without the person asking again (principle IV).
 */
export function createQueryClient(): QueryClient {
  return new QueryClient({
    defaultOptions: {
      queries: {
        staleTime: 30_000,
        retry: false,
        refetchOnWindowFocus: true,
        networkMode: 'always',
      },
      mutations: { retry: false, networkMode: 'always' },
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
