import { CATALOG_LOAD_LIMIT } from '@/shared/api/services/inventory';

/** The catalog feature's single key factory (principle I). */
export const catalogKeys = {
  all: ['catalog'] as const,
  list: () => [...catalogKeys.all, 'list', { limit: CATALOG_LOAD_LIMIT }] as const,
  product: (id: string) => [...catalogKeys.all, 'product', id] as const,
};
