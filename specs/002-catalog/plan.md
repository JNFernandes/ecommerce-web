# Implementation Plan: US-02 Catalog (product list and product detail)

**Branch**: `feature/US-02-catalog` | **Date**: 2026-12-01 | **Spec**: [spec.md](spec.md)

**Input**: Feature specification from `specs/002-catalog/spec.md`

## Summary

Visitors, signed in or not, browse the Inventory catalog on the Shop (the home page): a responsive
grid of products with SKU, name and a stock badge, a search field, an "In stock only" filter, a name
sort and pages of 24, all held in the URL. A product detail page offers a quantity stepper capped by
stock. Adding to the cart goes into a small in-memory cart store shared with the header, which shows
and announces the unit count; an "Added to cart" toast offers Undo. No price is shown (A-04).

Technical approach: two public Inventory reads (`auth: 'none'`) validated with zod in
`shared/api/services/inventory`. The Shop loads one page of 200 and applies search, filter, sort and
paging in the browser through pure functions in `features/catalog/lib`; `useShop` is the view model
that reads and writes the URL view (canonicalised, search debounced and replace-only). The detail
query is seeded from the cached list. The cart lives in `shared/store/cart` with pure transitions in
`shared/lib/cart` (caps, token-checked Undo) and is cleared on every session end. New primitives
`StockBadge` and `Pagination`; `Toast`, `AppHeader` and `ProductPlate` change. Route focus now
reacts to pathname changes only, so filtering never steals focus. No new dependencies.

Details: [research.md](research.md) · [data-model.md](data-model.md) ·
[contracts/](contracts/) · [quickstart.md](quickstart.md).

## Technical Context

**Language/Version**: TypeScript ~6.0 (strict, `noUncheckedIndexedAccess`), Node ≥ 24 (`.nvmrc`)

**Primary Dependencies**: React 19, React Router 8 (data router, lazy routes, `useSearchParams`),
TanStack Query 5, Zustand 5, zod 4, Tailwind CSS 4: all already installed; no new runtime
dependency. `Intl.Collator` for natural name sorting.

**Storage**: N/A. Server state in TanStack Query; cart and toasts in memory (Zustand); Shop view in
the URL. Nothing in browser storage.

**Testing**: Vitest + Testing Library + vitest-axe + MSW (unit, hook, component, contract);
Playwright + `@axe-core/playwright` with `page.route` mocks (`e2e/catalog.spec.ts`); Lighthouse CI
on `/` and `/products/SKU-001`.

**Target Platform**: Evergreen desktop and mobile browsers, same origin behind the gateway
(`/api/inventory/products` → Inventory `:8081/products`).

**Project Type**: Single-page web application (frontend only).

**Performance Goals**: Initial JS ≤ 200 kB gzipped, catalog chunk ≤ 100 kB; Lighthouse performance
≥ 90, accessibility ≥ 95, CLS ≤ 0.1; filtering and cart feedback ≤ 100 ms (search results settle
250 ms after typing stops).

**Constraints**: Public reads without a session (no `Authorization`, no `401` handling); timeout +
abort on every request, safe-read retries only, `404`/`400` never retried; whole-response zod
validation; no price, image or invented field; cart memory-only and capped by last known stock;
WCAG 2.2 AA, 44×44 px targets, no horizontal scroll from 360 px; no arbitrary px values.

**Scale/Scope**: 5 products today (≤ 200 loaded); 2 screens (Shop, detail) + header change;
2 endpoints; 1 new feature folder (`catalog`); 1 new store (`cart`); 2 new primitives, 3 changed;
~1 new e2e spec.

No NEEDS CLARIFICATION remain: the price question was settled in the spec's clarification session,
and every technical unknown is decided in [research.md](research.md) (R1–R19).

## Constitution Check

_GATE: Must pass before Phase 0 research. Re-checked after Phase 1 design (below)._

