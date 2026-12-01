---
description: 'Task list for US-02 Catalog (product list and product detail)'
---

# Tasks: US-02 Catalog (product list and product detail)

**Input**: Design documents from `specs/002-catalog/`

**Prerequisites**: [plan.md](plan.md), [spec.md](spec.md), [research.md](research.md),
[data-model.md](data-model.md), [contracts/](contracts/), [quickstart.md](quickstart.md)

**Tests**: Required. The constitution (principles XI and XII) asks for happy-path and error/edge
tests for every new module, an axe check in every component test, MSW for HTTP and an e2e test for
the "browse and add to cart" critical flow. Within each story, write the tests first and see them
fail. Test names follow `should_…`; query by role and name; fake timers for debounce, no sleeps.

**Organization**: Tasks are grouped by user story. Stories run in the plan's delivery order
(US1 → US4 → US2 → US3), not spec order, because US1, US2 and US4 are all P1 and the cart (US4)
is what makes the Shop's Add to cart button work.

**After every task**: run `npm run check` (lint → format:check → typecheck → test:coverage →
build). Never commit a failing gate. Commit as `feat(US-02): …`, `test(US-02): …`,
`docs(US-02): …`.

## Format: `[ID] [P?] [Story] Description`

- **[P]**: Can run in parallel (different files, no dependency on an unfinished task)
- **[Story]**: Which user story the task belongs to (US1–US4)
- Paths are from the repository root (single project: `src/`, `e2e/`, `docs/`)

---

## Phase 1: Setup (Shared Infrastructure)

**Purpose**: Test fixtures, icons and the layout utility that later tasks build on. No new
dependencies are installed.

- [x] T001 [P] Create MSW handlers and fixtures in `src/shared/test/handlers/inventory.ts`: the five seeded products from `contracts/inventory-api.md` (SKU-001 Wireless Mouse 10, SKU-002 Mechanical Keyboard 25, SKU-003 USB-C Hub 100, SKU-004 27-inch Monitor 5, SKU-005 Webcam HD 0); `inventoryHandlers` (list at `*/api/inventory/products` honouring `limit`/`offset`, returning `{ items, total, limit, offset }`; product by exact id at `*/api/inventory/products/:id`, else a `404` problem detail); `catalogFixture(items, total?)`; `inventoryError(endpoint: 'list' | 'product', status, headers?)` (e.g. `500` with `X-Request-Id: req-fake-1`); `inventoryInvalid(endpoint)` (an item missing `availableQuantity`); `inventoryPending(endpoint)` (`delay('infinite')`). Follow the style of `src/shared/test/handlers/identity.ts` and list the file in `src/shared/test/README.md`.
- [x] T002 [P] Add `ArrowLeftIcon`, `ChevronLeftIcon` and `ChevronRightIcon` to `src/shared/ui/icons.tsx`, matching the existing `IconProps` pattern (decorative, `aria-hidden`).
- [x] T003 [P] Add `@utility grid-products { grid-template-columns: repeat(auto-fill, minmax(min(100%, 13.125rem), 1fr)); }` to `src/app/styles.css` with a comment (13.125 rem = 210 px; one column at 360 px) per research R16.

---

## Phase 2: Foundational (Blocking Prerequisites)

**Purpose**: The Inventory client, stock derivation, `StockBadge`, the catalog query and the
routing focus fix. Every story depends on these.

**⚠️ CRITICAL**: No user story work can begin until this phase is complete.

### Tests for the foundation (write first, see them fail)

- [x] T004 [P] Write the contract test `src/shared/api/services/inventory.contract.test.ts` (pattern: `identity.contract.test.ts`): `productPageSchema` and `productSchema` accept the README/contract examples; extra fields are stripped; a missing/empty `id` or `name`, a missing, `null` or string `availableQuantity`, or a malformed envelope (`total` negative or fractional) is rejected; `-1` and `2.5` quantities are accepted. With MSW: `listProducts` sends `GET /api/inventory/products?limit=200&offset=0` with no `Authorization` header even when a session exists; `getProduct('a/b')` requests `/api/inventory/products/a%2Fb`; an invalid body rejects with `ApiError` code `INVALID_RESPONSE`; a `404` rejects with status 404 and is not retried (one request seen); a `401` does not end the session.
- [x] T005 [P] Write unit tests `src/shared/lib/stock.test.ts`: `stockStateOf` for 100, 6 → `inStock`; 5, 1 → `low` with `count`; 0 → `soldOut`; -1, 2.5, `NaN` → `unknown`; `canAdd` true only for `inStock` and `low`.
- [x] T006 [P] Write `src/shared/ui/StockBadge.test.tsx`: each of the four states renders its word ("In stock", "Only 3 left", "Sold out", "Availability unknown") plus an icon hidden from assistive tech; `className` is merged; axe passes for every state.
- [x] T007 [P] Update `src/app/useRouteFocus.test.tsx`: add `should_not_move_focus_when_only_the_search_params_change` (navigate `/` → `/?q=x`, focus stays on the focused input) and keep the pathname-change cases passing.

