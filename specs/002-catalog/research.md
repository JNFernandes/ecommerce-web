# Research: US-02 Catalog

Phase 0 of [plan.md](plan.md). Every open point of the Technical Context is resolved here. Sources:
`ecommerce-inventory/README.md`, `ecommerce-inventory/specs/004-products-api/contracts/products-api.md`,
`ecommerce-infra/gateway/dynamic/routes.yml`, the constitution (1.0.1) and the code merged with
US-01 (`src/shared/api/client.ts`, `src/shared/store/ui.ts`, `src/shared/ui/*`,
`src/app/useRouteFocus.ts`, `src/app/AppLayout.tsx`).

## R1. Loading the catalog: one request, public, client-side search

- **Decision**: The Shop sends one `GET /api/inventory/products?limit=200&offset=0` (the server's
  maximum page) with `auth: 'none'`. Search, "In stock only", sort and paging are applied in the
  browser to those items. When `total > items.length` the Shop says "Showing the first 200 of N
  products".
- **Rationale**: The contract offers only `limit`/`offset` in id order, no search, filter or sort
  (FR-007, FR-011). Five products exist; one request keeps the Shop to a single round trip and lets
  all filtering be synchronous (feedback within 100 ms). `auth: 'none'` satisfies FR-028: no token
  is sent, a `401` (never documented for Inventory) is returned to the caller instead of running
  `handleUnauthorized`, and a session ending does not abort the catalog.
- **Alternatives considered**: Fetch every page with `useInfiniteQuery` until `total` is reached
  (unbounded requests for a catalog that does not need it; deferred until the catalog grows, as the
  spec says). Server-side paging per Shop page (would make search look at one page only, which is
  wrong).

## R2. Response validation and the "unknown availability" edge case

- **Decision**: `productSchema = z.object({ id: z.string().min(1), name: z.string().min(1),
availableQuantity: z.number() })`; `productPageSchema = z.object({ items: z.array(productSchema),
total: z.number().int().nonnegative(), limit: z.number().int(), offset: z.number().int() })`.
  Unknown extra fields are stripped (zod default). A product whose `availableQuantity` is a number
  but not a whole number ≥ 0 (`-1`, `2.5`) is kept and labelled "Availability unknown"; a missing or
  non-number `availableQuantity` (including `null`), or a missing/empty `id` or `name`, fails the
  whole response (`INVALID_RESPONSE`, logged by `parseResponse` with only the path and issue count).
- **Rationale**: Matches the spec's edge case wording exactly: "not a whole number of zero or
  more" → neutral label; "missing its id, name or quantity" → unreadable answer, nothing partially
  shown (FR-015, principle V). Non-finite numbers cannot come from JSON.
- **Alternatives considered**: `z.number().int().nonnegative()` on the field (a single odd product
  would blank the whole Shop, contradicting the spec's neutral label). `z.unknown()` (would accept
  `"5"` or `null` silently, contradicting "missing quantity → unreadable").

## R3. Detail request, not found and malformed ids

- **Decision**: `getProduct(id)` sends `GET /api/inventory/products/{encodeURIComponent(id)}` with
  `auth: 'none'`. The detail hook maps `ApiError.status === 404` **and** `400` to a `notFound`
  view; every other failure is the error view with Retry. The not-found view never echoes the id or
  the problem detail (`detail` contains the id; the client never reads it anyway, `errorFromResponse`
  ignores bodies).
- **Rationale**: The contract documents `404` for unknown ids and `400` (server default body) for an
  encoded slash; the spec asks for the same generic state for both (FR-018). The client already
  retries only network errors, timeouts and 502/503/504, so `404`/`400` are never retried (FR-026).
- **Alternatives considered**: Treat `400` as an error with Retry (Retry can never succeed for a
  malformed id).

## R4. Reusing loaded data (staleTime, detail seeded from the list)