| #    | Principle               | How this plan complies                                                                                                                                                                                                                                                                                                                                                                                                               | Status                                      |
| ---- | ----------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------- |
| I    | Layered architecture    | Screens, components, hooks and pure Shop logic in `features/catalog`; Inventory calls in `shared/api`; the cart (used by app header, catalog and future cart/checkout) in `shared/store` + `shared/lib`; no feature-to-feature import. Components render only; `useShop`, `useProduct`, `useAddToCart` own logic. One key factory (`catalogKeys`). Products only in TanStack Query; Shop view in the URL; search text is form state. | ✅ (see Complexity Tracking for cart lines) |
| II   | Security first          | Catalog calls go through `shared/api` with `auth: 'none'` (public API, no token sent, no `401` handling). No token access from features. Ids encoded in paths; back-to-Shop state re-parsed and re-serialised (no open redirect). All text rendered as text. Cart and session never in browser storage; cart cleared on session end.                                                                                                 | ✅                                          |
| III  | Assistant               | Not touched.                                                                                                                                                                                                                                                                                                                                                                                                                         | ✅ N/A                                      |
| IV   | Reliability             | Timeout + abort via TanStack `signal`; GET retried only for network/timeout/502–504; `404`/`400` → not found, no retry; route error boundaries on the new route; no mutations or optimistic money/order updates (cart is local UI state, Undo restores it exactly).                                                                                                                                                                  | ✅                                          |
| V    | API contracts           | Two documented endpoints only ([contracts/inventory-api.md](contracts/inventory-api.md)); zod for every 2xx, invalid → error state, logged; errors via `ApiError`; unknown stock values → neutral "Availability unknown"; no price/currency shown (A-04); loading limit recorded as A-12.                                                                                                                                            | ✅                                          |
| VI   | Design system           | New `StockBadge`, `Pagination`, `grid-products` utility; changed `Toast` (action), `AppHeader` (cart for all, announcement), `ProductPlate` (dimmed); each with tests, styleguide entries and `docs/design-system.md` in the same PR. Tokens only; stock is colour + icon + word.                                                                                                                                                    | ✅                                          |
| VII  | UX quality              | Four states on Shop (two empties) and detail (+ not found) per [contracts/ui.md](contracts/ui.md); skeleton after 300 ms in final layout; toasts ≥ 5 s, dismissible, Undo; feedback ≤ 100 ms; no layout shift; 360 px; `aria-current` on Shop nav and current page; back works for filters.                                                                                                                                          | ✅                                          |
| VIII | Accessibility           | Labels on every control; list semantics; polite live regions for result count, toasts and cart count; focus stays in search while filtering (route focus on pathname only); Clear filters returns focus; axe in every component test and e2e; 44×44 px; plate decorative.                                                                                                                                                            | ✅                                          |
| IX   | Performance             | Catalog pages lazy (`features/catalog/pages`); results paginated at 24; `staleTime` 60 s, detail seeded from list; no images; no new dependency; LHCI adds `/products/SKU-001`.                                                                                                                                                                                                                                                      | ✅                                          |
| X    | Observability & privacy | Logger only; validation failures log path + issue count; no search text, cart contents or names in logs; request id shown when present (Inventory documents none, A-02); fixtures are the documented sample products.                                                                                                                                                                                                                | ✅                                          |
| XI   | Coverage                | Happy + error/edge tests for every new module (schemas, stock, cart, shopView, shopResults, hooks, components, primitives); 80% gate.                                                                                                                                                                                                                                                                                                | ✅                                          |
| XII  | Testing strategy        | Unit (pure lib), hook/component with axe (four states, keyboard), contract (inventory fixtures from README), e2e "browse and add to cart" (a constitution critical flow). Fake timers for debounce, no sleeps; role/name queries; `should_…` names.                                                                                                                                                                                  | ✅                                          |
| XIII | Branching               | On `feature/US-02-catalog`; `feat(US-02): …`, `test(US-02): …`, `docs(US-02): …`; PR with screenshots of Shop, detail, empty/error states and header.                                                                                                                                                                                                                                                                                | ✅                                          |
| XIV  | Build integrity         | `npm run check` after every task; `npm run e2e` before finishing (critical flow).                                                                                                                                                                                                                                                                                                                                                    | ✅                                          |
| Docs | Documentation standards | api-assumptions (A-04 updated, A-12 added, sources re-dated); design-system and styleguide; README feature list; `src/features/README.md` lists `catalog`; `src/shared/store/README.md` lists `cart`; doc comments on new shared modules. No ADR needed (no new dependency or architectural change).                                                                                                                                 | ✅                                          |

**Result**: PASS. One justified tension recorded under Complexity Tracking.

**Post-design re-check (after Phase 1)**: PASS. The contracts use only the two documented
endpoints and fields; the cart holds only what the visitor chose plus the name and last known stock
needed to label and cap lines; every screen in [contracts/ui.md](contracts/ui.md) lists its four
states; every new visual pattern used twice (stock badge on card and detail) is a primitive.

## Project Structure

### Documentation (this feature)

```text
specs/002-catalog/
├── spec.md
├── plan.md                    # this file
├── research.md                # Phase 0: R1–R19 decisions
├── data-model.md              # Phase 1: Product, StockState, ShopView, Cart, Toast, ProductView
├── quickstart.md              # Phase 1: automated and manual validation
├── contracts/
│   ├── inventory-api.md       # the two Inventory endpoints as consumed + fixtures
│   ├── catalog-module.md      # shared lib/store/api and feature hooks
│   └── ui.md                  # routes, copy, states, header and primitive props
├── checklists/requirements.md
└── tasks.md                   # Phase 2 (/speckit-tasks)
```

### Source code (repository root)

