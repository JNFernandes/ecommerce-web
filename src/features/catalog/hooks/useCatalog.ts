import { useQuery, type UseQueryResult } from '@tanstack/react-query';
import { listProducts, type ProductPage } from '@/shared/api/services/inventory';
import { catalogKeys } from '../catalogKeys';

/** How long the loaded catalog is reused before a background refresh. */
export const CATALOG_STALE_TIME_MS = 60_000;

/** The first 200 products of the catalog (one request, reused for a minute). */
export function useCatalog(): UseQueryResult<ProductPage> {
  return useQuery({
    queryKey: catalogKeys.list(),
    queryFn: ({ signal }) => listProducts({ signal }),
    staleTime: CATALOG_STALE_TIME_MS,
  });
}
