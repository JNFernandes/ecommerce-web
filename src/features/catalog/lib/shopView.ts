/** How the Shop orders its products. `featured` is catalog order (id ascending). */
export type ShopSort = 'featured' | 'name-asc' | 'name-desc';

/** The Shop's view, held in the URL (routing state): `?q&stock=in&sort&page`. */
export interface ShopView {
  /** Trimmed search text, at most `SEARCH_MAX_LENGTH` characters; `''` means no search. */
  readonly q: string;
  readonly inStockOnly: boolean;
  readonly sort: ShopSort;
  /** 1-based page; values beyond the result range are corrected by `shopResults`. */
  readonly page: number;
}

export const DEFAULT_SHOP_VIEW: ShopView = { q: '', inStockOnly: false, sort: 'featured', page: 1 };

/** Products per Shop page. */
export const SHOP_PAGE_SIZE = 24;

/** Longest search kept from the input or the address. */
export const SEARCH_MAX_LENGTH = 100;

const PAGE_PATTERN = /^[1-9]\d{0,3}$/;

function parseSort(raw: string | null): ShopSort {
  return raw === 'name-asc' || raw === 'name-desc' ? raw : 'featured';
}

/**
 * Reads a Shop view from the address. Anything malformed falls back to its default, a repeated
 * param uses its first value and unknown params are ignored (data-model "Parsing rules").
 */
export function parseShopView(params: URLSearchParams): ShopView {
  const page = params.get('page');
  return {
    q: (params.get('q') ?? '').trim().slice(0, SEARCH_MAX_LENGTH),
    inStockOnly: params.get('stock') === 'in',
    sort: parseSort(params.get('sort')),
    page: page !== null && PAGE_PATTERN.test(page) ? Number(page) : 1,
  };
}

/** The canonical params of a view, in a stable order, with every default omitted. */
export function toSearchParams(view: ShopView): URLSearchParams {
  const params = new URLSearchParams();
  if (view.q !== '') params.set('q', view.q);
  if (view.inStockOnly) params.set('stock', 'in');
  if (view.sort !== 'featured') params.set('sort', view.sort);
  if (view.page > 1) params.set('page', String(view.page));
  return params;
}

/** Applies `patch`; a change to the search, the stock filter or the sort returns to page 1. */
export function withChange(view: ShopView, patch: Partial<ShopView>): ShopView {
  const next = { ...view, ...patch };
  const resetsPage =
    next.q !== view.q || next.inStockOnly !== view.inStockOnly || next.sort !== view.sort;
  return resetsPage ? { ...next, page: 1 } : next;
}