- **Decision**: One key factory `catalogKeys` (`['catalog']`, `list()` → `['catalog','list',
{ limit: 200 }]`, `product(id)` → `['catalog','product', id]`). Both queries use
  `staleTime: 60_000` and keep the app defaults (`retry: false` in TanStack because `shared/api`
  retries safe reads; `refetchOnWindowFocus: true`). The product query uses `initialData` taken from
  the cached list (the item with that exact id) with `initialDataUpdatedAt` set to the list's
  `dataUpdatedAt`, so opening a product from the Shop renders immediately and revalidates in the
  background only when the list is older than a minute.
- **Rationale**: FR-027 ("about a minute", no blocking, fresh data once it arrives). Copying the list
  item into the product key is still server state inside TanStack Query (principle I).
- **Alternatives considered**: `placeholderData` (would refetch on every open, and `isPlaceholderData`
  complicates the four states). Deriving the detail from the list only (breaks deep links and
  ids beyond the first 200).

## R5. Cancellation and timeouts

- **Decision**: Query functions pass TanStack's `signal` to `apiRequest`, which links it to the
  request's own timeout (`DEFAULT_TIMEOUT_MS` = 15 s). Leaving the page unmounts the observer, and
  TanStack aborts the request when no observer remains; changing product id supersedes the previous
  key. A timed-out read is retried twice by the client (300 ms, 600 ms backoff) and then shows the
  error state.
- **Rationale**: Existing client behaviour already satisfies FR-026 and principle IV; nothing new.
- **Alternatives considered**: A shorter catalog timeout (no evidence it is needed; the gateway waits
  up to 30 s).

## R6. Shop view in the URL

- **Decision**: Four search params, absent when default:
  | Param                                                                                             | Values                    | Default (omitted) |
  | ------------------------------------------------------------------------------------------------- | ------------------------- | ----------------- |
  | `q`                                                                                               | trimmed text, ≤ 100 chars | empty             |
  | `stock`                                                                                           | `in`                      | all products      |
  | `sort`                                                                                            | `name-asc`, `name-desc`   | `featured`        |
  | `page`                                                                                            | integer ≥ 2               | 1                 |
  | `parseShopView(URLSearchParams) → ShopView` and `toSearchParams(ShopView)` are pure functions.    |
  | Unknown or malformed values (and unknown params) fall back to defaults; a `page` beyond the last  |
  | page shows page 1. When the parsed view serialises differently from the address (for example      |
  | `?sort=price`), the hook rewrites the address once with `replace: true`, so the URL is canonical. |
  | Filter, sort and page changes push a history entry (back restores the previous view); search      |
  | writes with `replace: true` after the input settles (R7), so typing never adds entries per        |
  | keystroke. Changing `q`, `stock` or `sort` drops `page` (FR-010).                                 |
- **Rationale**: FR-009, FR-010, user story 2 scenarios 2, 6, 7. Short, readable params; defaults
  absent keep shared links clean.
- **Alternatives considered**: zod for parsing params (heavier, and fallback-per-field is simpler by
  hand). Replace for every change (back would skip filter changes, which users expect to undo).

## R7. Search input, debounce and the result-count announcement

- **Decision**: The search field holds its text in local component state (form state), seeded from
  `q`. A `useDebouncedValue` helper (`shared/lib`, 250 ms) settles it, and the hook writes the settled
  value to the URL. Filtering reads the URL view only, so results and the count change once per
  settled input. The count line ("5 products", "1 product", "0 products") is a visible
  `role="status"` element (polite) that changes only when the settled count changes. Back/forward
  to a different `q` re-seeds the input.
- **Rationale**: FR-008 (announce once the input settles, not per keystroke), principle VII
  (feedback within 100 ms is met by the input echo itself; results follow 250 ms later).
- **Alternatives considered**: Filtering on every keystroke while announcing debounced (results and
  announcement would disagree). `useDeferredValue` (no time bound for the announcement).

## R8. Sorting and matching rules