### Implementation for the foundation

- [x] T008 [P] Implement in `src/shared/api/services/inventory.ts`: `productSchema`, `productPageSchema`, `Product`, `ProductPage`, `CATALOG_LOAD_LIMIT = 200`, `listProducts({ signal })` (path `inventoryPaths.products()` + `?limit=200&offset=0`) and `getProduct(id, { signal })` (path `inventoryPaths.product(id)`), both through `apiRequest` with `auth: 'none'` and the caller's signal, validated with zod via the client's response parsing. Doc comments name the endpoint and say the API is public. Makes T004 pass.
- [x] T009 [P] Implement `src/shared/lib/stock.ts`: `LOW_STOCK_THRESHOLD = 5`, the `StockState` union (data-model), `stockStateOf(availableQuantity)` and `canAdd(state)`, with doc comments. Makes T005 pass.
- [x] T010 Implement the `StockBadge` primitive in `src/shared/ui/StockBadge.tsx` (`{ state: StockState; className? }`): in stock = spruce tint + `CheckIcon`; low = amber tint/amber text + `AlertIcon` + "Only N left"; sold out = bone + line border + `CrossIcon`; unknown = bone + `InfoIcon` + "Availability unknown"; same height as `StatusBadge`; tokens only. Depends on T002, T009. Makes T006 pass.
- [x] T011 [P] Create `src/features/catalog/catalogKeys.ts` (`all: ['catalog']`, `list()` → `['catalog', 'list', { limit: CATALOG_LOAD_LIMIT }]`, `product(id)` → `['catalog', 'product', id]`) and `src/features/catalog/index.ts` exporting `catalogKeys`; add `catalog` to `src/features/README.md`.
- [x] T012 Implement `src/features/catalog/hooks/useCatalog.ts`: `useQuery({ queryKey: catalogKeys.list(), queryFn: ({ signal }) => listProducts({ signal }), staleTime: 60_000 })`. Add `src/features/catalog/hooks/useCatalog.test.tsx` (`should_load_the_first_200_products`, `should_reuse_the_list_within_a_minute_without_a_second_request`, `should_expose_the_api_error_on_failure`). Depends on T001, T008, T011.
- [x] T013 Change `src/app/useRouteFocus.ts` to move focus only when `location.pathname` changes (not `key`), and `src/app/AppLayout.tsx` to show `PageSkeleton` only while `navigation.location.pathname !== location.pathname` (research R14). Update `src/app/AppLayout.test.tsx` with a case proving a search-param navigation keeps the page mounted. Makes T007 pass.

**Checkpoint**: Inventory reads are validated and public; stock states and the badge exist; the
catalog query and the focus rule are ready. `npm run check` passes.

---

## Phase 3: User Story 1 - Browse the shop and see what is in stock (Priority: P1) 🎯 MVP

**Goal**: The Shop is the home page for everyone: heading, product grid with plate, SKU, name link,
stock badge and Add to cart, the product count, and all four states (loading after 300 ms, empty
catalog, error with Retry, success).

**Independent Test**: With the five seeded products mocked, open `/`: five cards in id order, "5
products", SKU-004 "Only 5 left", SKU-005 "Sold out", dimmed, with a disabled Add to cart button.
Empty catalog, `500` (with request reference) and slow responses each show their state.

### Tests for User Story 1 (write first, see them fail)

- [x] T014 [P] [US1] Extend `src/shared/ui/feedback.test.tsx` `ProductPlate` block: `should_dim_the_plate_when_dimmed` (opacity token class present) and axe still passes.
- [x] T015 [P] [US1] Write `src/features/catalog/components/ProductCard.test.tsx`: renders `article` with `h2` name linking to `/products/SKU-001` (and `/products/a%2Fb` for id `a/b`) carrying `state.shopSearch`; "SKU SKU-001"; stock badge; button named "Add Wireless Mouse to cart"; sold out and unknown → button disabled and (sold out) plate dimmed; no price text; axe passes.
- [x] T016 [P] [US1] Write `src/features/catalog/ShopPage.test.tsx` (US1 cases, MSW + `src/shared/test/render.tsx`): `should_show_the_five_seeded_products_in_catalog_order`; `should_show_5_products_as_the_count`; `should_show_sold_out_with_a_disabled_add_to_cart_button`; `should_show_nothing_before_300_ms_then_the_grid_skeleton` (fake timers, `inventoryPending`); `should_show_the_empty_catalog_state_without_search_controls`; `should_show_the_error_state_with_retry_and_the_request_reference` (`500` + `X-Request-Id`); `should_show_the_error_state_for_an_unreadable_answer` (`inventoryInvalid`, nothing partially shown); `should_reload_products_when_retry_is_pressed`; one `h1` "Shop", document title "Shop"; axe passes in every state.

### Implementation for User Story 1