```text
src/
├── app/
│   ├── App.tsx                      # CHANGE: onSessionEnd also clears the cart
│   ├── AppLayout.tsx                # CHANGE: cart prop from useCartCount; "Home" → "Shop";
│   │                                #         skeleton only on pathname change (R14)
│   ├── useRouteFocus.ts             # CHANGE: react to pathname, not key (R14)
│   ├── routes.tsx                   # CHANGE: index → ShopPage; products/:productId (public)
│   ├── pages/HomePage.tsx           # REMOVE (replaced by the Shop)
│   ├── styles.css                   # CHANGE: @utility grid-products (R16)
│   └── styleguide/StyleguidePage.tsx  # CHANGE: StockBadge, Pagination, toast action, plate dimmed, header cart
├── features/
│   └── catalog/                     # NEW
│       ├── index.ts                 # catalogKeys
│       ├── pages.ts                 # ShopPage, ProductPage (lazy)
│       ├── catalogKeys.ts
│       ├── lib/shopView.ts, shopResults.ts, backToShop.ts   (+ tests)
│       ├── hooks/useCatalog.ts, useShop.ts, useProduct.ts, useAddToCart.ts   (+ tests)
│       ├── components/ShopToolbar.tsx, ProductCard.tsx, ProductGrid.tsx, ResultCount.tsx  (+ tests)
│       ├── ShopPage.tsx, ProductPage.tsx  (+ tests)
└── shared/
    ├── api/services/
    │   ├── inventory.ts             # CHANGE: schemas, listProducts, getProduct
    │   └── inventory.contract.test.ts  # NEW
    ├── lib/
    │   ├── stock.ts                 # NEW stockStateOf, canAdd
    │   ├── cart.ts                  # NEW pure cart transitions
    │   └── useDebouncedValue.ts     # NEW
    ├── store/
    │   ├── cart.ts                  # NEW in-memory cart store
    │   └── ui.ts                    # CHANGE: toast action + group
    ├── ui/
    │   ├── StockBadge.tsx           # NEW
    │   ├── Pagination.tsx           # NEW
    │   ├── Toast.tsx                # CHANGE: action, pause on hover/focus
    │   ├── AppHeader.tsx            # CHANGE: cart prop for everyone, live count
    │   ├── ProductPlate.tsx         # CHANGE: dimmed
    │   └── icons.tsx                # CHANGE: ArrowLeftIcon, ChevronLeft/Right (if missing)
    └── test/handlers/inventory.ts   # NEW MSW handlers + fixtures

e2e/catalog.spec.ts                  # NEW; e2e/auth.spec.ts adjusted if header changes break it
lighthouserc.json                    # CHANGE: add /products/SKU-001
docs/api-assumptions.md              # CHANGE: A-04 updated, A-12 added, sources dated
docs/design-system.md                # CHANGE: new/changed primitives, grid-products
README.md                            # CHANGE: feature list
src/features/README.md, src/shared/store/README.md  # CHANGE
```

**Structure Decision**: The existing single-project layout (`app → features → shared`) is kept.
The catalog becomes the `features/catalog` folder, its screens exported from `catalog/pages` for
lazy loading (as `auth/pages`). The cart store goes to `shared/store` because the app header, the
catalog and the future `cart` and `checkout` features all use it and features may not import each
other; the `features/cart` placeholder page stays until US-03.

## Delivery order (input for /speckit-tasks)

1. **Foundation (blocks all stories)**: Inventory schemas, `listProducts`, `getProduct`, contract
   test, MSW handlers; `stockStateOf`; `StockBadge`; `grid-products`; `catalogKeys`; `useCatalog`;
   `useRouteFocus` pathname change and `AppLayout` skeleton rule.
2. **US1 Browse (P1)**: `ProductCard`, `ProductGrid` + skeleton, `ProductPlate` dimmed, `ShopPage`
   four states (Add to cart disabled until US4 wiring), routes (index → Shop), remove `HomePage`,
   nav "Shop".
3. **US4 Cart foundation (P1)**: pure cart lib, cart store, session-end clear, toast action/group,
   `useAddToCart`, header cart prop + announcement, wire the card button.
4. **US2 Search, filter, sort, share (P1)**: `shopView`, `shopResults`, `useDebouncedValue`,
   `useShop` (URL, canonicalisation, debounce), `ShopToolbar`, `ResultCount`, `Pagination`,
   no-matches state with Clear filters, truncation note.
5. **US3 Detail (P2)**: `backToShop`, `useProduct` (seeded, not found), `ProductPage` with stepper
   and reasons, route `products/:productId`.
6. **Polish**: `e2e/catalog.spec.ts` (+ adjust `auth.spec.ts`), styleguide, design-system doc,
   api-assumptions, READMEs, LHCI URL, 360 px and keyboard pass, full `npm run check` + `npm run e2e`.

## Complexity Tracking

| Violation                                                                                                                                                    | Why needed                                                                                                                                                                                                                                                                                                                                                                             | Simpler alternative rejected because                                                                                                                                                                                                                           |
| ------------------------------------------------------------------------------------------------------------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Cart lines keep a product's `name` and last known `available` (server values) in the Zustand cart store (principle I: server state not copied into a store). | The cart must label and cap lines for products that may not be in the loaded list or query cache (deep-linked detail, ids beyond the first 200, cache cleared or expired), and the cap must hold at the moment of each add (FR-021, SC-004). The values are a snapshot of what the visitor saw when choosing, refreshed on every add; the catalog itself stays only in TanStack Query. | Looking names and stock up in the query cache at render time would make the header count and caps depend on cache lifetime (`gcTime`), and would require fetching every cart product again just to show a label; a cart line without a cap could exceed stock. |
