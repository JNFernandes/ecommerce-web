import { useQueries, type QueryObserverResult } from '@tanstack/react-query';
import { useCallback, useMemo } from 'react';
import { getProduct, type Product } from '@/shared/api/services/inventory';
import { ordersKeys } from '../ordersKeys';

/** How long a product name is reused before it is read again. */
const NAME_STALE_MS = 5 * 60_000;

export interface UseProductNamesResult {
  /** The product's name, or "Product {first 8 characters}" while loading, gone or failed. */
  readonly labelOf: (productId: string) => string;
}

/** The neutral reference shown instead of a product name. */
export function productReference(productId: string): string {
  return `Product ${productId.slice(0, 8).toUpperCase()}`;
}

/**
 * Product names for an order's items (research R7, A-19: Orders carries none): one public catalog
 * read per distinct product, cached for five minutes and never retried. A slow, failed or `404`
 * read never blocks the items: they show the neutral reference until a name arrives.
 */
export function useProductNames(productIds: readonly string[]): UseProductNamesResult {
  const key = [...new Set(productIds)].join('\n');
  const ids = useMemo(() => (key === '' ? [] : key.split('\n')), [key]);
  const combine = useCallback(
    (results: readonly QueryObserverResult<Product>[]) => {
      const names = new Map<string, string>();
      results.forEach((result, index) => {
        const id = ids[index];
        if (id !== undefined && result.data) names.set(id, result.data.name);
      });
      return names;
    },
    [ids],
  );
  const names = useQueries({
    queries: ids.map((id) => ({
      queryKey: ordersKeys.product(id),
      queryFn: ({ signal }: { signal: AbortSignal }) => getProduct(id, { signal }),
      staleTime: NAME_STALE_MS,
      retry: false,
    })),
    combine,
  });
  const labelOf = useCallback(
    (productId: string) => names.get(productId) ?? productReference(productId),
    [names],
  );
  return { labelOf };
}