- [x] T017 [P] [US1] Add an optional `dimmed` prop to `src/shared/ui/ProductPlate.tsx` (opacity token utility, no inline style). Makes T014 pass.
- [x] T018 [US1] Create `src/features/catalog/components/ProductCard.tsx` (render only): `li` > `article` with `ProductPlate` (decorative, `dimmed` when sold out), "SKU {id}" (`text-sm text-ink-soft`), `h2` with a `Link` to `/products/${encodeURIComponent(id)}` and `state={linkState}`, `StockBadge`, full-width `Button` "Add to cart" with `aria-label="Add {name} to cart"` and `min-h-11`. Props: `product`, `linkState`, optional `onAdd`; the button is disabled when `!canAdd(stockStateOf(product.availableQuantity))` or `onAdd` is absent (US4 makes `onAdd` required). Depends on T010, T017. Makes T015 pass.
- [x] T019 [US1] Create `src/features/catalog/components/ProductGrid.tsx`: `ProductGrid` (`ul.grid-products` of `ProductCard`s, list semantics, gap tokens) and `ProductGridSkeleton` (`LoadingRegion` labelled "Loading products" with 8 card-shaped skeletons, aspect-square plate, same structure as the card so nothing shifts). Depends on T018.
- [x] T020 [US1] Create `src/features/catalog/components/ResultCount.tsx`: a visible `role="status"` line with `tabIndex={-1}` and a forwarded ref, rendering "{n} products" / "1 product" / "0 products".
- [x] T021 [US1] Create `src/features/catalog/ShopPage.tsx` (initial version on `useCatalog`): `PageShell`, `<title>` "Shop", `h1` "Shop" with route-focus support, `ResultCount`, and the states from `contracts/ui.md`: loading after 300 ms (`ProductGridSkeleton`, reuse the existing delayed-loading helper used by US-01 screens), empty catalog `EmptyState` "No products yet" / "Products will appear here as soon as the shop adds them." (no action), error `ErrorState` "Products couldn't be loaded" / "Check your connection and try again." with "Try again" → `refetch` and `requestId` when present, success `ProductGrid`. The results region keeps a minimum height of one card row in every state (R17). Depends on T012, T019, T020. Makes T016 pass.
- [x] T022 [US1] Create `src/features/catalog/pages.ts` exporting `ShopPage` (and later `ProductPage`); in `src/app/routes.tsx` point the index route to `ShopPage` lazily from `@/features/catalog/pages`; delete `src/app/pages/HomePage.tsx`. Depends on T021.
- [x] T023 [US1] Rename the nav item "Home" to "Shop" (`/`, `end`) in `src/app/AppLayout.tsx`, and update the "Home" expectations in `src/app/AppLayout.test.tsx`, `src/app/routes.test.tsx` (index renders the Shop with MSW `inventoryHandlers`), `src/shared/ui/layout.test.tsx`, `e2e/smoke.spec.ts` and `e2e/auth.spec.ts`. Depends on T022.

**Checkpoint**: The Shop is browsable without signing in, with all four states. Add to cart is
visible but not wired yet (disabled). `npm run check` passes.

---

## Phase 4: User Story 4 - Add to the cart and see the header count (Priority: P1)

**Goal**: An in-memory cart in `shared` capped by last known stock; Add to cart on the Shop shows
an "Added to cart" toast with Undo (or "all available units" when full); the header shows and
politely announces the unit count for everyone; the cart empties on reload and session end.

**Independent Test**: Add SKU-001 from the Shop → toast "Added to cart" with Undo and header "Cart,
1 item"; Undo → count back to empty; add SKU-004 six times → count stops at 5 and the sixth press
shows "All available units of 27-inch Monitor are in your cart"; sign out → cart empty; signed out,
follow the cart link → sign in → `/cart` with the count kept.

### Tests for User Story 4 (write first, see them fail)

