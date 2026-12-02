# Implementation Plan: US-03 Cart and Checkout

**Branch**: `feature/US-03-cart-checkout` | **Date**: 2026-12-01 | **Spec**: [spec.md](spec.md)

**Input**: Feature specification from `specs/003-cart-checkout/spec.md`

## Summary

A signed-in customer reviews the in-memory cart on `/cart`. Its stock is re-checked on open and
again just before ordering: quantities above the stock are lowered with a notice, and vanished or
sold-out products block checkout until removed. The customer places the order with one guarded,
never-retried `POST /api/orders` that sends only `items[{productId, quantity, unitPrice}]`. Only
after a validated `201 { orderId }` is the cart cleared and the customer taken to
`/orders/placed/{orderId}`. That screen reads the order from the GraphQL read model and shows the
API's status and total. It polls while the order is PENDING (constitution IV), with the honest
"We are confirming payment and stock" explanation.

**The price contract does not exist yet** (FR-022, A-04). Delivery is therefore split
([research R1](research.md#r1-delivery-around-the-missing-price-contract)):

- **Milestone A** (now): the cart page, revalidation, the cart across sign-in, the Orders API
  functions and their contract tests, the polling helper, and the placed screen.
- **Milestone B** (after Inventory documents a price): money, the estimate, the review panel,
  `useCheckout`, Place order, the checkout e2e test and the acceptance run.

Details: [research.md](research.md) (R1–R16) · [data-model.md](data-model.md) ·
[contracts/](contracts/) · [quickstart.md](quickstart.md).

## Technical Context

**Language/Version**: TypeScript ~6.0 (strict, `noUncheckedIndexedAccess`), Node ≥ 24.

**Primary Dependencies**: React 19, React Router 8, TanStack Query 5 (`useQueries`,
`useMutation`, `refetchInterval`), Zustand 5, zod 4, Tailwind CSS 4, and `Intl.NumberFormat` for
money. No new dependency.

**Storage**: N/A. The cart lives in memory (Zustand), stock and orders in TanStack Query, the
checkout phase in the hook, and the route in the URL. Nothing goes into browser storage.

**Testing**: Vitest, Testing Library, vitest-axe and MSW (unit, hook, component, contract), with
fake timers for polling and timeouts. Playwright with `page.route` mocks (`e2e/cart.spec.ts` in
A, `e2e/checkout.spec.ts` in B).

**Target Platform**: Evergreen browsers, same origin behind the gateway (`/api/orders` →
`orders:3000/orders`, `/api/graphql` → `orders:3000/graphql`, `/api/inventory/products/{id}`).

**Project Type**: Single-page web application (frontend only).

**Performance Goals**: Initial JS ≤ 200 kB gzipped; the cart and checkout chunks ≤ 100 kB each;
feedback on quantity changes ≤ 100 ms; the cart's lines render at once from memory, with the stock
check in the background.

**Constraints**: Only documented fields. No idempotency key (A-05; CORS allows no extra header).
The mutation is never retried and has a 20 s timeout plus an abort. Success is shown only after a
validated `201`. The cart is kept on every failure. Totals come only from the read model. There
is no `customerId`, address or payment in the request. WCAG 2.2 AA, 44×44 px targets, 360 px.

**Scale/Scope**: 2 screens (cart replaced, placed added); 3 endpoints (`GET /products/{id}`,
`POST /orders`, GraphQL `order`); 2 feature folders (`cart` filled, `checkout` new); 3 primitive
changes (`StockBadge`, `Alert`, `QuantityStepper`); 2 e2e specs.

No NEEDS CLARIFICATION remain. The spec's two questions were answered on 2026-12-01, and every
technical unknown is decided in research R1–R16. The one open item is an **external dependency**
(the Inventory price), not an unknown of this plan, and it is isolated in milestone B.

## Constitution Check

_GATE: Must pass before Phase 0 research. Re-checked after Phase 1 design (below)._

| #    | Principle               | How this plan complies                                                                                                                                                                                                                                                                                                                                                                                                                                             | Status |
| ---- | ----------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------ |
| I    | Layered architecture    | Cart UI and `useCart`/`useCartStock` in `features/cart`; `CheckoutPanel`, `useCheckout`, `usePlacedOrder` and the placed screen in `features/checkout`; the app composes them through a `renderCheckout` slot (R6), so neither feature imports the other. Shared pure logic in `shared/lib`, API in `shared/api`. One key factory per feature (`cartKeys`, `checkoutKeys`) under the shared `ORDERS_QUERY_ROOT`.                                                   | ✅     |
| II   | Security first          | All HTTP goes through `shared/api`, and the token is never read by features. The order id is encoded in paths and passed as a GraphQL variable; the route id is validated as a UUID. `401` is handled only by `handleUnauthorized`. Text is rendered as text, and backend messages are never shown. The cart stays memory-only, is cleared on sign-out, and is cleared when another user signs in (R11).                                                           | ✅     |
| III  | Assistant               | Not touched.                                                                                                                                                                                                                                                                                                                                                                                                                                                       | ✅ N/A |
| IV   | Reliability             | Timeouts and aborts everywhere. Stock and order reads retry as safe reads; `POST /orders` has `retry: 0` and no automatic retry. Double submission is stopped by a synchronous latch plus the disabled button (R7). No idempotency key (undocumented, A-05). Success comes only after the API. Unmounting aborts the request and leaves an "unconfirmed" notice. PENDING polling every 3 s, backing off to 15 s, paused while hidden (R10). Nothing is optimistic. | ✅     |
| V    | API contracts           | Three documented operations ([contracts/orders-api.md](contracts/orders-api.md)), validated with zod. An invalid `201` counts as "unconfirmed". Errors go through `ApiError`. An unknown status gets the neutral badge. The total comes only from `totalAmount`, and the estimate is labelled as one. Price fields are read only once documented, through one adapter (R2). New assumptions A-13 to A-16.                                                          | ✅     |
| VI   | Design system           | No new primitive. `StockBadge` (`gone`), `Alert` (`onDismiss`) and `QuantityStepper` (`describedBy`) change, with tests, `/styleguide` and `docs/design-system.md` in the same PR. Tokens only. Status and stock are colour + icon + word.                                                                                                                                                                                                                         | ✅     |
| VII  | UX quality              | Four states on both screens ([contracts/ui.md](contracts/ui.md)), with skeletons after 300 ms. Actionable copy for every failure, with a reference id. Revalidation notices. Lines render at once from memory. 360 px.                                                                                                                                                                                                                                             | ✅     |
| VIII | Accessibility           | Labelled steppers and Remove buttons; one polite live region per page; `role="alert"` for failures; `aria-busy`/`aria-describedby` on Place order; predictable focus after Remove; axe in every component test and both e2e specs; 44×44 px.                                                                                                                                                                                                                       | ✅     |
| IX   | Performance             | Both screens lazy. Per-line stock reads only for cart lines. Polling stops once the status is final and pauses while hidden. No new dependency.                                                                                                                                                                                                                                                                                                                    | ✅     |
| X    | Observability & privacy | Logger only. An invalid response logs the path and issue count. No tokens, cart contents, product names, quantities or order ids in logs. The request id is shown when present.                                                                                                                                                                                                                                                                                    | ✅     |
| XI   | Coverage                | Every new module has happy and error tests; 80% gate on `features` and `shared`.                                                                                                                                                                                                                                                                                                                                                                                   | ✅     |
| XII  | Testing strategy        | Unit, hook and component tests with axe, the contract test, and the e2e for the critical flow "place an order" (B), plus cart revalidation (A). MSW covers every documented answer, the timeout, the network failure and an invalid body. Fake timers; no sleeps.                                                                                                                                                                                                  | ✅     |
| XIII | Branching               | `feature/US-03-cart-checkout`; `feat(US-03): …`. Optionally one PR per milestone (R1). Screenshots of the cart, empty cart, review, each failure and the placed screen.                                                                                                                                                                                                                                                                                            | ✅     |
| XIV  | Build integrity         | `npm run check` after every task; `npm run e2e` before finishing each milestone.                                                                                                                                                                                                                                                                                                                                                                                   | ✅     |
| Docs | Documentation standards | `docs/api-assumptions.md` (A-04 to A-06 updated, A-13 to A-16 added); design-system and styleguide; the README feature list; `src/features/README.md` (`cart`, `checkout`); `src/shared/store/README.md` (cart owner, `checkoutNotice`). An ADR is needed only if the session-listener change counts as architectural: amend ADR 0001's note on session end instead (R11).                                                                                         | ✅     |

**Result**: PASS, with one tension carried from US-02 (cart snapshots in the store), now extended
by `unitPrice` (see Complexity Tracking).

**Post-design re-check (after Phase 1)**: PASS.

- The request carries only documented fields.
- The totals shown come from the API, and the estimate is labelled as one.
- No new store holds server state except the line snapshots already justified.
- Every screen in [contracts/ui.md](contracts/ui.md) lists its four states.
- Polling follows principle IV exactly.
- Nothing depends on the undocumented price outside milestone B and its one adapter.

## Project Structure

### Documentation (this feature)

```text
specs/003-cart-checkout/
├── spec.md
├── plan.md                    # this file
├── research.md                # Phase 0: R1–R16
├── data-model.md              # Phase 1
├── quickstart.md              # Phase 1: automated and manual validation, per milestone
├── contracts/
│   ├── orders-api.md          # POST /orders, GraphQL order(orderId), contract test
│   ├── inventory-price.md     # the request to Inventory (blocks milestone B)
│   ├── checkout-module.md     # shared/feature module surfaces, per milestone
│   └── ui.md                  # routes, copy, states, primitive changes
├── checklists/requirements.md
└── tasks.md                   # Phase 2 (/speckit-tasks)
```

### Source code (repository root)

```text
src/
├── app/
│   ├── App.tsx                        # CHANGE (A): end listener by reason; onSessionStart → cart.claim
│   ├── routes.tsx                     # CHANGE: orders/placed/:orderId (A); /cart renderCheckout slot (B)
│   └── styleguide/StyleguidePage.tsx  # CHANGE: StockBadge gone, Alert dismiss, stepper describedBy
├── features/
│   ├── cart/                          # FILL (placeholder replaced)
│   │   ├── index.ts                   # CartPage, cartKeys
│   │   ├── cartKeys.ts
│   │   ├── CartPage.tsx               # four states, live region, renderCheckout slot
│   │   ├── hooks/useCartStock.ts, useCart.ts            (+ tests)
│   │   └── components/CartLineItem.tsx, CartNotices.tsx, CartSummary.tsx (B)  (+ tests)
│   └── checkout/                      # NEW
│       ├── index.ts                   # CheckoutPanel (B), checkoutKeys
│       ├── pages.ts                   # OrderPlacedPage (lazy)
│       ├── checkoutKeys.ts
│       ├── lib/checkoutFailure.ts     # (B, + test)
│       ├── hooks/usePlacedOrder.ts (A), useCheckout.ts (B)  (+ tests)
│       ├── components/CheckoutPanel.tsx, CheckoutError.tsx (B)  (+ tests)
│       └── OrderPlacedPage.tsx        # (A, + test)
└── shared/
    ├── api/services/
    │   ├── orders.ts                  # CHANGE (A): placeOrder, getOrder, schemas, ORDERS_QUERY_ROOT
    │   ├── orders.contract.test.ts    # NEW (A)
    │   └── inventory.ts               # CHANGE (B): documented price fields, priceOf
    ├── lib/
    │   ├── cart.ts                    # CHANGE: reconcileLines, availability, readiness (A); estimate, unitPrice (B)
    │   ├── money.ts                   # NEW (B)
    │   └── polling.ts                 # NEW (A)
    ├── store/
    │   ├── cart.ts                    # CHANGE (A): owner, claim, applyStock
    │   ├── session.ts                 # CHANGE (A): onSessionStart; end listeners get the reason
    │   └── ui.ts                      # CHANGE (B): checkoutNotice
    ├── ui/StockBadge.tsx, Alert.tsx, QuantityStepper.tsx   # CHANGE
    ├── lib/stock.ts                   # CHANGE: StockState 'gone'
    └── test/handlers/orders.ts        # NEW (A); inventory.ts CHANGE (stock overrides A, prices B)

e2e/cart.spec.ts (A), e2e/checkout.spec.ts (B), e2e/support/orders.ts (NEW)
docs/api-assumptions.md, docs/design-system.md, README.md, src/features/README.md,
src/shared/store/README.md, docs/adr/0001-… (session-end note)   # CHANGE
```

**Structure Decision**: The existing `app → features → shared` layout is kept. `features/cart`
owns the cart page and the stock check. `features/checkout` owns placing and the placed screen.
The app layer joins them on `/cart` with a render slot, and the contract type between them
(`CheckoutInput`) lives in `shared/lib/cart`. Orders API functions go in the existing
`shared/api/services/orders.ts`.

## Delivery order (input for /speckit-tasks)

**Milestone A**

1. **Foundation**: `placeOrder`, `getOrder` and the schemas, `ORDERS_QUERY_ROOT`, the contract
   test, MSW orders handlers; `pendingPollDelay`; `StockState` `gone` + `StockBadge`; `Alert`
   `onDismiss`; `QuantityStepper` `describedBy`.
2. **Session and cart ownership (R11)**: end listeners with the reason, `onSessionStart`, cart
   `owner` and `claim`, the App wiring and tests (the visitor cart survives sign-in; another user
   clears it; `signedOut` clears it).
3. **US1 Cart page**: `cartKeys`, `CartLineItem`, `CartPage` (empty, success, live region, focus
   after Remove), and the placeholder removed.
4. **US3 Revalidation**: `reconcileLines`, `lineAvailability`, `checkoutReadiness`,
   `useCartStock`, `applyStock`, notices, the unknown/Retry state, inventory MSW overrides.
5. **Placed screen**: `checkoutKeys`, `usePlacedOrder` (polling, `null` window), `OrderPlacedPage`
   (all states), and the route.
6. **Polish A**: `e2e/cart.spec.ts`, styleguide, design-system doc, READMEs, api-assumptions, and
   `npm run check` + `npm run e2e`. Optionally open the milestone A PR.

**Milestone B (starts when the Inventory price is documented)**

7. **Price**: product schema fields, `priceOf`, inventory contract test and fixtures, `Money` and
   `formatMoney`, `unitPrice` on lines, the `priceChanged` change, `estimateOf`, `CartSummary`.
8. **US2 Checkout**: `checkoutFailureOf`, `useCheckout` (latch, recheck, mutation, success,
   failure, abort-on-unmount notice), `CheckoutPanel`, `CheckoutError`, the `checkoutNotice` UI
   store, the `/cart` slot wiring, and the customer-role guard.
9. **US4 Failures**: a component test per failure kind; the `401` path keeps the cart through
   sign-in.
10. **Polish B**: `e2e/checkout.spec.ts`, the README feature list, A-04 resolved, screenshots, the
    acceptance run against the gateway (quickstart B), `npm run check` + `npm run e2e`.

## Complexity Tracking

| Violation                                                                                                                                             | Why needed                                                                                                                                                                                                                                                                            | Simpler alternative rejected because                                                                                                                                                                                             |
| ----------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Cart lines keep server values (`name`, `available`, and in B `unitPrice`) in the Zustand store (principle I). Extends the US-02 entry.                | The cart must label, cap and price lines whose products may not be in any query cache, and the order must send the price the customer actually saw. The values are snapshots, refreshed on every add and every stock check (R4, R5); the authoritative values stay in TanStack Query. | Reading price and stock from the cache at render time would make the cart, the estimate and the request depend on cache lifetime, and a price change would go unnoticed; the explicit `priceChanged` notice needs the old value. |
| Session-end listeners now receive the reason, and the cart survives `unauthorized`/`expired` ends (changes the US-02 "cleared on every session end"). | Spec FR-001 / US4-2: a `401` or expiry mid-checkout must not lose the cart.                                                                                                                                                                                                           | Always clearing loses the customer's cart on a token expiry; never clearing shows one user's cart to the next on a shared device. Ownership by `userId` covers both.                                                             |
