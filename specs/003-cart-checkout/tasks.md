---
description: 'Task list for US-03 Cart and Checkout'
---

# Tasks: US-03 Cart and Checkout

**Input**: Design documents from `specs/003-cart-checkout/`

**Prerequisites**: [plan.md](plan.md), [spec.md](spec.md), [research.md](research.md) (R1â€“R16),
[data-model.md](data-model.md), [contracts/](contracts/), [quickstart.md](quickstart.md)

**Tests**: Required. The constitution (XI, XII) asks for happy and error tests for every new
module, an axe check in every component test, a contract test per consumed API, and an e2e test
for each critical flow. Test tasks come before the code they cover within each phase; write them
first and see them fail.

**Organization**: Two delivery milestones (research R1), each split by user story.

- **Milestone A (buildable now)**: Phases 1â€“6. The cart page (US1 without prices), stock
  revalidation (US3), and the "Order placed" screen (the read-only half of US2).
- **Milestone B (blocked)**: Phases 7â€“11. Starts only when `ecommerce-inventory` documents a
  product price and currency ([contracts/inventory-price.md](contracts/inventory-price.md)).
  Before that, **no task in Phase 7 or later may start**, and no code may read a price.

## Format: `[ID] [P?] [Story] Description`

- **[P]**: Can run in parallel (different files, no dependency on an unfinished task)
- **[Story]**: US1 Review and adjust the cart (P1), US2 Place an order (P1), US3 Stock revalidation
  (P2), US4 Failure handling (P2)

## Rules that apply to every task

- After every task, run `npm run check` (lint with zero warnings, format, typecheck, coverage â‰¥ 80%
  on `src/features` and `src/shared`, build budgets). Never move on with a failing gate.
- Layers: `app â†’ features â†’ shared`. `features/cart` and `features/checkout` never import each
  other; the app composes them (R6). Components render; hooks own queries and logic.
- Tests: MSW for HTTP (unhandled requests fail), query by role and name, names like
  `should_lower_the_quantity_when_the_stock_dropped`, fake timers instead of sleeps, fake fixtures,
  `expectNoAxeViolations` (from `src/shared/test/axe.ts`) in every component test.
- Copy comes verbatim from [contracts/ui.md](contracts/ui.md). Fields come only from
  [contracts/orders-api.md](contracts/orders-api.md) and the Inventory README.
- Logging only through `src/shared/lib/logger.ts`; never log tokens, cart contents, product names,
  quantities or order ids.
- Commits: `feat(US-03): â€¦` on `feature/US-03-cart-checkout`.

---

## Phase 1: Setup

**Purpose**: A green baseline and the new feature's folder.

- [x] T001 Confirm the branch is `feature/US-03-cart-checkout`, run `npm ci` and `npm run check` from the repository root (`package.json`), and record any pre-existing failure before changing code
- [x] T002 [P] Create the `features/checkout` folder: `src/features/checkout/index.ts` (empty public surface with a doc comment "The checkout feature's public surface.") and `src/features/checkout/pages.ts` (doc comment "Lazy route pages of the checkout feature."); add a `checkout` entry and update the `cart` entry (no longer a placeholder) in `src/features/README.md`

---

## Phase 2: Foundational (Milestone A, blocking)

**Purpose**: The Orders API functions, the polling helper, the three primitive changes, and the
cart ownership across sign-in (R11). Every user story phase depends on this.

**âš ï¸ CRITICAL**: No user story work can begin until this phase is complete.

### Orders API (contracts/orders-api.md, R13)

- [x] T003 [P] Create the MSW handlers and fixtures in `src/shared/test/handlers/orders.ts`: export `PLACED_ORDER_ID = '7c9e6679-7425-40de-944b-e07fc1f90ae7'`; a `placeOrderHandlers` set for `POST */api/orders` with scenarios `created` (`201 { orderId }`), `badRequest` (`400 { statusCode: 400, message: ['items.0.quantity must be a positive number'], error: 'Bad Request' }`), `unauthorized` (`401`), `forbidden` (`403`), `customerNotFound` (`404 { statusCode: 404, message: 'Customer not found', error: 'Not Found' }`), `tooLarge` (`413`), `rateLimited` (`429`), `unavailable` (`503`), `server` (`500`), `invalidCreated` (`201 {}`), `networkError` (`HttpResponse.error()`), `never` (a promise that never resolves, for the timeout); and an `orderQueryHandlers` set for `POST */api/graphql` operation `PlacedOrder` with `pending`, `confirmed`, `cancelled`, `unknownStatus` (`ON_HOLD`), `notProjected` (`order: null`), `badUserInput`, `unauthenticated`. Each handler records the requests it received so tests can count them. Document the file in `src/shared/test/README.md`
- [x] T004 [P] Write the contract test `src/shared/api/services/orders.contract.test.ts` with the five tests of contracts/orders-api.md: `should_send_only_the_documented_items_when_placing_an_order` (path `/api/orders`, `POST`, body deep-equals `{ items: [{ productId: 'SKU-001', quantity: 2, unitPrice: 19.99 }] }`, no `customerId`, `Authorization` present, no header besides `Authorization`/`Content-Type`), `should_accept_the_documented_created_response`, `should_reject_a_created_response_without_an_order_id` (`ApiError` kind `invalidResponse`), `should_parse_the_documented_order_query_result` (PENDING and `null`), `should_keep_an_unknown_status_as_text`
- [x] T005 [P] Write behaviour tests in `src/shared/api/services/orders.test.ts`: each `placeOrder` answer from T003 maps to the `ApiError` kind in the contracts/orders-api.md table; `placeOrder` sends exactly one request on `500`, network error and timeout (never retried); the 20 s timeout rejects with `timeout` (fake timers); an aborted signal rejects with `aborted`; `getOrder` passes `orderId` only as a GraphQL variable, resolves `null` for `order: null`, and rejects for `BAD_USER_INPUT` with an error the caller can tell apart (so the screen shows not found); `UNAUTHENTICATED` goes to the central handler
- [x] T006 Implement in `src/shared/api/services/orders.ts` (keep `ordersPaths` and `ORDER_STATUSES`): `ORDERS_QUERY_ROOT = ['orders'] as const`; `placeOrderResponseSchema = z.object({ orderId: z.uuid() })`; `placedOrderSchema` (R13, `status` as `z.string().min(1)`, nullable `totalAmount` and `placedAt`, nullable `order`); `type PlacedOrder`; `placeOrder(items, { signal, timeoutMs = 20_000 })` through the shared client with session auth, body exactly `{ items: items.map(({ productId, quantity, unitPrice }) => ({ productId, quantity, unitPrice })) }`, no retry; `getOrder(orderId, { signal })` through `graphqlQuery` in `src/shared/api/graphql.ts` with the `PlacedOrder` query from contracts/orders-api.md. An invalid body logs only the path and the zod issue count. Make T004 and T005 pass

