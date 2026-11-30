import { QueryClient } from '@tanstack/react-query';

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
