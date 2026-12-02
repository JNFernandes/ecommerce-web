import { useQueries, useQueryClient, type QueryObserverResult } from '@tanstack/react-query';
import { useCallback } from 'react';
import { ApiError } from '@/shared/api/errors';
import { getProduct, priceOf, type Product } from '@/shared/api/services/inventory';
import type { StockProduct, StockSnapshot } from '@/shared/lib/cart';
import { cartKeys } from '../cartKeys';

export interface UseCartStockResult {
  /** One snapshot per product id, in the same order. */
  readonly snapshots: readonly StockSnapshot[];
  /**
   * Changes whenever a read settles with new data or a new error, so the cart reconciles once per
   * update and never on a plain re-render.
   */
  readonly version: string;
  /** Re-reads every product now (ignoring the cache) and resolves the fresh snapshots. */
  readonly refetchAll: () => Promise<readonly StockSnapshot[]>;
  /** Re-reads only the products whose last read failed. */
  readonly retryFailed: () => void;
}

/** `404` (unknown id) and `400` (an id the service refuses) both mean the product is gone. */
function isGone(error: unknown): boolean {
  return error instanceof ApiError && (error.status === 404 || error.status === 400);
}

function snapshotOfError(productId: string, error: unknown): StockSnapshot {
  if (isGone(error)) return { productId, kind: 'gone' };
  return {
    productId,
    kind: 'failed',
    requestId: error instanceof ApiError ? error.requestId : undefined,
  };
}

/** What the cart keeps of a product: its name, stock and usable price (`priceOf`). */
function stockProductOf(product: Product): StockProduct {
  return {
    name: product.name,
    availableQuantity: product.availableQuantity,
    unitPrice: priceOf(product),
  };
}

function snapshotOf(productId: string, query: QueryObserverResult<Product>): StockSnapshot {
  if (query.isError) return snapshotOfError(productId, query.error);
  if (query.data) return { productId, kind: 'found', product: stockProductOf(query.data) };
  return { productId, kind: 'pending' };
}

function stockQuery(productId: string) {
  return {
    queryKey: cartKeys.stock(productId),
    queryFn: ({ signal }: { signal: AbortSignal }) => getProduct(productId, { signal }),
    staleTime: 0,
  };
}

/**
 * Re-reads the stock of every product in the cart on each visit (research R5): one public
 * `GET /api/inventory/products/{id}` per line, never served from a stale cache. The client already
 * retries safe reads on network errors and `502`–`504`; a `404` is final ("gone").
 */
export function useCartStock(productIds: readonly string[]): UseCartStockResult {
  const client = useQueryClient();
  const combine = useCallback(
    (results: readonly QueryObserverResult<Product>[]) => ({
      snapshots: productIds.map((id, i) => {
        const result = results[i];
        return result ? snapshotOf(id, result) : pendingOf(id);
      }),
      version: results
        .map((q) => `${String(q.dataUpdatedAt)}:${String(q.errorUpdatedAt)}`)
        .join('|'),
    }),
    [productIds],
  );
  const { snapshots, version } = useQueries({
    queries: productIds.map((productId) => ({
      ...stockQuery(productId),
      refetchOnMount: 'always' as const,
      retry: false,
    })),
    combine,
  });

  const refetchAll = useCallback(
    async (): Promise<readonly StockSnapshot[]> =>
      Promise.all(
        productIds.map(async (productId): Promise<StockSnapshot> => {
          try {
            const product = await client.query(stockQuery(productId));
            return { productId, kind: 'found', product: stockProductOf(product) };
          } catch (error) {
            return snapshotOfError(productId, error);
          }
        }),
      ),
    [client, productIds],
  );

  const retryFailed = useCallback(() => {
    for (const snapshot of snapshots) {
      if (snapshot.kind === 'failed') {
        void client.refetchQueries({ queryKey: cartKeys.stock(snapshot.productId), exact: true });
      }
    }
  }, [client, snapshots]);

  return { snapshots, version, refetchAll, retryFailed };
}

function pendingOf(productId: string): StockSnapshot {
  return { productId, kind: 'pending' };
}