- **Decision**: One module-level `Intl.Collator('en', { numeric: true, sensitivity: 'base' })`.
  `name-asc` sorts by `collator.compare(a.name, b.name)`; `name-desc` by the reverse; `featured`
  keeps the server order (product id ascending). `Array.prototype.sort` is stable, so ties keep
  catalog order (FR-005). Search normalises both sides with `trim()` and `toLocaleLowerCase('en')`
  and matches `name.includes(q) || id.includes(q)`; the query is capped at 100 characters, and
  whitespace-only means no search.
- **Rationale**: "Case-insensitive, natural order for numbers in names" is exactly a numeric,
  base-sensitivity collator; no dependency needed.
- **Alternatives considered**: `localeCompare` per call (slower, same result), a fuzzy-search
  library (new dependency, not asked for).

## R9. Stock state and the stock badge

- **Decision**: `stockStateOf(availableQuantity: number): StockState` in `shared/lib/stock.ts`:
  integer > 5 → `{ kind: 'inStock' }`; integer 1–5 → `{ kind: 'low', count }`; `0` → `{ kind:
'soldOut' }`; anything else → `{ kind: 'unknown' }`. A new `StockBadge` primitive renders it as
  colour + icon + word: in stock (spruce tint, check, "In stock"); low (amber tint/amber text, alert
  icon, "Only N left"); sold out (bone + line border, cross, "Sold out"); unknown (bone, info icon,
  "Availability unknown"). `canAdd(state)` is true only for `inStock` and `low`.
- **Rationale**: Used on the card and the detail page (two places → primitive, principle VI), and
  the US-03 cart will need the same derivation, so it lives in `shared`. Sold out uses the neutral
  ink-soft palette rather than brick: it is not an error and brick is reserved for danger; the
  cross icon and the word carry the meaning, and the dimmed plate reinforces it. Contrast: amber
  text on amber tint and ink-soft on bone both exceed 4.5:1 (token values from the constitution).
- **Alternatives considered**: Extending `StatusBadge` (its contract is order status; mixing domains
  would make unknown-value fallback ambiguous). Brick for sold out (reads as an error).

## R10. Cart store: placement, shape, caps and undo

- **Decision**: A Zustand store `shared/store/cart.ts` with pure transition functions in
  `shared/lib/cart.ts` (unit-tested without React). State: `lines: CartLine[]` (insertion order) and
  `lastAdd: { token: number; before: CartLine[] } | null`. Actions:
  - `add({ productId, name, available }, quantity) → AddResult`: refreshes the line's `available`
    and `name`, caps the line at `available`, returns `{ status: 'added', added, token }`,
    `{ status: 'full' }` (already at the cap: cart unchanged) or `{ status: 'unavailable' }`
    (available not a whole number > 0). Only `added` records `lastAdd` (replacing the previous one).
  - `undo(token)`: restores `before` only when `token` matches `lastAdd`; otherwise no-op.
  - `setQuantity(productId, quantity)`: capped at the line's `available`, ≤ 0 removes the line.
  - `remove(productId)`, `clear()`. Every action other than `add` clears `lastAdd`.
  - Selectors: `useCartCount()` (sum of quantities), `useCartLineQuantity(productId)`.
- **Rationale**: The cart is used by the header (app), catalog and later cart/checkout features, so
  it must be in `shared` (principle I, no feature-to-feature imports). It is UI state chosen by the
  visitor, not server state; it holds only the name and last known stock needed to label and cap a
  line (spec "Cart ownership"). The token makes Undo exact (FR-024) and harmless when stale.
- **Alternatives considered**: `features/cart` owning the store (the catalog could not import it).
  An inverse operation for Undo (decrement by the added amount; not "exactly as it was" if the cap
  changed `available` meanwhile). A snapshot without a token (a stale toast could undo a later add).

## R11. Cart lifetime: memory only, cleared on session end

