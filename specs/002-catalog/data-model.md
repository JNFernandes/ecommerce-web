# Data model: US-02 Catalog

Phase 1 of [plan.md](plan.md). Types are TypeScript as the code will declare them; decisions are in
[research.md](research.md).

## Product (server state, TanStack Query only)

Source: `GET /api/inventory/products[/{id}]` ([contracts/inventory-api.md](contracts/inventory-api.md)).

```ts
interface Product {
  readonly id: string; // also the SKU shown to visitors; case-sensitive, non-empty
  readonly name: string; // non-empty
  readonly availableQuantity: number; // a snapshot; may be any JSON number (see StockState)
}

interface ProductPage {
  readonly items: readonly Product[]; // catalog order: id ascending
  readonly total: number; // whole number ≥ 0, catalog size
  readonly limit: number;
  readonly offset: number;
}
```

Validation (R2): missing or empty `id`/`name`, missing or non-number `availableQuantity`, or a
malformed page envelope → the whole response is `INVALID_RESPONSE`. Extra fields are dropped.

Query keys (`features/catalog/catalogKeys.ts`, the feature's only factory):

| Key                                   | Data          | staleTime | Notes                                   |
| ------------------------------------- | ------------- | --------- | --------------------------------------- |
| `['catalog', 'list', { limit: 200 }]` | `ProductPage` | 60 s      | one request, offset 0                   |
| `['catalog', 'product', id]`          | `Product`     | 60 s      | `initialData` from the list when cached |

Cleared with the rest of the cache on session end (existing `onSessionEnd` listener).

## StockState (derived, `shared/lib/stock.ts`)

```ts
type StockState =
  | { readonly kind: 'inStock' } //  integer > 5
  | { readonly kind: 'low'; readonly count: number } // integer 1..5
  | { readonly kind: 'soldOut' } // 0
  | { readonly kind: 'unknown' }; // negative, fractional or otherwise not a whole number ≥ 0

const LOW_STOCK_THRESHOLD = 5;
function stockStateOf(availableQuantity: number): StockState;
function canAdd(state: StockState): boolean; // inStock | low
```

| kind      | Label                | Badge                   | Plate  | Add to cart |
| --------- | -------------------- | ----------------------- | ------ | ----------- |
| `inStock` | In stock             | spruce tint, check icon | normal | enabled     |
| `low`     | Only N left          | amber tint, alert icon  | normal | enabled     |
| `soldOut` | Sold out             | bone/line, cross icon   | dimmed | disabled    |
| `unknown` | Availability unknown | bone/line, info icon    | normal | disabled    |

## ShopView (routing state, the URL)

```ts
type ShopSort = 'featured' | 'name-asc' | 'name-desc';

interface ShopView {
  readonly q: string; // trimmed, ≤ 100 chars; '' = no search
  readonly inStockOnly: boolean;
  readonly sort: ShopSort;
  readonly page: number; // ≥ 1
}

const DEFAULT_SHOP_VIEW: ShopView = { q: '', inStockOnly: false, sort: 'featured', page: 1 };
const SHOP_PAGE_SIZE = 24;
const SEARCH_MAX_LENGTH = 100;
```

URL mapping (R6): `q` ↔ `q`; `inStockOnly: true` ↔ `stock=in`; `sort` ↔ `sort=name-asc|name-desc`;
`page > 1` ↔ `page=N`. Defaults are omitted. Parsing rules:

| Raw                                | Parsed                          |
| ---------------------------------- | ------------------------------- |
| `q` absent, empty or whitespace    | `''`                            |
| `q` longer than 100 chars          | first 100 chars (after trim)    |
| `stock` anything but `in`          | `false`                         |
| `sort` anything but the two names  | `'featured'`                    |
| `page` not `^[1-9]\d{0,3}$`        | `1`                             |
| `page` > page count of the results | `1` (applied by the view model) |
| repeated param                     | first value                     |
| unknown params                     | dropped on canonicalisation     |

Transitions: changing `q`, `inStockOnly` or `sort` resets `page` to 1. "Clear filters" →
`DEFAULT_SHOP_VIEW` (address `/`). Search writes replace the history entry; the others push.

Derived (pure, `features/catalog/lib/shopResults.ts`):

```ts
interface ShopResults {
  readonly products: readonly Product[]; // the current page
  readonly matchCount: number; // after search + filter, before paging
  readonly page: number; // effective page (out of range → 1)
  readonly pageCount: number; // ≥ 1
  readonly catalogEmpty: boolean; // items.length === 0
  readonly truncated: { readonly shown: number; readonly total: number } | null; // total > items
}
function shopResults(page: ProductPage, view: ShopView): ShopResults;
```

Order of application: search → in-stock filter → sort (stable) → page slice.

## Back-to-Shop state (router location state)

Product links on the Shop pass `state: { shopSearch: string }` (the current canonical query string,
e.g. `?q=key&stock=in`). The detail page's back link uses `'/' + toSearchParams(parseShopView(
new URLSearchParams(state.shopSearch)))`, so only a re-serialised, valid Shop view is ever used
(never a raw string, no open redirect). Missing or non-string state → `/`.

## Cart (UI state, `shared/store/cart.ts`, memory only)

```ts
interface CartLine {
  readonly productId: string;
  readonly name: string; // for labels; refreshed on each add
  readonly quantity: number; // whole number, 1..available
  readonly available: number; // last known availableQuantity (whole number ≥ 1 when added)
}