### Shared helpers and primitives

- [x] T007 [P] Create `pendingPollDelay(attempt: number): number` in `src/shared/lib/polling.ts` (3000 ms for attempts 0â€“9, then 6000, 12000, and 15000 from then on; negative or non-integer attempts treated as 0) with `src/shared/lib/polling.test.ts` covering each band and the boundaries; document it in `src/shared/lib/README.md`
- [x] T008 [P] Add `{ kind: 'gone' }` to `StockState` in `src/shared/lib/stock.ts` (`stockStateOf` never returns it; `canAdd` returns `false` for it) and render it in `src/shared/ui/StockBadge.tsx` as "No longer available" with the sold-out tone and the cross icon from `src/shared/ui/icons.tsx`; extend `src/shared/lib/stock.test.ts` and `src/shared/ui/StockBadge.test.tsx` (word, icon, axe)
- [x] T009 [P] Add optional `onDismiss` and `dismissLabel` (default "Dismiss") to `src/shared/ui/Alert.tsx`: when `onDismiss` is set, render a 44Ã—44 px icon button with that accessible name that calls it; extend `src/shared/ui/Alert.test.tsx` (button absent without `onDismiss`, click and keyboard call it, custom label, axe)
- [x] T010 [P] Add optional `describedBy?: string` to `src/shared/ui/QuantityStepper.tsx`, passed to the input's `aria-describedby`; create `src/shared/ui/QuantityStepper.test.tsx` (labelled decrease/increase, increase disabled at `max`, typed value clamped to `1..max`, 0/negative/decimal/text clamp, `describedBy` wired, axe)

### Session and cart ownership (R11)

- [x] T011 [P] In `src/shared/store/session.ts`, make `finishEnd(epoch, reason: EndReason)` pass the reason to every `onSessionEnd` listener (`onSessionEnd(listener: (reason: EndReason) => void)`); export `EndReason` (`'signedOut' | 'unauthorized' | 'expired'`, matching the existing callers in `src/shared/api/auth/signOut.ts`, `src/shared/api/unauthorized.ts` and `src/shared/api/auth/sessionClock.ts`, which must pass their reason); add `onSessionStart(listener: (profile: SessionProfile) => void): () => void`, called by `startSession` after the profile is stored. Extend `src/shared/store/session.test.ts` (listeners get the reason; start listeners get the profile; unsubscribe works; a stale epoch runs no listener)
- [x] T012 [P] In `src/shared/store/cart.ts`, add `owner: string | null` (initial `null`), `claim(userId)` (keep the lines and set the owner when the owner is `null` or the same user; otherwise clear the lines first, then set the owner) and make `clear()`/`clearCart()` also reset `owner`; extend `src/shared/store/cart.test.ts` (`should_keep_a_visitor_cart_when_a_customer_signs_in`, `should_keep_the_cart_when_the_same_customer_signs_in_again`, `should_clear_the_cart_when_another_customer_signs_in`)
- [x] T013 Move the session wiring out of `src/app/App.tsx` into `wireSession(queryClient: QueryClient): () => void` in `src/app/sessionWiring.ts`: on every session end cancel and clear the query cache; clear the cart on `signedOut` only; on session start call `useCartStore.getState().claim(profile.userId)`. Call it once from `src/app/App.tsx` and update its comment. Add `src/app/sessionWiring.test.ts` (cache cleared for each reason; cart cleared on `signedOut`, kept on `unauthorized` and `expired`; claim on start)
- [x] T014 Update `src/shared/store/README.md` (cart `owner`, `claim`, the per-reason clearing) and add the session-end note to `docs/adr/0001-access-token-in-memory-and-session-handling.md` (listeners receive the reason; the cart survives `unauthorized`/`expired` and is claimed by `userId`)

**Checkpoint**: `npm run check` green. Orders functions exist and are contract-tested; the cart
survives a re-sign-in by the same user.

---

## Phase 3: User Story 1 - Review and adjust the cart (Priority: P1) ðŸŽ¯ MVP (Milestone A part)

**Goal**: The real `/cart` page replaces the US-02 placeholder: lines with plate, name, SKU,
stepper and Remove; announcements; predictable focus; empty state. No price or estimate yet (B).