- **Decision**: The store has no `persist` middleware and is never written to storage, so a reload
  empties it. `App.tsx` adds `clearCart()` to its existing `onSessionEnd` listener (sign-out, `401`
  and expiry all end the session). Starting a session does not touch the cart, so a visitor who adds
  products, opens the cart, signs in and returns keeps them.
- **Rationale**: FR-022, user story 4 scenarios 5 and 6. Clearing on every session end (not only
  explicit sign-out) is the same privacy rule as the query cache: a shared device must not keep one
  person's choices for the next.
- **Alternatives considered**: Clearing only in `useSignOut` (an expired session would leave the
  cart, and the store would depend on a feature).

## R12. Toast with an action, the "Added to cart" flow and announcements

- **Decision**:
  - `Toast` primitive gains an optional `action: { label; onAction }` rendered as a text button
    before the dismiss button; pressing it runs `onAction` and dismisses the toast. A toast with an
    action lasts 8 s (still ≥ 5 s), and its timer pauses while the pointer is over it or focus is
    inside it (WCAG 2.2.1 Timing Adjustable). `ToastMessage` in `shared/store/ui.ts` gains the same
    optional `action` and an optional `group` key; `pushToast` with a group first removes queued
    toasts of that group.
  - `useAddToCart` (catalog) calls `cart.add`. On `added` it pushes a success toast in group
    `cart-add`, title "Added to cart", description "{quantity} × {name}", action "Undo" →
    `cart.undo(token)`. Because each add replaces the group's toast, the visible Undo always belongs
    to the most recent add (spec edge case "Rapid adds"). On `full` it pushes a neutral toast "All
    available units of {name} are in your cart" (no Undo).
  - The header announces the count through a visually hidden `role="status"` inside `AppHeader`
    ("Cart, 3 items"), updated only when the count changes after first render. The toast region is
    already polite, so the visitor hears "Added to cart" and then the count.
- **Rationale**: FR-023, FR-024, user story 4 scenarios 1–3; reuse of the existing toast region and
  store (principle VI: change a primitive, do not fork one).