interface CartState {
  readonly lines: readonly CartLine[]; // insertion order
  readonly lastAdd: { readonly token: number; readonly before: readonly CartLine[] } | null;
}

type AddResult =
  | { readonly status: 'added'; readonly added: number; readonly token: number }
  | { readonly status: 'full' } // line already at the cap: cart unchanged
  | { readonly status: 'unavailable' }; // stock not a whole number > 0: cart unchanged
```

Rules (FR-020, FR-021, R10):

| Action                               | Effect                                                                                                                                                                                                              |
| ------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `add(item, q)` (q whole ≥ 1)         | line `available := item.available`, `name := item.name`; `quantity := min(old + q, available)`; `added` = increase; if increase is 0 → `full`; `lastAdd := { token: next, before: previous lines }` only on `added` |
| `add` with `available` not whole > 0 | `unavailable`, nothing changes                                                                                                                                                                                      |
| `undo(token)`                        | if `lastAdd?.token === token`: `lines := before`, `lastAdd := null`; else no-op                                                                                                                                     |
| `setQuantity(id, q)`                 | `q ≤ 0` → remove line; else `quantity := min(round(q), available)`; `lastAdd := null`                                                                                                                               |
| `remove(id)`, `clear()`              | as named; `lastAdd := null`                                                                                                                                                                                         |
| session end (any cause)              | `clear()` (App `onSessionEnd` listener)                                                                                                                                                                             |
| session start                        | unchanged                                                                                                                                                                                                           |
| page reload                          | store re-created empty (no persistence)                                                                                                                                                                             |

Derived: `count = Σ quantity` (header); `quantityOf(productId)`; `addableOf(productId, available) =
max(0, available − quantityOf(productId))` (detail stepper max).

Invariant (SC-004): for every line, `1 ≤ quantity ≤ available` after any sequence of actions.

## Toast (UI state, `shared/store/ui.ts`, changed)

```ts
interface ToastMessage {
  readonly id: number;
  readonly tone: 'neutral' | 'success' | 'danger';
  readonly title: string;
  readonly description?: string | undefined;
  readonly action?: { readonly label: string; readonly onAction: () => void } | undefined; // NEW
  readonly group?: string | undefined; // NEW: pushing a toast removes queued ones of the same group
}
```

## Detail view model (`useProduct`)

```ts
type ProductView =
  | { readonly status: 'loading' }
  | { readonly status: 'notFound' } // 404 or 400
  | {
      readonly status: 'error';
      readonly requestId?: string | undefined;
      readonly retry: () => void;
    }
  | {
      readonly status: 'success';
      readonly product: Product;
      readonly stock: StockState;
      readonly inCart: number;
      readonly addable: number; // 0 disables stepper and button
      readonly blockedReason: 'soldOut' | 'unknown' | 'allInCart' | null;
    };
```

Stepper value is local state: starts at 1, clamped to `[1, max(1, addable)]` whenever `addable`
changes, reset to 1 after a successful add.