- [x] T024 [P] [US4] Write `src/shared/lib/cart.test.ts`: `addToLines` adds a new line, increments an existing one, caps at `available`, refreshes `name` and `available`, returns `full` (unchanged lines) at the cap and `unavailable` for `available` 0, -1 or 2.5; `setLineQuantity` caps, rounds, and removes at ≤ 0; `removeLine`; `countOf`; `quantityOf`; a property-style loop over random add/set/undo sequences keeps `1 ≤ quantity ≤ available` for every line (SC-004).
- [x] T025 [P] [US4] Write `src/shared/store/cart.test.ts`: `add` returns `added` with a token and records `lastAdd`; `undo(token)` restores the exact previous lines; a stale token is a no-op; `setQuantity`, `remove` and `clear` clear `lastAdd`; `useCartCount` and `useCartQuantity` selectors; `clearCart()` empties the store; nothing is written to `localStorage` or `sessionStorage`.
- [x] T026 [P] [US4] Extend `src/shared/store/ui.test.ts`: a toast keeps its `action`; pushing a toast with a `group` removes queued toasts of the same group and keeps others.
- [x] T027 [P] [US4] Extend the `Toast` block of `src/shared/ui/feedback.test.tsx`: an action renders a button named "Undo: Added to cart"; pressing it runs `onAction` and dismisses; with an action the toast lasts 8 s (fake timers) and the timer pauses on hover and while focus is inside; without an action the existing duration is unchanged; axe passes.
- [x] T028 [P] [US4] Extend the `AppHeader` block of `src/shared/ui/layout.test.tsx`: the cart link renders signed out and signed in, named "Cart", "Cart, 1 item", "Cart, 3 items"; the hidden `role="status"` is silent on first render and announces "Cart, 3 items" / "Cart is empty" when the count changes; axe passes.
- [x] T029 [P] [US4] Write `src/features/catalog/hooks/useAddToCart.test.tsx`: `added` pushes a success toast in group `cart-add` titled "Added to cart" with description "1 × Wireless Mouse" and action "Undo" that restores the cart; `full` pushes the neutral "All available units of 27-inch Monitor are in your cart" with no action; rapid adds leave only the latest toast and its Undo undoes only the latest add.

### Implementation for User Story 4

- [x] T030 [P] [US4] Implement pure transitions in `src/shared/lib/cart.ts` (`CartLine`, `addToLines`, `setLineQuantity`, `removeLine`, `countOf`, `quantityOf`) per `data-model.md`, with doc comments. Makes T024 pass.
- [x] T031 [US4] Implement `src/shared/store/cart.ts`: Zustand store without `persist` (`lines`, `lastAdd`, `add` → `AddResult`, `undo`, `setQuantity`, `remove`, `clear`), `useCartCount`, `useCartQuantity`, `clearCart()`; doc comment says memory only and who uses it. List it in `src/shared/store/README.md`. Depends on T030. Makes T025 pass.
- [x] T032 [P] [US4] Extend `ToastMessage` in `src/shared/store/ui.ts` with optional `action` and `group`; `pushToast` with a group removes queued toasts of that group first. Makes T026 pass.
- [x] T033 [US4] Change `src/shared/ui/Toast.tsx` (`Toast`/`ToastRegion`): optional `action` rendered as a text button before dismiss with accessible name "{label}: {title}"; pressing runs it and dismisses; 8 s default when an action is present; timer pauses on pointer hover and focus-within. Depends on T032. Makes T027 pass.
- [x] T034 [US4] Change `src/shared/ui/AppHeader.tsx`: new `cart: { href; count }` prop rendered for everyone (icon link + decorative `CountBadge`, named "Cart" / "Cart, 1 item" / "Cart, {n} items"), placed next to "Sign in" when signed out and before the avatar menu when signed in; remove `cartHref`/`cartCount` from `HeaderAccount`; add a visually hidden `role="status"` that announces after the first render only when the count changes. Makes T028 pass.
- [x] T035 [US4] Wire the app: in `src/app/AppLayout.tsx` pass `cart={{ href: '/cart', count: useCartCount() }}` to `AppHeader`; in `src/app/App.tsx` call `clearCart()` in the existing `onSessionEnd` listener. In `src/app/AppLayout.test.tsx` mirror the listener and add `should_empty_the_cart_when_the_session_ends`, `should_keep_the_cart_when_signing_in`, and `should_send_a_signed_out_visitor_from_the_cart_link_to_sign_in_and_back_to_the_cart` (count kept). Depends on T031, T034.
- [x] T036 [US4] Implement `src/features/catalog/hooks/useAddToCart.ts`: `addToCart(product, quantity = 1)` calls `useCartStore.add({ productId, name, available: availableQuantity }, quantity)` and pushes the toasts from `contracts/ui.md` (Undo → `undo(token)` then dismiss). It is the feature's only caller of `add`. Depends on T031, T033. Makes T029 pass.
- [x] T037 [US4] Make `onAdd` required in `src/features/catalog/components/ProductCard.tsx` (drop the "no handler" disabled branch and its test case), pass `onAdd={() => addToCart(product)}` from `src/features/catalog/ShopPage.tsx`, and add to `src/features/catalog/ShopPage.test.tsx`: `should_add_a_product_and_update_the_header_count` (render with the layout), `should_restore_the_count_when_undo_is_pressed`, `should_stop_at_the_known_stock_and_say_all_units_are_in_the_cart`. Depends on T036.

**Checkpoint**: Browse + add to cart works end to end with Undo and the announced header count.
`npm run check` passes.

---

## Phase 5: User Story 2 - Find a product with search, filter and sort, and share the view (Priority: P1)

**Goal**: Search (name or SKU), "In stock only", sort (Featured, Name A–Z, Name Z–A) and pages of
24, applied in the browser and held in a canonical URL; no-matches state with Clear filters; the
truncation note when the catalog has more than 200 products.