- **Alternatives considered**: An inline "Added" message on the card (not reachable from the detail
  page's flow in the same way, and duplicates the toast pattern). Keeping every add's toast (several
  Undo buttons with unclear scope).

## R13. Header cart link for signed-out visitors

- **Decision**: `AppHeader` takes a separate `cart: { href; count }` prop rendered for everyone,
  next to "Sign in" when signed out and before the avatar menu when signed in; `HeaderAccount` loses
  `cartHref`/`cartCount`. `/cart` stays inside `RequireSession`, so a signed-out visitor is sent to
  sign-in with `/cart` as the return path and the in-memory cart survives the round trip.
- **Rationale**: FR-023 ("visible on every page"), FR-025, user story 4 scenario 6.
- **Alternatives considered**: Making `/cart` public now (US-03 decides the cart screen; the spec
  keeps it behind sign-in).

## R14. Route focus and the layout skeleton on search-param navigations

- **Decision**: `useRouteFocus` moves focus to the page `h1` only when the **pathname** changes (it
  currently reacts to every location `key`, so each search or filter change would pull focus out of
  the search field). `AppLayout` shows `PageSkeleton` only while navigating to a different pathname
  (`navigation.location.pathname !== location.pathname`), so the Shop is never unmounted by its own
  search-param updates.
- **Rationale**: FR-029 (focus order and keyboard use while filtering), SC-008. Query-string changes
  within a page are not route changes for focus purposes.
- **Alternatives considered**: Keeping search state outside the router (violates "routing state in
  the URL").

## R15. Pagination primitive

- **Decision**: New `Pagination` primitive in `shared/ui`: a `nav` labelled "Pages" with Previous,
  numbered page links (current marked `aria-current="page"`) and Next, each a real link (`href`
  built by a `hrefFor(page)` prop) at least 44×44 px; hidden when `pageCount ≤ 1`; long ranges
  collapse to first, last and two neighbours with an ellipsis. After a page change the hook moves
  focus to the result count line (`tabIndex={-1}`) and scrolls it into view, so keyboard users start
  at the new results.
- **Rationale**: FR-010, principle IX (lists beyond 100 paginated; 24 per page here), principle VI
  (orders and admin lists will reuse it). Links rather than buttons keep pages shareable and
  middle-clickable.
- **Alternatives considered**: "Load more" (breaks page-in-URL and back behaviour required by the
  spec).

## R16. Grid layout without arbitrary pixel values

- **Decision**: A named utility in `src/app/styles.css`: `@utility grid-products {
grid-template-columns: repeat(auto-fill, minmax(min(100%, 13.125rem), 1fr)); }` (13.125 rem =
  210 px), documented as a layout token in `docs/design-system.md`. Cards are `li` elements of a
  `ul` with this class.
- **Rationale**: FR-002 (minimum card width 210 px, one column at 360 px, no horizontal scroll via
  `min(100%, …)`) while the lint rule banning `[…px]` stays intact.
- **Alternatives considered**: An arbitrary value `grid-cols-[repeat(auto-fill,minmax(210px,1fr))]`
  (blocked by lint, rightly).

## R17. Layout stability (CLS ≤ 0.1)

- **Decision**: The Shop skeleton renders the toolbar (real controls, disabled until data) plus a
  grid of 8 card skeletons with the same card structure and aspect-square plate, so content replaces
  it in place. The results region has a minimum height of one card row in every state. The page
  heading and toolbar render immediately (not behind the 300 ms delay), only the grid area waits.
  Lighthouse CI keeps `/` (now the Shop) and adds `/products/SKU-001`; without a backend both reach
  their error state, which sits in the same region.
- **Rationale**: FR-012, SC-007, principle IX (CLS ≤ 0.1 is asserted by LHCI on `/`).
- **Alternatives considered**: Hiding the toolbar while loading (it would push the grid down when it
  appears).

## R18. Code splitting and bundle impact

- **Decision**: The Shop (index route) and the detail page (`/products/:productId`) are lazy routes
  importing from `@/features/catalog/pages`, mirroring `auth/pages`. The cart store, `StockBadge`,
  `Pagination` and the toast change are small and shared; the header pulls only the cart store
  (Zustand is already in the initial bundle). No new dependency.
- **Rationale**: FR-031, principle IX budgets.
- **Alternatives considered**: Prefetching the catalog in a route loader (would make the index route
  wait on data or need a non-blocking loader; not needed for five products, revisit if LHCI
  performance drops).

## R19. Testing approach

- **Decision**: MSW handlers `src/shared/test/handlers/inventory.ts` (the five seeded products as
  obviously sample data, plus `inventoryError(endpoint, status)`, an invalid-shape handler and a
  `delay('infinite')` handler for loading). Contract test `inventory.contract.test.ts` parses the
  README/contract examples. Unit tests: `shopView` parse/serialise, `filterProducts`/`sortProducts`,
  `stockStateOf`, cart transitions (caps, undo token, set ≤ 0). Hook tests: `useShop`, `useProduct`,
  `useAddToCart` with fake timers only where debounce matters (`vi.advanceTimersByTime`, never real
  sleeps). Component tests with axe: `ProductCard`, `ShopPage` (loading after 300 ms, two empties,
  error with Retry, success), `ProductPage` (loading, not found, error, success, stepper bounds),
  `StockBadge`, `Pagination`, `Toast` action, `AppHeader` cart for signed-out and announcement.
  E2E `e2e/catalog.spec.ts` with `page.route` mocks: search, filter, add to cart, header count,
  Undo, reload keeps the view, detail deep link, not found, axe on Shop and detail, 360 px no
  horizontal scroll.
- **Rationale**: Principles XI and XII, SC-001 to SC-009.
- **Alternatives considered**: Testing filters through the DOM only (slower and less precise for
  the many combinations of SC-002).
