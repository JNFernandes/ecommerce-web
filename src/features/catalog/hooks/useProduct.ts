import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useCallback } from 'react';
import { ApiError } from '@/shared/api/errors';
import { getProduct, type Product, type ProductPage } from '@/shared/api/services/inventory';
import { canAdd, stockStateOf, type StockState } from '@/shared/lib/stock';
import { useCartQuantity } from '@/shared/store/cart';
import { catalogKeys } from '../catalogKeys';
import { CATALOG_STALE_TIME_MS } from './useCatalog';

export type BlockedReason = 'soldOut' | 'unknown' | 'allInCart';

/** The detail page's view model (specs/002-catalog/data-model.md "Detail view model"). */
export type ProductView =
  | { readonly status: 'loading' }
  | { readonly status: 'notFound' }
  | {
      readonly status: 'error';
      readonly requestId?: string | undefined;
      readonly retry: () => void;
    }
  | {
      readonly status: 'success';
      readonly product: Product;
      readonly stock: StockState;
      /** Units of this product already in the cart. */
      readonly inCart: number;
      /** Units that can still be added; 0 disables the stepper and the button. */
      readonly addable: number;
      readonly blockedReason: BlockedReason | null;
    };

/** `404` (unknown id) and `400` (an id the service refuses) both mean "not in the shop". */
function isNotFound(error: unknown): boolean {
  return error instanceof ApiError && (error.status === 404 || error.status === 400);
}

function blockedReasonOf(stock: StockState, addable: number): BlockedReason | null {
  if (stock.kind === 'soldOut') return 'soldOut';
  if (!canAdd(stock)) return 'unknown';
  return addable === 0 ? 'allInCart' : null;
}

/**
 * One product by id, shown at once from the cached catalog when it holds that exact id (and is
 * under a minute old), otherwise fetched. Combined with the cart to say how many units can still
 * be added.
 */
export function useProduct(id: string): ProductView {
  const client = useQueryClient();
  const query = useQuery({
    queryKey: catalogKeys.product(id),
    queryFn: ({ signal }) => getProduct(id, { signal }),
    staleTime: CATALOG_STALE_TIME_MS,
    initialData: () =>
      client.getQueryData<ProductPage>(catalogKeys.list())?.items.find((item) => item.id === id),
    initialDataUpdatedAt: () => client.getQueryState(catalogKeys.list())?.dataUpdatedAt,
  });
  const inCart = useCartQuantity(id);
  const { refetch } = query;
  const retry = useCallback(() => {
    void refetch();
  }, [refetch]);

  if (query.data) {
    const stock = stockStateOf(query.data.availableQuantity);
    const addable = canAdd(stock) ? Math.max(0, query.data.availableQuantity - inCart) : 0;
    return {
      status: 'success',
      product: query.data,
      stock,
      inCart,
      addable,
      blockedReason: blockedReasonOf(stock, addable),
    };
  }
  if (query.isError) {
    if (isNotFound(query.error)) return { status: 'notFound' };
    return {
      status: 'error',
      requestId: query.error instanceof ApiError ? query.error.requestId : undefined,
      retry,
    };
  }
  return { status: 'loading' };
}