**Independent Test**: Type "key", tick "In stock only", choose "Name Z–A", reload → same controls
and results; open the same address in a new tab → same view; `/?sort=price&page=abc&stock=yes` →
default Shop at `/`; a 30-product catalog shows page controls and `?page=2`.

### Tests for User Story 2 (write first, see them fail)

- [x] T038 [P] [US2] Write `src/features/catalog/lib/shopView.test.ts`: every row of the parsing table in `data-model.md` (absent/whitespace `q`, `q` > 100 chars trimmed then capped, `stock` ≠ `in`, unknown `sort`, `page` not `^[1-9]\d{0,3}$`, repeated params use the first, unknown params dropped); `toSearchParams` omits defaults and round-trips (`parse(toSearchParams(v))` equals `v` for a set of combinations, SC-002); `withChange` resets `page` when `q`, `inStockOnly` or `sort` change.
- [x] T039 [P] [US2] Write `src/features/catalog/lib/shopResults.test.ts`: search matches name or id case-insensitively with surrounding spaces ignored ("mouse" → SKU-001, " sku-004 " → SKU-004); in-stock filter hides sold-out and unknown; `name-asc`/`name-desc` use natural order ("Item 2" before "Item 10") and keep catalog order for ties; `featured` keeps catalog order; paging slices 24 per page, page beyond range → 1, `pageCount ≥ 1`; `catalogEmpty`; `truncated` set only when `total > items.length`; order of application search → filter → sort → slice.
- [x] T040 [P] [US2] Write `src/shared/lib/useDebouncedValue.test.ts` (fake timers): returns the initial value immediately, the new value only after 250 ms without change, and honours a custom delay.
- [x] T041 [P] [US2] Write `src/shared/ui/Pagination.test.tsx`: renders nothing for `pageCount ≤ 1`; `nav` named "Pages"; links built with `hrefFor`; current page has `aria-current="page"`; Previous omitted on page 1, Next omitted on the last page; long ranges collapse to first, last, two neighbours and an ellipsis; axe passes.
- [x] T042 [P] [US2] Write `src/features/catalog/hooks/useShop.test.tsx` (MemoryRouter + MSW, fake timers): seeds the search text from `q`; typing settles after 250 ms into `?q=…` with `replace` (history length unchanged); `setInStockOnly`/`setSort` push and drop `page`; a non-canonical address (`/?sort=price&page=abc&stock=yes&x=1`) is rewritten once to `/` with `replace`; back/forward to a different `q` re-seeds the text; `clearFilters` pushes `/`, empties the text and focuses the search ref; states map to `loading`/`error`/`emptyCatalog`/`noMatches`/`success`; `pageHref(2)` keeps the other params; `linkState.shopSearch` is the canonical query string.
- [x] T043 [P] [US2] Extend `src/features/catalog/ShopPage.test.tsx` with US2 cases: `should_filter_by_search_after_the_input_settles_and_announce_the_count`; `should_hide_sold_out_products_when_in_stock_only_is_ticked`; `should_order_by_name_z_to_a_and_restore_catalog_order_with_featured`; `should_show_no_matches_with_clear_filters_that_resets_the_view_and_focuses_search`; `should_restore_the_view_from_the_address`; `should_fall_back_to_defaults_for_malformed_params`; `should_paginate_30_products_and_return_to_page_1_when_sorting` (`catalogFixture`); `should_move_focus_to_the_result_count_after_a_page_change`; `should_show_the_truncation_note_for_250_products`; `should_keep_focus_in_search_while_typing`; the toolbar is disabled while loading and hidden for an empty catalog; axe passes.

### Implementation for User Story 2

