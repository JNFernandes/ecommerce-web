import type { ProductLinkState } from '../components/ProductCard';
import { parseShopView, toSearchParams } from './shopView';

/** The router state product links carry: the Shop's current canonical query string. */
export function shopLinkState(search: string): ProductLinkState {
  return { shopSearch: search };
}

function shopSearchOf(state: unknown): string | null {
  if (typeof state !== 'object' || state === null || !('shopSearch' in state)) return null;
  const { shopSearch } = state;
  return typeof shopSearch === 'string' ? shopSearch : null;
}

/**
 * Where "Back to shop" goes: the Shop view the visitor came from, re-parsed and re-serialised so
 * only a valid Shop address under `/` is ever used (never the raw string, no open redirect).
 * Missing or malformed state → the default Shop.
 */
export function backToShopHref(state: unknown): string {
  const search = shopSearchOf(state);
  if (search === null) return '/';
  const params = toSearchParams(parseShopView(new URLSearchParams(search))).toString();
  return params === '' ? '/' : `/?${params}`;
}