**Independent Test**: Add two products, open `/cart`, change a quantity (announced), remove a
product (focus moves to the next Remove), remove the last one ("Your cart is empty", header count
0). A signed-out visitor following the cart link signs in and returns to the same cart.

### Tests for User Story 1

- [x] T015 [P] [US1] Write `src/features/cart/hooks/useCart.test.tsx` for the store-only behaviour: `status` is `empty`/`ready`; `setQuantity` clamps to `1..available` and sets the announcement "Quantity of {name} set to {n}."; `remove` sets "{name} removed." (or "{name} removed. Your cart is empty.") and returns the next focus target (next line's Remove, else previous, else the empty heading). Stub the inventory stock answers with `src/shared/test/handlers/inventory.ts` so stock reads do not fail
- [x] T016 [P] [US1] Write `src/features/cart/components/CartLineItem.test.tsx`: an `article` named by the product, decorative plate, name links to `/products/{id}`, "SKU {id}", stepper labelled "Quantity of {name}" with `max` = known stock and increase disabled at the stock, "Remove {name}" button, long names wrap, axe
- [x] T017 [P] [US1] Rewrite `src/features/cart/CartPage.test.tsx`: `<title>` and `h1` "Your cart"; empty state "Your cart is empty" / "Find something you like in the shop." / link "Go to the shop" to `/`; two lines render at once from the store; one polite live region carries the announcement; focus after Remove; `renderCheckout` is called with the checkout input when given and nothing renders when omitted; axe in empty and filled states

### Implementation for User Story 1

- [x] T018 [P] [US1] Create `src/features/cart/cartKeys.ts` (`all = ['cart'] as const`, `stock: (id: string) => ['cart', 'stock', id] as const`) and export `cartKeys` from `src/features/cart/index.ts`
- [x] T019 [US1] Create `src/features/cart/hooks/useCart.ts`, the page's view model per contracts/checkout-module.md (`status`, `lines`, `announcement`, `setQuantity`, `remove`; `notices`, `dismissNotice`, `retryStock` and `checkout` are added in later phases): reads `useCartStore`, delegates to the existing `setLineQuantity`/`removeLine` store actions, builds the announcement strings from contracts/ui.md (A: no subtotal), and returns the next focus target from `remove`. Make T015 pass
- [x] T020 [P] [US1] Create `src/features/cart/components/CartLineItem.tsx` (render only) per contracts/ui.md "Line": `article` with `aria-labelledby` on the name, `ProductPlate` (decorative, `dimmed` prop for later), name as a link, "SKU {id}", `QuantityStepper` (`label` "Quantity of {name}", `max`, `describedBy` slot), and a `Button` "Remove" with accessible name "Remove {name}" exposing a ref for focus. Mobile stacking per R14. Make T016 pass
- [x] T021 [P] [US1] Create `src/features/cart/components/CartEmpty.tsx` wrapping `EmptyState` with the contracts/ui.md copy and a focusable heading (target of focus after the last removal)
- [x] T022 [US1] Replace `src/features/cart/CartPage.tsx` with the real page: `CartPage({ renderCheckout?: (input: CheckoutInput) => ReactNode })`, `<title>Your cart</title>`, `h1`, the `ol` of `CartLineItem`s, `CartEmpty`, one polite live region fed by `announcement`, focus management after Remove, and the R14 grid (`lg`: lines span 2 of 3 columns, slot in the third; DOM order lines then slot). Add a provisional `CheckoutInput` type to `src/shared/lib/cart.ts` per data-model.md (finished in T030). Make T017 pass
- [x] T023 [US1] Add a route test to `src/app/routes.test.tsx`: a signed-out visitor with products in the cart opening `/cart` lands on `/sign-in?returnTo=%2Fcart` and, after signing in, sees the same lines and quantities (uses T012/T013)

**Checkpoint**: The cart page works from the store alone; MVP of milestone A is demoable.

---

## Phase 4: User Story 3 - Stock revalidation before ordering (Priority: P2) (Milestone A)

**Goal**: On open, every line's stock is re-read; over-stock quantities are lowered with a notice,
sold-out or vanished products are "No longer available", a failed check shows "Availability
unknown" with Retry, and readiness blocks checkout until all lines are checked and available.

**Independent Test**: With MSW stock overrides (lowered, `0`, `404`, `500`), open the cart and see
the clamp notice, the "No longer available" line with only Remove, "Availability unknown" with
Retry, and readiness `blocked` â†’ `ready` after removal or a successful retry.

### Tests for User Story 3

- [x] T024 [P] [US3] Extend `src/shared/lib/cart.test.ts` with `reconcileLines` (lowered quantity â†’ `quantityLowered {from,to}`; renamed â†’ `nameChanged`, name updated; stock up raises `available` but never the quantity; `gone`/`failed`/`pending` snapshots leave the line untouched), `lineAvailability` (every row of the R5 table, including a non-whole stock below 1 â†’ `unavailable`) and `checkoutReadiness` (`empty`, `checking`, `ready`, `blocked` with `unavailable` and `unknown` reasons, reasons de-duplicated)
- [x] T025 [P] [US3] Add per-test stock overrides to `src/shared/test/handlers/inventory.ts` (`withStock(id, availableQuantity)`, `withProductGone(id)`, `withStockFailure(id, status)`) and document them in `src/shared/test/README.md`
- [x] T026 [P] [US3] Write `src/features/cart/hooks/useCartStock.test.tsx`: one `GET /api/inventory/products/{id}` per line with the id encoded; refetched on every mount (`staleTime: 0`); `404` â†’ `gone` without retry; `500`/network/invalid body â†’ `failed` (with `requestId` when present); `refetchAll` resolves the fresh snapshots
- [x] T027 [P] [US3] Extend `src/features/cart/hooks/useCart.test.tsx`: clamp applied once per `dataUpdatedAt` (no double notice on re-render); the notice text "Only {n} of {name} left, so we lowered your quantity from {from}." announced once; `dismissNotice` removes it; `gone` lines are not written to the store; `retryStock` refetches failed lines only; readiness exposed on `checkout`
- [x] T028 [P] [US3] Extend `src/features/cart/CartPage.test.tsx` and `src/features/cart/components/CartLineItem.test.tsx`: low ("Only N left" linked by `aria-describedby`), reduced (+ dismissible notice), unavailable ("No longer available", dimmed, only Remove, no stepper), unknown ("Availability unknown" + one `Alert` "We couldn't check availability. Try again." with Retry), "Checking availabilityâ€¦" only after 300 ms (fake timers), each with axe; write `src/features/cart/components/CartNotices.test.tsx`

### Implementation for User Story 3

- [x] T029 [US3] In `src/shared/lib/cart.ts`, add the types `StockSnapshot`, `CartChange`, `LineAvailability`, `Readiness`, `RecheckResult` (data-model.md) and the pure functions `reconcileLines(lines, snapshots): { lines; changes }`, `lineAvailability(line, snapshot)` and `checkoutReadiness(lines, availability)` (milestone A reasons only: `unavailable`, `unknown`; leave a typed extension point for `priceMissing`/`mixedCurrency` without inventing prices). Reuse `stockStateOf` from `src/shared/lib/stock.ts`. Make T024 pass
- [x] T030 [US3] Finish `CheckoutInput` in `src/shared/lib/cart.ts` per data-model.md. In milestone A its `items` carry no `unitPrice` and `estimate` is always `null`: type `unitPrice` so that milestone B only widens it, and add a doc comment saying so
- [x] T031 [US3] Add `applyStock(snapshots): CartChange[]` to `src/shared/store/cart.ts` (applies `reconcileLines`, keeps the `1 â‰¤ quantity â‰¤ available` invariant, never stores a `gone` line's state) with tests in `src/shared/store/cart.test.ts`
- [x] T032 [US3] Create `src/features/cart/hooks/useCartStock.ts`: `useQueries` over `getProduct(id)` from `src/shared/api/services/inventory.ts`, keyed `cartKeys.stock(id)`, `staleTime: 0`, `refetchOnMount: 'always'`, no retry on `404`; maps results to `StockSnapshot`s; `refetchAll()` uses `queryClient.fetchQuery` with `staleTime: 0` for every line. Make T026 pass
- [x] T033 [US3] Extend `src/features/cart/hooks/useCart.ts`: call `useCartStock`, run `applyStock` once per settled `dataUpdatedAt`, keep visit-scoped notices (`quantityLowered` only; `nameChanged` produces none), derive per-line availability and `StockBadge` state (`gone` for unavailable), expose `notices`, `dismissNotice`, `retryStock`, and `checkout: CheckoutInput` with `readiness` and `recheck()` (refetch all, reconcile, return `unchanged`/`changed`/`blocked`). Make T027 pass
- [x] T034 [P] [US3] Create `src/features/cart/components/CartNotices.tsx`: a list of `Alert` tone `info` with `onDismiss` for each notice (copy from contracts/ui.md)
- [x] T035 [US3] Update `src/features/cart/components/CartLineItem.tsx` and `src/features/cart/CartPage.tsx` for availability: `StockBadge` (low, unknown, gone), dimmed plate and Remove-only for unavailable lines, the stepper's `describedBy` linked to the badge, the "Checking availabilityâ€¦" `Skeleton` text after 300 ms, the availability `Alert` with Retry, and the notices announced once in the live region. Make T028 pass

**Checkpoint**: US1 and US3 work together; the cart is accurate against the catalog.

---

## Phase 5: User Story 2 - Order placed screen (Priority: P1) (Milestone A part)

**Goal**: `/orders/placed/:orderId` reads (never places) the order from the read model, shows
status, total and the honest explanation, and polls while the order is `null` or `PENDING`.

**Independent Test**: With MSW `orderQueryHandlers`, open `/orders/placed/{PLACED_ORDER_ID}`: see
"Order placed", the id, the Pending badge and the explanation; switch the handler to `CONFIRMED`
and see the badge change and the announcement; polling stops. Reloading sends no `POST /api/orders`.

### Tests for User Story 2 (placed screen)

- [x] T036 [P] [US2] Write `src/features/checkout/hooks/usePlacedOrder.test.tsx` with fake timers: a non-UUID id â†’ `notFound` with no request; `pending` â†’ `order` and polls at 3 s, backing off per `pendingPollDelay`; `confirmed` stops polling; the attempt counter resets on a status change; `null` â†’ `recording` and keeps polling, then `notFound` after 60 s; `badUserInput` â†’ `notFound`; server error â†’ `error` with `retry`; `justPlaced` and `currency` read from the navigation state; `announcement` "Order status: Confirmed" on change only; polling paused when the document is hidden (`refetchIntervalInBackground: false`)
- [x] T037 [P] [US2] Write `src/features/checkout/OrderPlacedPage.test.tsx`: each state of contracts/ui.md (loading skeleton only after 300 ms, recording with and without `justPlaced`, pending, confirmed, cancelled, unknown status â†’ neutral "Unknown" badge, `totalAmount: null` â†’ "Total not available yet", a total without currency shown with `formatAmount` (two decimals, A-16), notFound, error with Retry and "Reference: {id}"); the explanation text; links "View orders" (`/orders`) and "Continue shopping" (`/`); no `POST /api/orders` is ever sent (MSW records zero); axe in every state

### Implementation for User Story 2 (placed screen)

- [x] T038 [P] [US2] Create `src/features/checkout/checkoutKeys.ts`: `placedOrder: (id: string) => [...ORDERS_QUERY_ROOT, 'placed', id] as const` (import the root from `src/shared/api/services/orders.ts`); export `checkoutKeys` from `src/features/checkout/index.ts`
- [x] T039 [US2] Create `src/features/checkout/hooks/usePlacedOrder.ts` per contracts/checkout-module.md and R9/R10: UUID check before querying, `useQuery` on `getOrder` keyed `checkoutKeys.placedOrder(id)`, `refetchInterval` returning `pendingPollDelay(attempt)` while `recording` (â‰¤ 60 s since the first `null`) or `PENDING` and `false` otherwise, `refetchIntervalInBackground: false`, navigation state `{ justPlaced, currency }` read once with `useLocation`, and the status-change announcement. Make T036 pass
- [x] T040 [US2] Create `src/features/checkout/OrderPlacedPage.tsx` (render only): `<title>Order placed</title>`, `h1` per state, "Order {id}", `StatusBadge`, "Total {amount}" (via `formatAmount`) or "Total not available yet", the FR-018 explanation, the two links, `Skeleton` after 300 ms, `ErrorState` with Retry and Reference, one polite live region. Create `src/shared/lib/money.ts` with only `formatAmount(amount)` (`Intl.NumberFormat`, two fraction digits) and a test in `src/shared/lib/money.test.ts`; the rest of the module arrives in T050. Export the page lazily from `src/features/checkout/pages.ts`. Make T037 pass
- [x] T041 [US2] Add the route `orders/placed/:orderId` under `RequireSession` with `RouteError` in `src/app/routes.tsx` (lazy from `@/features/checkout/pages`), placed before the generic `orders` route if ordering matters; extend `src/app/routes.test.tsx` (signed-out â†’ sign-in with `returnTo`; signed-in renders the page)

**Checkpoint**: Milestone A is functionally complete.

---

## Phase 6: Polish for Milestone A

**Purpose**: e2e, design-system docs and the milestone A gate. Optionally open the milestone A PR.

- [x] T042 [P] Create `e2e/support/orders.ts`: `mockOrders(page, { order })` answering `POST **/api/graphql` `PlacedOrder` and recording every `POST **/api/orders` (counted, never answered successfully in A); extend `e2e/support/inventory.ts` with an option to override a product's stock or return `404` for it
- [x] T043 Write `e2e/cart.spec.ts`: sign in, add two products, open the cart, raise a quantity to the stock (increase disabled), see "Only N left" and the lowered-quantity notice after a stock override, see "No longer available" for a sold-out product, remove everything to reach "Your cart is empty"; a visitor's cart survives sign-in; axe on the filled and empty cart; zero `POST /api/orders`
- [x] T044 [P] Update `src/app/styleguide/StyleguidePage.tsx` with `StockBadge` `gone`, `Alert` with Dismiss and `QuantityStepper` with `describedBy`, and document the same three changes in `docs/design-system.md`
- [x] T045 [P] Update `docs/api-assumptions.md`: A-04 to A-06 progress notes, add A-13 (Orders trusts the client's `unitPrice`), A-14 (`400` messages cannot be tied to a line), A-15 (`404 Customer not found` = account not ready), A-16 (placed-screen total without a documented currency)
- [x] T046 [P] Update `README.md` (feature list: cart page, stock revalidation, placed screen), `src/features/README.md` and `src/shared/lib/README.md` (`cart` revalidation functions, `polling`)
- [x] T047 Run `npm run check` and `npm run e2e`; walk quickstart.md "Manual: milestone A" steps 1â€“7 against the stack; take screenshots of the cart, empty cart, low/reduced/unavailable/unknown lines and the placed screen states for the PR; optionally open the PR `feat(US-03): cart page and stock revalidation`

**Checkpoint (Milestone A done)**: Stop here until the Inventory price is documented.

---

## Phase 7: Foundational for Milestone B (price) â›” BLOCKED on ecommerce-inventory

**Purpose**: Read the documented price through one adapter, money formatting, prices on cart
lines, and the estimate. Blocks every Milestone B story phase.

**Entry criterion**: the `ecommerce-inventory` README documents a price and currency on
`GET /products` and `GET /products/{id}`. Use **exactly** the documented field names; the
suggestion in contracts/inventory-price.md is not a fact.

- [x] T048 Update `specs/003-cart-checkout/contracts/inventory-price.md` to the documented shape (status "documented", the README excerpt and its date) and move A-04 (and A-06 for the catalog price) to Resolved in `docs/api-assumptions.md`
- [x] T049 [P] Extend `src/shared/lib/money.test.ts`: `formatMoney` in two locales and for a zero-decimal currency (JPY); `formatAmount` two decimals; `minorUnits` rounding (19.99 Ã— 100 = 1999, no float drift); `isSupportedCurrency` rejects `XYZ`, lower case and empty
- [x] T050 [P] Extend `src/shared/lib/money.ts` (which has `formatAmount` from T040): `Money`, `formatMoney(money)` (`Intl.NumberFormat(undefined, { style: 'currency', currency })`), `minorUnits(money)`, `isSupportedCurrency(code)`. Make T049 pass
- [x] T051 Add the documented price fields to `productSchema` in `src/shared/api/services/inventory.ts` as optional and lenient, and `priceOf(product): Money | null` (null when missing, not finite, not above 0, or an unsupported currency); extend `src/shared/api/services/inventory.contract.test.ts` with the README's priced example and a product with an unusable price that still parses
- [x] T052 [P] Add prices to the fixtures in `src/shared/test/handlers/inventory.ts` and `e2e/support/inventory.ts` (same currency for every seeded product, plus helpers `withPrice(id, price | null)` and a mixed-currency override)
- [x] T053 Extend `src/shared/lib/cart.test.ts` then `src/shared/lib/cart.ts`: `CartLine.unitPrice: Money | null`, set by `addToLines` and by `reconcileLines` (new `priceChanged {from, to}` change), `estimateOf(lines): Money | null` in minor units (unavailable and unpriced lines excluded; mixed currencies â†’ `null`), `checkoutReadiness` reasons `priceMissing` and `mixedCurrency`, and `CheckoutInput.items[].unitPrice: Money` (widened from T030)
- [x] T054 Pass the price on add: update `src/features/catalog/hooks/useAddToCart.ts` to put `priceOf(product)` into the `CartItem`, with a test in `src/features/catalog/hooks/useAddToCart.test.tsx`; update `src/shared/store/cart.test.ts` for `unitPrice` on lines

**Checkpoint**: Lines carry a validated price; the estimate is computable.

---

## Phase 8: User Story 1 - Prices and estimated subtotal (Priority: P1) (Milestone B)

**Goal**: Complete US1 acceptance scenarios 1 and 3: unit price on each line, "Estimated
subtotal" with its note, and the subtotal in announcements.

**Independent Test**: With priced fixtures, the cart shows each unit price, the estimated subtotal
with its note, the price-changed notice after a price override, and announcements include the
subtotal.

- [x] T055 [P] [US1] Extend `src/features/cart/components/CartLineItem.test.tsx` (unit price via `formatMoney`, "Price unavailable" for `null`) and write `src/features/cart/components/CartSummary.test.tsx` ("Estimated subtotal", the note "Estimate based on current prices. The order total is confirmed when your order is placed.", the mixed-currency sentence, axe)
- [x] T056 [P] [US1] Extend `src/features/cart/hooks/useCart.test.tsx`: the announcement "Quantity of {name} set to {n}. Estimated subtotal {amount}."; the `priceChanged` notice "The price of {name} changed from {from} to {to}." once; `checkout.items` carry prices and `checkout.estimate` matches `estimateOf`
- [x] T057 [US1] Implement the price in `src/features/cart/components/CartLineItem.tsx`, create `src/features/cart/components/CartSummary.tsx` (estimate part of the "Order summary" section), and update `src/features/cart/hooks/useCart.ts` (subtotal in announcements, `priceChanged` notices, priced `CheckoutInput`). Make T055 and T056 pass

---

## Phase 9: User Story 2 - Place an order (Priority: P1) (Milestone B)

**Goal**: The review panel and the guarded, never-retried Place order: recheck, one
`POST /api/orders`, success only after a validated `201`, then clear the cart and go to the placed
screen.

**Independent Test**: From a filled, priced cart, press Place order twice quickly: exactly one
`POST /api/orders` with only `items[{productId, quantity, unitPrice}]`; land on
`/orders/placed/{id}` with Pending and an empty cart.

### Tests for User Story 2

- [x] T058 [P] [US2] Extend `src/shared/store/ui.test.ts`: `checkoutNotice` defaults to `null`; `setCheckoutNotice({ kind: 'unconfirmed' })` and `clearCheckoutNotice()`
- [x] T059 [P] [US2] Write `src/features/checkout/hooks/useCheckout.test.tsx`: `canPlace` only when readiness is `ready`, the profile has `CUSTOMER` and a `customerId`, and the phase is `idle`; two synchronous `placeOrder()` calls send one request (latch); a recheck returning `changed` or `blocked` sends nothing and sets "Your cart changed. Check it and place your order again."; on `201` the cart is cleared, `ORDERS_QUERY_ROOT` invalidated, and navigation goes to `/orders/placed/{id}` with state `{ justPlaced: true, currency }`; no success effect before the answer; the mutation has `retry: 0` (one request on `500`); unmounting while placing aborts the request and sets `checkoutNotice` `unconfirmed`
- [x] T060 [P] [US2] Write `src/features/checkout/components/CheckoutPanel.test.tsx`: section "Order summary" lists "{quantity} Ã— {name}", shows the estimate (via the cart's `CheckoutInput`), "What happens next" copy, "Place order"; busy state "Placing orderâ€¦" with `aria-busy` and disabled; Enter and double-click send one request; each blocked reason sentence linked with `aria-describedby` (unavailable, unknown, priceMissing, mixedCurrency, not a customer for an administrator); axe in ready, busy and each blocked state

### Implementation for User Story 2

- [x] T061 [P] [US2] Add `checkoutNotice: { kind: 'unconfirmed' } | null`, `setCheckoutNotice` and `clearCheckoutNotice` to `src/shared/store/ui.ts`; document in `src/shared/store/README.md`. Make T058 pass
- [x] T062 [US2] Create `src/features/checkout/hooks/useCheckout.ts` per R7, R12 and the data-model state machine: a `useRef` latch set before any `await`; `checking` via `cart.recheck()`; `useMutation({ retry: 0 })` calling `placeOrder(items, { signal })` with its own `AbortController`; success effects (`clearCart`, invalidate `ORDERS_QUERY_ROOT`, clear `checkoutNotice`, navigate); failures stored as `CheckoutFailure` via `checkoutFailureOf` (stubbed to `server` until T068) with the cart untouched; abort on unmount while placing and set `checkoutNotice`. Make T059 pass
- [x] T063 (As built: the review list and the estimate render in the cart's `CartSummary`, and `CheckoutPanel` renders what happens next, Place order, the blocked sentence and failures; `CartPage` wraps both in the "Order summary" section, so the estimate is shown once.) [US2] Create `src/features/checkout/components/CheckoutPanel.tsx` (render only) per contracts/ui.md "Summary / review": the review list, the estimate from the input, "What happens next", the primary `Button` "Place order" with busy text and `aria-busy`, and the blocked sentence; export `CheckoutPanel` from `src/features/checkout/index.ts`. Make T060 pass
- [x] T064 [US2] Compose `/cart` in `src/app/routes.tsx` as `CartPage` with `renderCheckout={(cart) => <CheckoutPanel cart={cart} />}` (both lazy, in one `lazy` resolver), and show the `checkoutNotice` on the cart page through a dismissible `Alert` in `src/features/cart/components/CartNotices.tsx` (copy from contracts/ui.md, link "Check Orders"; dismiss calls `clearCheckoutNotice`); extend `src/app/routes.test.tsx` and `src/features/cart/CartPage.test.tsx`
- [x] T065 [US2] Update `src/features/checkout/OrderPlacedPage.tsx` and its test to format the total with `formatMoney` when `currency` is in the navigation state and `formatAmount` otherwise (A-16)

**Checkpoint**: An order can be placed end to end against MSW.

---

## Phase 10: User Story 4 - Clear, safe failure handling (Priority: P2) (Milestone B)

**Goal**: Every placement failure maps to its own plain message, keeps the cart, and shows a
reference when present; `401` goes through the central handler and the cart survives re-sign-in.

**Independent Test**: For each MSW scenario (400, 401, 403, 404, 413, 429, 503, 500, invalid
201, network error, timeout), press Place order and see the message, the unchanged cart and the
button state from R8.

### Tests for User Story 4

- [x] T066 [P] [US4] Write `src/features/checkout/lib/checkoutFailure.test.ts`: every row of the R8 table (`400`/`413` â†’ `rejected`, `401` â†’ `'unauthorized'`, `403` â†’ `notAllowed`, `404` â†’ `accountNotReady`, `429` â†’ `busy`, `502`/`503`/`504` â†’ `unavailable`, other statuses â†’ `server`, `timeout`/`network`/`aborted`/`invalidResponse` â†’ `unconfirmed`, a non-`ApiError` â†’ `unconfirmed`), and `requestId` carried when present
- [x] T067 [P] [US4] Write `src/features/checkout/components/CheckoutError.test.tsx` and extend `src/features/checkout/components/CheckoutPanel.test.tsx` with one test per failure kind (e.g. `should_keep_the_cart_and_explain_when_the_account_is_not_ready`): the exact copy, `role="alert"`, "Reference: {id}" when present, no status code or backend text in the DOM, cart lines unchanged (SC-003), button enabled again except `notAllowed` (disabled) and `unconfirmed` (enabled only after "I've checked Orders"), the "Check Orders" link, focus stays on the button, axe
- [x] T068 [P] [US4] Extend `src/features/checkout/hooks/useCheckout.test.tsx`: a `401` invokes `handleUnauthorized`, shows no local failure and leaves the cart; with T013's wiring, signing in again as the same customer restores the same cart (US4 scenario 2); a timeout after 20 s (fake timers) gives `unconfirmed` and exactly one request; an invalid `201` logs only the path and issue count (spy on the logger; no order id, names or quantities)

### Implementation for User Story 4

- [x] T069 [US4] Create `src/features/checkout/lib/checkoutFailure.ts` (`CheckoutFailure` type and `checkoutFailureOf(error: unknown): CheckoutFailure | 'unauthorized'`) and use it in `src/features/checkout/hooks/useCheckout.ts`, replacing the T062 stub; implement `acknowledgeUnconfirmed`. Make T066 and T068 pass
- [x] T070 [US4] Create `src/features/checkout/components/CheckoutError.tsx` (render only: `Alert` tone `danger`, copy per kind from contracts/ui.md, "Reference: {id}", the "Check Orders" link and "I've checked Orders" button for `unconfirmed`) and render it in `src/features/checkout/components/CheckoutPanel.tsx`. Make T067 pass

**Checkpoint**: All four stories are complete.

---

## Phase 11: Polish for Milestone B

- [x] T071 Write `e2e/checkout.spec.ts` with `page.route` mocks (`e2e/support/orders.ts` extended to answer `201` and failures): sign in, add a product, change its quantity, double-click Place order, assert exactly one `POST /api/orders` whose body holds only `items[{productId, quantity, unitPrice}]`, land on "Order placed" with Pending, see the badge change to Confirmed and polling stop; a sold-out item blocks Place order; a `500` keeps the cart; reloading the placed page sends no new order; axe on the review panel, a failure and the placed screen
- [x] T072 [P] Update `README.md` (feature list: checkout and placed screen), `src/features/README.md` (`checkout` surface), and `docs/api-assumptions.md` (A-04 resolved, A-13 note on the client-sent price kept as a platform risk)
- [x] T073 [P] Verify the bundle budgets in the `npm run build` output: initial â‰¤ 200 kB gzipped, the cart chunk and the checkout chunks â‰¤ 100 kB each; if a budget is exceeded, split the lazy imports in `src/app/routes.tsx`
- [ ] T074 (Automated part done 2026-12-02: `npm run check` and `npm run e2e` green, 27/27. Open: the manual walk needs the Inventory container rebuilt with US-05, since the running image serves no `price`, plus the screenshots.) Run `npm run check` and `npm run e2e`; walk quickstart.md "Manual: milestone B" steps 1â€“7 against the gateway, including SC-008 (`ana@example.com` places an order and sees "Order placed" with Pending); take screenshots of the review panel, each failure, the administrator state and the placed screen for the PR
- [x] T075 Show the list price on the Shop card and the product page (follow-up asked during the manual walk; supersedes US-02 FR-006 now that A-04 is resolved): `src/features/catalog/components/ProductPrice.tsx` reads it through `priceOf`, shows the formatted price or "Price unavailable" (the cart's wording), with skeleton rows on both loading states; price sorts stay out of scope

---

## Dependencies & Execution Order

### Phase dependencies

| Phase               | Depends on                                     | Milestone |
| ------------------- | ---------------------------------------------- | --------- |
| 1 Setup             | â€“                                            | A         |
| 2 Foundational      | 1                                              | A         |
| 3 US1 cart page     | 2                                              | A         |
| 4 US3 revalidation  | 3 (extends `useCart`, `CartLineItem`, page)    | A         |
| 5 US2 placed screen | 2 only (independent of 3â€“4)                  | A         |
| 6 Polish A          | 3, 4, 5                                        | A         |
| 7 Price foundation  | 6 **and** the Inventory price being documented | B         |
| 8 US1 prices        | 7                                              | B         |
| 9 US2 place order   | 7, 8 (`CheckoutInput` with prices), 4, 5       | B         |
| 10 US4 failures     | 9                                              | B         |
| 11 Polish B         | 8, 9, 10                                       | B         |

### Story dependencies

- **US1** (P1): needs only Foundational. Its price part (Phase 8) needs Phase 7.
- **US3** (P2): builds on the US1 page and hook; delivered right after US1 in milestone A because
  it needs no price, while US2's placing half is blocked.
- **US2** (P1): the placed screen (Phase 5) needs only Foundational and can run in parallel with
  Phases 3â€“4. Placing (Phase 9) needs the price, the US1 estimate and US3's `recheck`.
- **US4** (P2): extends US2's checkout hook and panel.

### Within each phase

Tests first (fail), then pure `shared/lib` code, then the store, then hooks, then components, then
routes. Run `npm run check` after every task.

## Parallel Opportunities

- **Phase 2**: T003, T004, T005, T007, T008, T009, T010, T011, T012 touch different files and can
  run together; T006 follows T003â€“T005; T013 follows T011 and T012; T014 follows T013.
- **Phases 3â€“4 vs. Phase 5**: after Phase 2, one developer can take the cart (T015â€“T035) while
  another takes the placed screen (T036â€“T041).
- **Phase 7**: T049/T050 (money) and T052 (fixtures) run in parallel with T051 (schema).

### Parallel example: User Story 1 (Phase 3)

```text
Together: T015 useCart.test.tsx Â· T016 CartLineItem.test.tsx Â· T017 CartPage.test.tsx Â· T018 cartKeys.ts
Then together: T019 useCart.ts Â· T020 CartLineItem.tsx Â· T021 CartEmpty.tsx
Then: T022 CartPage.tsx â†’ T023 routes.test.tsx
```

### Parallel example: User Story 3 (Phase 4)

```text
Together: T024 cart.test.ts Â· T025 inventory handlers Â· T026 useCartStock.test.tsx Â· T027 useCart.test.tsx Â· T028 component tests
Then: T029 â†’ T030 â†’ T031 (shared/lib, store) Â· T032 useCartStock.ts
Then: T033 useCart.ts Â· T034 CartNotices.tsx (parallel) â†’ T035 page and line wiring
```

### Parallel example: User Story 2 (Phases 5 and 9)

```text
Phase 5 together: T036 usePlacedOrder.test.tsx Â· T037 OrderPlacedPage.test.tsx Â· T038 checkoutKeys.ts
Phase 9 together: T058 ui.test.ts Â· T059 useCheckout.test.tsx Â· T060 CheckoutPanel.test.tsx Â· T061 ui.ts
```

### Parallel example: User Story 4 (Phase 10)

```text
Together: T066 checkoutFailure.test.ts Â· T067 CheckoutError tests Â· T068 useCheckout failure tests
Then: T069 checkoutFailure.ts â†’ T070 CheckoutError.tsx
```

## Implementation Strategy

### MVP first (milestone A, US1 only)

1. Phases 1 and 2.
2. Phase 3 (US1 without prices). **Stop and validate**: the real cart page replaces the
   placeholder that every "Add to cart" leads to.

### Incremental delivery

1. Milestone A: US1 â†’ US3 â†’ placed screen â†’ Polish A. Merge as its own PR
   (`feat(US-03): cart page and stock revalidation`) if the Inventory price is late; the US-03
   story stays open.
2. Wait for `ecommerce-inventory` to document the price (FR-022). Do not invent one.
3. Milestone B: price foundation â†’ US1 prices â†’ US2 place order â†’ US4 failures â†’ Polish B, the
   acceptance run (SC-008), and the final PR.

## Notes

- `[P]` tasks touch different files and depend on no unfinished task.
- Never retry or optimistically apply `POST /api/orders`; success only after a validated `201`.
- Never show raw status codes or backend text; never put cart contents or order ids in logs.
- Commit after each task or logical group, with the gate green.