- [x] T044 [P] [US2] Implement `src/features/catalog/lib/shopView.ts`: `ShopSort`, `ShopView`, `DEFAULT_SHOP_VIEW`, `SHOP_PAGE_SIZE = 24`, `SEARCH_MAX_LENGTH = 100`, `parseShopView(params)`, `toSearchParams(view)` (`q`, `stock=in`, `sort=name-asc|name-desc`, `page` ≥ 2; defaults omitted), `withChange(view, patch)`. Makes T038 pass.
- [x] T045 [P] [US2] Implement `src/features/catalog/lib/shopResults.ts`: module-level `Intl.Collator('en', { numeric: true, sensitivity: 'base' })`, `matchesSearch`, `sortProducts` (stable), `shopResults(page, view)` → `ShopResults` per `data-model.md`. Depends on T009. Makes T039 pass.
- [x] T046 [P] [US2] Implement `src/shared/lib/useDebouncedValue.ts` (default 250 ms, clears its timer on change and unmount), listed in `src/shared/lib/README.md`. Makes T040 pass.
- [x] T047 [P] [US2] Implement the `Pagination` primitive in `src/shared/ui/Pagination.tsx` (`{ page; pageCount; hrefFor; label = 'Pages' }`): `nav` + list of router `Link`s, Previous/Next with `ChevronLeftIcon`/`ChevronRightIcon` and visible words, `aria-current="page"`, ellipsis collapse, every target `size-11` minimum; `null` when `pageCount ≤ 1`. Depends on T002. Makes T041 pass.
- [x] T048 [US2] Implement `src/features/catalog/hooks/useShop.ts` returning `ShopModel` (`contracts/catalog-module.md`): reads `useSearchParams` → `parseShopView`; canonicalises the address once with `replace`; owns the search text (seeded from `q`, re-seeded on external `q` change), debounced with `useDebouncedValue` and written with `replace`; `setInStockOnly`/`setSort` push via `withChange`; `pageHref`; `clearFilters`; `searchRef`, `resultsRef` (focused and scrolled into view after a page change); maps `useCatalog` + `shopResults` to `state`; `linkState`. Depends on T012, T044, T045, T046. Makes T042 pass.
- [x] T049 [US2] Create `src/features/catalog/components/ShopToolbar.tsx` (render only): `SearchField` labelled "Search products", placeholder "Name or SKU", `maxLength={100}`, `autoComplete="off"`, forwarded `searchRef`; `Checkbox` "In stock only"; `Select` "Sort by" (Featured · Name A–Z · Name Z–A); stacked at 360 px, one row from `sm` with search growing; a `disabled` prop for loading.
- [x] T050 [US2] Move `src/features/catalog/ShopPage.tsx` onto `useShop`: toolbar (disabled while loading, hidden for empty catalog) → `ResultCount` (ref `resultsRef`) → truncation note "Showing the first {loaded} of {total} products. Search and filters apply to these." → results → `Pagination` (`hrefFor = pageHref`); add the no-matches `EmptyState` "No products match your search" / "Try a different name or SKU, or show products that are sold out." with outline `Button` "Clear filters"; pass `linkState` to cards. Depends on T047, T048, T049. Makes T043 pass.

**Checkpoint**: Search, filter, sort and paging work and survive reload and shared links; US1 and
US4 behaviour is unchanged. `npm run check` passes.

---

## Phase 6: User Story 3 - See one product and choose a quantity (Priority: P2)

**Goal**: `/products/:productId` (public, deep-linkable) with name, SKU, stock badge, quantity
stepper capped by what is still addable, Add to cart with a visible reason when blocked, a back link
restoring the previous Shop view, and loading, not-found and error states.

**Independent Test**: Open `/products/SKU-004`: "27-inch Monitor", "Only 5 left", stepper bounded
1–5; add 3 → "3 already in your cart" and the stepper max becomes 2; `/products/SKU-999` → "Product
not found" with no id on screen; "Back to shop" from a filtered Shop restores the filters.

### Tests for User Story 3 (write first, see them fail)

- [x] T051 [P] [US3] Write `src/features/catalog/lib/backToShop.test.ts`: `shopLinkState('?q=key&stock=in')` → `{ shopSearch }`; `backToShopHref` re-parses and re-serialises (`{ shopSearch: '?q=key&sort=price' }` → `/?q=key`); missing, non-object, non-string state or an absolute URL / `//evil.example` → `/` (no open redirect).
- [x] T052 [P] [US3] Write `src/features/catalog/hooks/useProduct.test.tsx`: renders instantly from the cached list (`initialData`, no request when the list is under a minute old); deep link fetches by id; `404` and `400` → `notFound` with no retry; `500` → `error` with `requestId` and `retry`; `success` exposes `stock`, `inCart`, `addable` and `blockedReason` (`soldOut`, `unknown`, `allInCart`, `null`).
- [x] T053 [P] [US3] Write `src/features/catalog/ProductPage.test.tsx`: `should_show_the_product_name_sku_and_stock`; `should_bound_the_stepper_between_1_and_the_available_units`; `should_add_the_chosen_quantity_and_reset_the_stepper_to_1`; `should_lower_the_stepper_max_by_the_units_already_in_the_cart` and show "{n} already in your cart."; `should_disable_the_stepper_and_button_with_a_reason_when_sold_out` / `…_when_availability_is_unknown` / `…_when_all_units_are_in_the_cart` (reason linked by `aria-describedby`); `should_show_product_not_found_without_the_id_for_an_unknown_id`; `should_show_product_not_found_for_a_refused_id` (`400`); `should_show_the_error_state_with_retry_for_a_server_error`; `should_show_the_skeleton_after_300_ms`; `should_link_back_to_the_previous_shop_view`; titles (`{name}`, "Product not found", "Product") and one `h1` per state; axe passes in every state.

### Implementation for User Story 3

