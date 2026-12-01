# Contract: screens, copy and primitives (US-02)

All copy is sentence case and final unless a test proves it wrong. `{…}` are values.

## Routes

| Path                         | Access                            | Title (`<title>`)                                          | `h1`                         | Chunk                    |
| ---------------------------- | --------------------------------- | ---------------------------------------------------------- | ---------------------------- | ------------------------ |
| `/` (+ `?q&stock&sort&page`) | public                            | `Shop`                                                     | Shop                         | `features/catalog/pages` |
| `/products/:productId`       | public                            | `{name}`; not found: `Product not found`; error: `Product` | `{name}` / Product not found | `features/catalog/pages` |
| `/cart`                      | signed in (unchanged placeholder) | Your cart                                                  | Your cart                    | `features/cart`          |

The header nav item "Home" is renamed **Shop** (`/`, `end`).

## Shop (`/`)

Order (DOM = visual = focus): `h1` Shop → toolbar (search, "In stock only", sort) → result count →
truncation note (when needed) → results (grid / state) → pagination.

Toolbar:

- Search: `SearchField`, label "Search products" (visible), placeholder "Name or SKU",
  `maxLength={100}`, `autoComplete="off"`.
- `Checkbox` "In stock only".
- `Select` label "Sort by": Featured · Name A–Z · Name Z–A.

Result count (`role="status"`, `tabIndex={-1}`): "{n} products" / "1 product" / "0 products".
Truncation note (`total > loaded`): "Showing the first {loaded} of {total} products. Search and
filters apply to these."

States:

| State         | When                             | Content                                                                                                                                                                     |
| ------------- | -------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Loading       | list query pending, after 300 ms | `LoadingRegion` label "Loading products": 8 `ProductCard` skeletons in the grid; toolbar disabled; no count                                                                 |
| Empty catalog | 0 items loaded                   | `EmptyState` "No products yet" / "Products will appear here as soon as the shop adds them." No action; toolbar hidden                                                       |
| No matches    | items > 0, 0 after search/filter | `EmptyState` "No products match your search" / "Try a different name or SKU, or show products that are sold out." Action: `Button` outline "Clear filters"                  |
| Error         | query error                      | `ErrorState` "Products couldn't be loaded" / "Check your connection and try again." Retry "Try again"; `requestId` when present; toolbar disabled (kept, so nothing shifts) |
| Success       | otherwise                        | grid of `ProductCard`s for the current page; `Pagination` when `pageCount > 1`                                                                                              |

Product card (`li`, inside `ul.grid-products`, `article` with the name as its heading `h2`):

- `ProductPlate` (decorative); dimmed (`opacity` token utility) when sold out.
- SKU line: "SKU {id}" (`text-sm text-ink-soft`).
- Name: `h2` containing a `Link` to `/products/{encodeURIComponent(id)}` with `state.shopSearch`.
- `StockBadge`.
- `Button` "Add to cart", `aria-label="Add {name} to cart"`, full width, disabled when
  `!canAdd(stock)`.

Clear filters: navigates to `/` (push), empties the input, focuses the search field.

## Product detail (`/products/:productId`)

Order: back link → `h1` name → SKU → `StockBadge` → stepper + Add to cart → reason line.

- Back link: "← Back to shop" (arrow icon decorative), href from `backToShopHref(location.state)`.
- SKU: "SKU {id}".
- `QuantityStepper` label "Quantity", `min=1`, `max=max(1, addable)`, disabled when `addable = 0`.
- `Button` primary "Add to cart" (accessible name "Add {name} to cart"), disabled when
  `addable = 0`.
- Reason line (visible, `id` referenced by the button's `aria-describedby`):
  - sold out: "This product is sold out."
  - unknown: "Availability is unknown right now, so this product can't be added."
  - all in cart: "All available units are in your cart."
- In-cart hint when `inCart > 0` and addable > 0: "{inCart} already in your cart."
- `ProductPlate` large (decorative), beside the details from `sm` up, above on narrow screens.

States:

| State     | Content                                                                                                                                                                                             |
| --------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Loading   | after 300 ms, `LoadingRegion` "Loading the product": plate, heading, badge and control skeletons in the final layout                                                                                |
| Not found | `h1` "Product not found"; `EmptyState`-style text "This product isn't in the shop. It may have been removed, or the link may be wrong." + link "Back to shop" (default Shop). No id, no server text |
| Error     | `h1` "Product"; `ErrorState` "This product couldn't be loaded" / "Check your connection and try again." Retry; reference when present                                                               |
| Success   | as above                                                                                                                                                                                            |

## Add to cart feedback

| Result        | Toast                                                                                                                       |
| ------------- | --------------------------------------------------------------------------------------------------------------------------- |
| `added`       | success, group `cart-add`, title "Added to cart", description "{added} × {name}", action "Undo"; 8 s, pauses on hover/focus |
| `full`        | neutral, group `cart-add`, title "All available units of {name} are in your cart"                                           |
| `unavailable` | none (the button is disabled; defensive only)                                                                               |

Undo: restores the cart as it was before that add, dismisses the toast; the header count updates
and is announced.

## Header (changed `AppHeader`)

- New prop `cart: { href: string; count: number }`, rendered for everyone: icon link
  `aria-label` "Cart" / "Cart, 1 item" / "Cart, {n} items", `CountBadge` (decorative).
- Signed out: wordmark, nav (Shop), cart link, "Sign in". Signed in: notifications, assistant,
  cart, avatar menu (unchanged otherwise).
- Visually hidden `role="status"` inside the header: after the first render, announces
  "Cart, {n} items" (or "Cart is empty" at 0) each time the count changes.
- `HeaderAccount` drops `cartHref` and `cartCount`.

## Primitives

| Primitive             | Change      | Contract                                                                                                                                                                                                                             |
| --------------------- | ----------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `StockBadge`          | NEW         | `{ state: StockState; className? }`; colour + icon + word per data-model; same height as `StatusBadge`                                                                                                                               |
| `Pagination`          | NEW         | `{ page; pageCount; hrefFor(page): string; label?: string = 'Pages' }`; `nav` + list of links; Previous (omitted on page 1) and Next (omitted on the last page); `aria-current="page"`; ellipsis collapse; null when `pageCount ≤ 1` |
| `Toast`/`ToastRegion` | CHANGE      | optional `action { label; onAction }` (button "Undo", accessible name "Undo: {title}"); pressing runs it and dismisses; timer pauses on hover and focus-within; default 8 s with an action                                           |
| `AppHeader`           | CHANGE      | `cart` prop and live announcement as above                                                                                                                                                                                           |
| `ProductPlate`        | CHANGE      | optional `dimmed` prop (sold out)                                                                                                                                                                                                    |
| `grid-products`       | NEW utility | layout token in `styles.css` (research R16)                                                                                                                                                                                          |

Every new or changed primitive: tests with axe, a `/styleguide` entry in every state, and
`docs/design-system.md` updated in the same PR.

## Responsive and keyboard

- 360 px: one card column, toolbar stacks (search full width, then checkbox and sort), no
  horizontal page scroll; detail stacks plate above details.
- ≥ 640 px: toolbar in one row (search grows).
- Every target ≥ 44×44 px (cards' buttons `min-h-11`, pagination links `size-11` minimum).
- Keyboard: Tab order as listed; Enter on search does nothing special (results already follow);
  Escape in the search field clears it (native `type="search"` behaviour, then settles like typing).
