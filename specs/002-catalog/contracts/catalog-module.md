# Contract: catalog modules, cart store and view-model hooks

Internal interfaces other layers rely on. Shapes are in [../data-model.md](../data-model.md).

## `shared/lib/stock.ts` (new)

```ts
export const LOW_STOCK_THRESHOLD = 5;
export type StockState = /* see data-model */;
/** Derives the stock state from a snapshot quantity; non-whole or negative → 'unknown'. */
export function stockStateOf(availableQuantity: number): StockState;
/** True for 'inStock' and 'low'. */
export function canAdd(state: StockState): boolean;
```

## `shared/lib/cart.ts` (new, pure)

```ts
export function addToLines(
  lines,
  item,
  quantity,
): { lines; result: 'added' | 'full' | 'unavailable'; added: number };
export function setLineQuantity(lines, productId, quantity): CartLine[];
export function removeLine(lines, productId): CartLine[];
export function countOf(lines): number;
export function quantityOf(lines, productId): number;
```

## `shared/store/cart.ts` (new)

```ts
/** In-memory cart shared by the header, catalog, and (US-03) cart and checkout. Never persisted. */
export const useCartStore: UseBoundStore<StoreApi<CartState & CartActions>>;
interface CartActions {
  add(item: { productId: string; name: string; available: number }, quantity: number): AddResult;
  undo(token: number): void;
  setQuantity(productId: string, quantity: number): void;
  remove(productId: string): void;
  clear(): void;
}
export function useCartCount(): number;
export function useCartQuantity(productId: string): number;
/** Non-React access for the app's session-end listener. */
export function clearCart(): void;
```

## `shared/lib/useDebouncedValue.ts` (new)

```ts
/** Returns `value` once it has stopped changing for `delayMs` (250 ms default). */
export function useDebouncedValue<T>(value: T, delayMs?: number): T;
```

## `shared/api/services/inventory.ts` (changed)

`productSchema`, `productPageSchema`, `Product`, `ProductPage`, `CATALOG_LOAD_LIMIT`,
`listProducts`, `getProduct` — see [inventory-api.md](inventory-api.md). Both call `apiRequest` with
`auth: 'none'` and the caller's `signal`. Doc comments state the endpoint and that the API is public.

## `features/catalog` (new)

Public surface:

```ts
// features/catalog/index.ts
export { catalogKeys } from './catalogKeys';
// features/catalog/pages.ts (lazy-loaded by the router only)
export { ShopPage } from './ShopPage';
export { ProductPage } from './ProductPage';
```

Internal modules:

| Module                            | Responsibility                                                                                                                 |
| --------------------------------- | ------------------------------------------------------------------------------------------------------------------------------ |
| `catalogKeys.ts`                  | `all`, `list()`, `product(id)`                                                                                                 |
| `lib/shopView.ts`                 | `ShopView`, defaults, `parseShopView`, `toSearchParams`, `withChange(view, patch)` (resets page)                               |
| `lib/shopResults.ts`              | `matchesSearch`, `sortProducts` (collator), `shopResults(page, view)`                                                          |
| `lib/backToShop.ts`               | `shopLinkState(search)`, `backToShopHref(state: unknown)`                                                                      |
| `hooks/useCatalog.ts`             | `useQuery(catalogKeys.list(), listProducts, staleTime 60 s)`                                                                   |
| `hooks/useShop.ts`                | View model of the Shop: reads/writes the URL view, owns search text + debounce, canonicalises the URL, returns the state below |
| `hooks/useProduct.ts`             | `useQuery(catalogKeys.product(id))` seeded from the list; maps to `ProductView`                                                |
| `hooks/useAddToCart.ts`           | `addToCart(product, quantity)`: calls the cart store, pushes the "Added to cart" toast with Undo, or the "all in cart" toast   |
| `components/ShopToolbar.tsx`      | search field, "In stock only", sort select (render only)                                                                       |
| `components/ProductCard.tsx`      | plate, SKU, name link, `StockBadge`, Add to cart                                                                               |
| `components/ProductGrid.tsx`      | `ul.grid-products` of cards; `ProductGridSkeleton`                                                                             |
| `components/ResultCount.tsx`      | the polite `role="status"` count line, focus target after paging                                                               |
| `ShopPage.tsx`, `ProductPage.tsx` | compose hook + components; title and `h1`                                                                                      |

`useShop()` returns:

```ts
interface ShopModel {
  readonly view: ShopView;
  readonly searchText: string; // the input's live text
  readonly setSearchText: (text: string) => void;
  readonly setInStockOnly: (value: boolean) => void; // push
  readonly setSort: (sort: ShopSort) => void; // push
  readonly pageHref: (page: number) => string; // for Pagination links
  readonly clearFilters: () => void; // push '/', clear text, focus search
  readonly searchRef: RefObject<HTMLInputElement | null>;
  readonly resultsRef: RefObject<HTMLElement | null>; // count line, focused after a page change
  readonly state:
    | { readonly status: 'loading' }
    | {
        readonly status: 'error';
        readonly requestId?: string | undefined;
        readonly retry: () => void;
      }
    | { readonly status: 'emptyCatalog' }
    | { readonly status: 'noMatches'; readonly results: ShopResults }
    | { readonly status: 'success'; readonly results: ShopResults };
  readonly linkState: { readonly shopSearch: string }; // passed on product links
}
```

`useAddToCart()` returns `{ addToCart(product: Product, quantity?: number): AddResult }`; it is the
only caller of `useCartStore.add` in the feature, so card and detail page behave identically.

## App-layer wiring (changed)

- `App.tsx`: the `onSessionEnd` listener also calls `clearCart()`.
- `AppLayout.tsx`: passes `cart={{ href: '/cart', count: useCartCount() }}` to `AppHeader`; shows
  `PageSkeleton` only for pathname changes (research R14).
- `useRouteFocus.ts`: compares `pathname` instead of `key`.
- `routes.tsx`: index → `ShopPage` (lazy from `@/features/catalog/pages`); new public route
  `products/:productId` → `ProductPage`; `HomePage.tsx` is removed.

## Lint

No new restriction is needed: `features/catalog` imports only `shared`; `shared/store/cart` imports
only `shared/lib`. The existing boundary rule covers it.