- [x] T054 [P] [US3] Implement `src/features/catalog/lib/backToShop.ts` (`shopLinkState(search)`, `backToShopHref(state: unknown)` via `parseShopView`/`toSearchParams`) and use `shopLinkState` for `linkState` in `src/features/catalog/hooks/useShop.ts`. Depends on T044. Makes T051 pass.
- [x] T055 [US3] Implement `src/features/catalog/hooks/useProduct.ts`: `useQuery({ queryKey: catalogKeys.product(id), queryFn: ({ signal }) => getProduct(id, { signal }), staleTime: 60_000, initialData` from the cached list item with that exact id, `initialDataUpdatedAt` = the list's `dataUpdatedAt` `})`; combine with `useCartQuantity(id)` into `ProductView` (`addable = max(0, available − inCart)` only when `canAdd`). Depends on T012, T031. Makes T052 pass.
- [x] T056 [US3] Create `src/features/catalog/ProductPage.tsx`: back link "Back to shop" with decorative `ArrowLeftIcon` (href from `backToShopHref(location.state)`); `h1` name; "SKU {id}"; `StockBadge`; large decorative `ProductPlate` beside the details from `sm`, above on narrow screens; `QuantityStepper` "Quantity" (`min=1`, `max=max(1, addable)`, local value clamped when `addable` changes, reset to 1 after a successful add); primary `Button` "Add to cart" (`aria-label="Add {name} to cart"`, `aria-describedby` the reason) calling `useAddToCart`; reason and in-cart lines from `contracts/ui.md`; loading (300 ms, `LoadingRegion` "Loading the product" in the final layout), not found (`h1` "Product not found", text + link to `/`, no id) and error (`h1` "Product", `ErrorState` "This product couldn't be loaded" with Retry and reference) states; titles per `contracts/ui.md`. Depends on T036, T054, T055. Makes T053 pass.
- [x] T057 [US3] Export `ProductPage` from `src/features/catalog/pages.ts` and add the public lazy route `products/:productId` in `src/app/routes.tsx` (outside `RequireSession`, with the existing route error boundary); add a `src/app/routes.test.tsx` case `should_open_a_product_deep_link_without_signing_in`. Depends on T056.

**Checkpoint**: All four stories work independently and together. `npm run check` passes.

---

## Phase 7: Polish & Cross-Cutting Concerns

**Purpose**: End-to-end coverage of the critical flow, styleguide and documentation, performance
checks and final validation.

- [x] T058 Write `e2e/catalog.spec.ts` with `page.route` mocks of `/api/inventory/products*` (the five seeded products): search "mouse" → "1 product"; tick "In stock only" → SKU-005 hidden; add SKU-001 → toast "Added to cart" and header link "Cart, 1 item"; Undo → count gone; reload keeps `?q=…&stock=in`; open SKU-004 from a filtered Shop and back restores filters; `/products/SKU-999` → "Product not found"; keyboard-only path from search to the cart link (SC-008); `@axe-core/playwright` no serious/critical issues on Shop, detail and not found; at 360 px `scrollWidth ≤ clientWidth`; no `Authorization` header on catalog requests.
- [x] T059 Run `e2e/auth.spec.ts` and `e2e/smoke.spec.ts` against the new header (cart link visible signed out, "Shop" nav, index route needs an inventory `page.route` mock) and fix them; run `npm run e2e`.
- [x] T060 [P] Update `src/app/styleguide/StyleguidePage.tsx`: `StockBadge` (four states), `Pagination` (1, 3 and 12 pages, first/middle/last current), `Toast` with an Undo action, `ProductPlate` dimmed, `AppHeader` with the cart signed out and signed in with counts 0/1/3, and the `grid-products` layout; keep the styleguide route test in `src/app/routes.test.tsx` passing.
- [x] T061 [P] Update `docs/design-system.md`: new `StockBadge` and `Pagination`, changed `Toast` (action, 8 s, pause on hover/focus), `AppHeader` (cart prop, live announcement, `HeaderAccount` without cart), `ProductPlate` (`dimmed`), and the `grid-products` layout utility (13.125 rem minimum, why no arbitrary px).
- [x] T062 [P] Update `docs/api-assumptions.md`: Inventory catalog facts (public, three fields, id = SKU, `limit` ≤ 200 in id order, no search/filter/sort, `404` and `400` for unknown/refused ids); A-04 updated (no price or currency; the Shop shows no price and no price sort until a source documents one; US-03 depends on it); new A-12 (one request of 200, client-side search/filter/sort, truncation note); A-02 noted for Inventory; sources dated 2026-12-01.
- [x] T063 [P] Update `README.md` (feature list: catalog with search/filter/sort and product detail, in-memory cart foundation) and confirm `src/features/README.md`, `src/shared/store/README.md`, `src/shared/lib/README.md` and `src/shared/ui/README.md` list the new modules.
- [x] T064 [P] Add `/products/SKU-001` to the URLs in `lighthouserc.json` (keep `/`).
- [x] T065 Run `npm run build` and confirm the catalog pages chunk is ≤ 100 kB gzipped and the initial bundle ≤ 200 kB gzipped; check that logs contain no search text, cart contents or product names (grep the new code for `logger.` calls).
- [x] T066 Run the full gate `npm run check` and `npm run e2e`, then walk through the manual checks in `specs/002-catalog/quickstart.md` (sections 2–4) against the running stack, and capture PR screenshots of the Shop (success, no matches, empty, error), detail (success, sold out, not found) and the header cart.

