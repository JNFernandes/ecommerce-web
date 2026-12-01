import type { Product, ProductPage } from '@/shared/api/services/inventory';
import { canAdd, stockStateOf } from '@/shared/lib/stock';
import { SHOP_PAGE_SIZE, type ShopSort, type ShopView } from './shopView';

/** What the Shop shows for the loaded catalog and the current view. */
export interface ShopResults {
  /** The products on the current page. */
  readonly products: readonly Product[];
  /** Products left after search and filter, before paging. */
  readonly matchCount: number;
  /** The effective page: a page beyond the range is page 1. */
  readonly page: number;
  /** At least 1. */
  readonly pageCount: number;
  /** True when the catalog itself has no products. */
  readonly catalogEmpty: boolean;
  /** Set when the catalog has more products than were loaded. */
  readonly truncated: { readonly shown: number; readonly total: number } | null;
}

/** Natural, case-insensitive name order ("Item 2" before "Item 10"). */
const collator = new Intl.Collator('en', { numeric: true, sensitivity: 'base' });

/** True when the product's name or SKU contains the search, ignoring case and outer spaces. */
export function matchesSearch(product: Product, search: string): boolean {
  const needle = search.trim().toLocaleLowerCase('en');
  if (needle === '') return true;
  return (
    product.name.toLocaleLowerCase('en').includes(needle) ||
    product.id.toLocaleLowerCase('en').includes(needle)
  );
}

/** A sorted copy; equal names keep catalog order in both directions (stable sort). */
export function sortProducts(products: readonly Product[], sort: ShopSort): Product[] {
  const copy = [...products];
  if (sort === 'featured') return copy;
  const direction = sort === 'name-asc' ? 1 : -1;
  return copy.sort((a, b) => direction * collator.compare(a.name, b.name));
}

/** Search → in-stock filter → sort → page slice, all in the browser (research A-12). */
export function shopResults(catalog: ProductPage, view: ShopView): ShopResults {
  const matches = catalog.items.filter(
    (product) =>
      matchesSearch(product, view.q) &&
      (!view.inStockOnly || canAdd(stockStateOf(product.availableQuantity))),
  );
  const pageCount = Math.max(1, Math.ceil(matches.length / SHOP_PAGE_SIZE));
  const page = view.page <= pageCount ? view.page : 1;
  const start = (page - 1) * SHOP_PAGE_SIZE;
  return {
    products: sortProducts(matches, view.sort).slice(start, start + SHOP_PAGE_SIZE),
    matchCount: matches.length,
    page,
    pageCount,
    catalogEmpty: catalog.items.length === 0,
    truncated:
      catalog.total > catalog.items.length
        ? { shown: catalog.items.length, total: catalog.total }
        : null,
  };
}