---

## Dependencies & Execution Order

### Phase dependencies

- **Setup (Phase 1)**: none; T001–T003 run in parallel.
- **Foundational (Phase 2)**: depends on Setup; blocks every story.
- **US1 (Phase 3)**: depends on Foundational.
- **US4 (Phase 4)**: depends on Foundational; its pure lib, store, toast and header tasks
  (T024–T035) are independent of US1; T037 (wire the card) needs US1's `ProductCard`/`ShopPage`.
- **US2 (Phase 5)**: depends on Foundational; pure lib, debounce and `Pagination` (T038–T047) are
  independent; `ShopPage` changes (T050) need US1's page.
- **US3 (Phase 6)**: depends on Foundational and US4's cart store and `useAddToCart` (T031, T036);
  `backToShop` needs US2's `shopView` (T044).
- **Polish (Phase 7)**: depends on all stories.

### Story completion order

```text
Setup → Foundational → US1 (MVP) → US4 → US2 → US3 → Polish
                        ↘ US4 lib/store/toast/header can start right after Foundational
                        ↘ US2 lib/debounce/Pagination can start right after Foundational
```

### Within each story

- Tests first, failing; then pure lib → store/hooks → components → page → routing.
- Shared files touched by more than one story (`ShopPage.tsx`, `ShopPage.test.tsx`,
  `ProductCard.tsx`, `routes.tsx`, `AppLayout.tsx`) are edited sequentially in story order.

---

## Parallel Examples

### Foundational

```text
Task: "T004 contract test in src/shared/api/services/inventory.contract.test.ts"
Task: "T005 stock unit tests in src/shared/lib/stock.test.ts"
Task: "T006 StockBadge tests in src/shared/ui/StockBadge.test.tsx"
Task: "T007 route focus test in src/app/useRouteFocus.test.tsx"
# then
Task: "T008 inventory service in src/shared/api/services/inventory.ts"
Task: "T009 stock derivation in src/shared/lib/stock.ts"
Task: "T011 catalogKeys in src/features/catalog/catalogKeys.ts"
```

### User Story 1

```text
Task: "T014 ProductPlate dimmed test in src/shared/ui/feedback.test.tsx"
Task: "T015 ProductCard tests in src/features/catalog/components/ProductCard.test.tsx"
Task: "T016 ShopPage US1 tests in src/features/catalog/ShopPage.test.tsx"
```

### User Story 4

```text
Task: "T024 cart lib tests in src/shared/lib/cart.test.ts"
Task: "T025 cart store tests in src/shared/store/cart.test.ts"
Task: "T026 toast store tests in src/shared/store/ui.test.ts"
Task: "T028 AppHeader cart tests in src/shared/ui/layout.test.tsx"
Task: "T029 useAddToCart tests in src/features/catalog/hooks/useAddToCart.test.tsx"
# then
Task: "T030 cart lib in src/shared/lib/cart.ts"
Task: "T032 toast store in src/shared/store/ui.ts"
```

### User Story 2

```text
Task: "T044 shopView in src/features/catalog/lib/shopView.ts"
Task: "T045 shopResults in src/features/catalog/lib/shopResults.ts"
Task: "T046 useDebouncedValue in src/shared/lib/useDebouncedValue.ts"
Task: "T047 Pagination in src/shared/ui/Pagination.tsx"
```

### User Story 3

```text
Task: "T051 backToShop tests in src/features/catalog/lib/backToShop.test.ts"
Task: "T052 useProduct tests in src/features/catalog/hooks/useProduct.test.tsx"
Task: "T053 ProductPage tests in src/features/catalog/ProductPage.test.tsx"
```

### Polish

```text
Task: "T060 styleguide", "T061 design-system doc", "T062 api-assumptions", "T063 READMEs", "T064 LHCI URL"
```

---

## Implementation Strategy

### MVP first (User Story 1)

1. Phase 1 Setup and Phase 2 Foundational.
2. Phase 3 (US1): the Shop as the home page with the four states.
3. **Stop and validate**: the US1 independent test and `npm run check`.

### Incremental delivery

1. Setup + Foundational → foundation ready.
2. US1 → browse the catalog (MVP).
3. US4 → add to cart, Undo, header count (completes the "browse and add to cart" critical flow).
4. US2 → search, filter, sort, pages, shareable URL.
5. US3 → product detail with quantity.
6. Polish → e2e, styleguide, docs, budgets, quickstart walkthrough, PR with screenshots.

Each checkpoint is a green `npm run check`; the story is one squash-merged PR on
`feature/US-02-catalog`.

---

## Notes

- [P] = different files and no dependency on an unfinished task.
- Never invent an endpoint or field: price, image, category and description do not exist (A-04).
- No `console`, no inline styles, no hex colours, no arbitrary px; render all API text as text.
- Commit after each task or logical group with a green gate.
