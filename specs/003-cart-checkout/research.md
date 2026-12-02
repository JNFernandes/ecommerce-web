# Research: US-03 Cart and Checkout

Phase 0 decisions for [plan.md](plan.md). Every contract fact cited here is recorded in
[docs/api-assumptions.md](../../docs/api-assumptions.md) ("Verified Orders facts (US-03)", A-02,
A-04 to A-06, A-08, A-13 to A-16).

## R1. Delivery around the missing price contract

**Decision**: Build the story in two milestones on `feature/US-03-cart-checkout`.

- **Milestone A (buildable now)**: the real cart page (lines, SKU, quantities, Remove, empty
  state), stock revalidation with clamping and "No longer available", the four states, the
  session/cart ownership change (R11), the Orders `placeOrder` and `getOrder` API functions with
  their contract tests (Orders is documented today), the polling helper, and the placed screen
  (it needs no catalog price). The checkout panel is **not rendered** in milestone A, and the cart
  shows no price or estimate.
- **Milestone B (blocked)**: starts when `ecommerce-inventory` merges and documents a product
  price and currency. It adds the price to the product schema, cart lines, the estimate, the
  review panel and "Place order", plus the checkout e2e test and the acceptance run.

If the Inventory story is late, milestone A can be merged as its own PR (`feat(US-03): cart page
and stock revalidation`) with the US-03 story still open. The `features/cart` placeholder is
removed in milestone A.

**Rationale**: The spec's decision (FR-022) forbids inventing a price, and `POST /orders` needs
`unitPrice > 0`. Everything not depending on a price is useful on its own: it replaces the US-02
placeholder that every "Add to cart" leads to.

**Alternatives considered**: Waiting with the whole story (wastes the independent half). A
temporary client price table (rejected by the user in the spec clarification).

## R2. The price the web expects from Inventory

**Decision**: The web consumes **only what the Inventory README documents**. The shape the web
asks for is written in [contracts/inventory-price.md](contracts/inventory-price.md) as a request
to the Inventory story, not as a fact: a unit price as a JSON number above 0 (as Orders takes
`unitPrice`) and an ISO 4217 currency code, on both `GET /products` and `GET /products/{id}`.
Whatever names Inventory documents, one adapter in `shared/api/services/inventory.ts`
(`priceOf(product): Money | null`) maps them to the web's `Money` type, so nothing else changes if
the names differ from the request. Until then, `productSchema` stays exactly as it is and no code
reads a price.

A product whose price is missing, not finite, not above 0, or whose currency `Intl.NumberFormat`
does not support gets `price: null`. It shows "Price unavailable" and blocks checkout. It is not
treated as an invalid response, so one bad product cannot break the Shop.

**Rationale**: Principle V. The adapter keeps the unknown names in one place.

## R3. Money and the estimate

**Decision**: Add `Money = { amount: number; currency: string }` and the single currency
formatter `formatMoney(money)` in `shared/lib/money.ts` (`Intl.NumberFormat` in the browser
locale, `style: 'currency'`). The estimate is computed in **minor units** to avoid float drift:
`round(amount × 10^d) × quantity`, summed, then divided by `10^d`. Here `d` is the currency's
`maximumFractionDigits` from `Intl.NumberFormat(...).resolvedOptions()`. Unavailable lines and
lines without a price are left out. Lines in **different currencies** produce no estimate ("We
can't estimate a total for items in different currencies") and block checkout, because Orders
takes no currency and its total would mix them.

The order total on the placed screen is `totalAmount` from the read model, shown as is (never
recomputed). Orders documents no currency (A-06). The placed screen formats the total with the
cart's currency carried in the navigation state from the checkout. When that state is gone (after
a reload and sign-in), it shows the amount without a currency symbol (`formatAmount`, two
decimals) under the label "Total". That fallback is recorded in A-06 as A-16.

**Alternatives considered**: Floating-point sums (drift). A fixed platform currency (invented).

## R4. Cart line data

**Decision**: `CartLine` gains `unitPrice: Money | null` in milestone B (a snapshot of the
catalog price, refreshed on every add and every stock check, as `name` and `available` already
are). Milestone A changes the shape not at all. The US-02 invariant `1 ≤ quantity ≤ available`
stays true for every line in the store. A product found sold out or gone is **not** written into
the store: its "No longer available" state is derived from the latest stock check (server state
in TanStack Query), so the store never holds an out-of-range line.

**Rationale**: Keeps the US-02 justification for snapshots in the store (labels and caps without
the cache), and keeps server truth in the query cache.

## R5. Stock revalidation on open

**Decision**: `useCartStock(productIds)` in `features/cart` runs `useQueries` over
`getProduct(id)`, one query per line, under `cartKeys.stock(id)` with `staleTime: 0` and
`refetchOnMount: 'always'`. These are safe reads, retried by the client's policy. A `404` counts
as "gone" and is not retried. When a query settles with new data, a pure
`reconcileLines(lines, snapshots)` in `shared/lib/cart.ts` returns the new lines and a list of
**changes**. The kinds are `quantityLowered {from, to}`, `nameChanged` and, in milestone B,
`priceChanged {from, to}`. `useCart` applies them with one new store action
`applyStock(snapshots)` and keeps the changes as notices for this visit, each dismissible.
Reconcile runs once per `dataUpdatedAt`, so re-renders never apply twice.

Per-line availability (derived, never stored):

| State         | Rule                                                      | Shown                                               |
| ------------- | --------------------------------------------------------- | --------------------------------------------------- |
| `checking`    | no settled result yet this visit                          | line as stored; Place order waits                   |
| `available`   | stock ≥ quantity, stock > 5                               | stepper capped at stock                             |
| `low`         | 1 ≤ stock ≤ 5                                             | `StockBadge` "Only N left"                          |
| `reduced`     | stock < stored quantity (store lowered to stock)          | "Only N left" + notice "We lowered … to N"          |
| `unavailable` | stock ≤ 0, a non-whole stock below 1, or `404`            | "No longer available", Remove only, out of estimate |
| `unknown`     | the read failed (network, timeout, 5xx, invalid response) | "Availability unknown", Retry, blocks checkout      |

A stock that is not a whole number is handled with `stockStateOf` from US-02, unchanged.

**Readiness** (pure `checkoutReadiness(lines, availability, prices)`): `empty`, `checking`,
`ready`, or `blocked` with reasons (`unavailable`, `unknown`, `priceMissing`, `mixedCurrency`).
Each reason maps to one sentence under the Place order button (see [contracts/ui.md](contracts/ui.md)).

**Alternatives considered**: Reusing the catalog's queries (forbidden: the catalog feature's keys
are its own). Fetching the whole list (it covers only the first 200 products, A-12, and the cart
can hold others).

## R6. Composing the cart and the checkout without cross-feature imports

**Decision**: The `/cart` route element is composed in the app layer:
`<CartPage renderCheckout={(cart) => <CheckoutPanel cart={cart} />} />`. `CartPage` (feature
`cart`) passes a `CheckoutInput` built by `useCart`: the orderable lines with prices, the
estimate, the readiness and `recheck(): Promise<RecheckResult>`. `CheckoutPanel` (feature
`checkout`) uses it through `useCheckout`. The `CheckoutInput` type lives in `shared/lib/cart.ts`.
In milestone A the route passes no `renderCheckout`, so no panel is rendered.

**Rationale**: Principle I forbids feature-to-feature imports; app → features is allowed. A
render slot keeps one page and one route, with no shared global state for checkout readiness.

**Alternatives considered**: Putting checkout inside `features/cart` (violates the requested
split). Putting readiness in a Zustand store (duplicates server state).

## R7. Placing the order: guard, mutation, recheck, timeout

**Decision**: `useCheckout` is a small state machine, `idle → checking → placing → (navigated |
failed)`.

1. `placeOrder()` returns at once unless the phase is `idle` **and** a synchronous `useRef` latch
   is free. The latch is set before any `await`, so a double click or repeated Enter in the same
   tick cannot pass. The button is `disabled` and shows "Placing order…" in every phase except
   `idle`.
2. **Checking**: `cart.recheck()` refetches every line's stock (`queryClient.fetchQuery`,
   `staleTime: 0`) and reconciles. If anything changed or a blocker appeared, nothing is sent; the
   phase returns to `idle` with the notice "Your cart changed. Check it and place your order
   again."
3. **Placing**: a TanStack `useMutation` (`retry: 0`, explicitly, besides the app default) calls
   `placeOrder(items, { signal })`. It has its own `AbortController` and a 20 s timeout (the
   gateway waits up to 30 s for headers; Orders answers within about 3 s even with Kafka down).
4. **Success** (`201` and a valid `{ orderId }`): `clearCart()`, invalidate the `ORDERS_QUERY_ROOT`
   prefix, then navigate with `replace: false` to `/orders/placed/{orderId}` with state
   `{ justPlaced: true, currency }`.
5. **Failure**: the phase goes to `failed` with a `CheckoutFailure` (R8). The cart is untouched.
   Every kind except `unconfirmed` re-enables the button at once; `unconfirmed` re-enables it only
   after "I've checked Orders" is pressed.

Unmounting while `placing` (the customer follows a header link) aborts the request, as principle IV
requires. The outcome is then unknown, so the hook first sets
`useUiStore.checkoutNotice = { kind: 'unconfirmed' }`. The cart page shows that notice (the same
copy as the failure) on the next visit, until it is dismissed.

**No idempotency key** (A-05: undocumented, and the gateway CORS policy allows no extra header).

**Alternatives considered**: Relying on `isPending` alone (it updates after a render, so two
synchronous activations can both pass). Not aborting on unmount (breaks principle IV).

## R8. Failure mapping

**Decision**: A pure `checkoutFailureOf(error: ApiError): CheckoutFailure` in `features/checkout`.
Screens show only the copy in [contracts/ui.md](contracts/ui.md) and the `requestId` when present.

| Answer                                                      | `kind`                                                   | Cart       | Button                        |
| ----------------------------------------------------------- | -------------------------------------------------------- | ---------- | ----------------------------- |
| `400`, `413`                                                | `rejected`                                               | kept       | enabled                       |
| `401`                                                       | central handler (`handleUnauthorized`); no local message | kept (R11) | —                             |
| `403`                                                       | `notAllowed`                                             | kept       | disabled (not a customer)     |
| `404`                                                       | `accountNotReady`                                        | kept       | enabled                       |
| `429`                                                       | `busy`                                                   | kept       | enabled                       |
| `502`, `503`, `504`                                         | `unavailable`                                            | kept       | enabled                       |
| other `5xx`, other statuses                                 | `server`                                                 | kept       | enabled                       |
| timeout, network failure, abort, `2xx` with an invalid body | `unconfirmed`                                            | kept       | enabled after acknowledgement |

A `2xx` with an invalid body is `unconfirmed`, not `server`: the order may exist. It is reported
through the logger with the path and the issue count only. A-14 means the `400` messages cannot be
tied to a line, so `rejected` is a cart-level message.

## R9. The placed screen and the order read

**Decision**: Route `/orders/placed/:orderId`, inside `RequireSession`, lazy-loaded from
`features/checkout/pages`. It never places anything (SC-005). `usePlacedOrder(orderId)` runs
`getOrder(orderId)`: the GraphQL `order(orderId)` query with variables, selecting
`orderId status totalAmount placedAt`. The key is `checkoutKeys.placedOrder(id)` =
`['orders', 'placed', id]`, under the shared root `ORDERS_QUERY_ROOT = ['orders']` exported by
`shared/api/services/orders.ts`, so invalidating the root also reaches the US-04 orders feature.

- An `orderId` that is not a UUID shows the not-found state without a request.
- `null` (not projected yet) is the `recording` state: the order id, plus "Pending" with the badge
  only when `justPlaced` is in the navigation state ("We're recording your order."), and no total.
  It keeps polling (R10). After 60 s of `null` it shows `notFound`: "We can't find this order yet.
  It may take a little longer to appear under Orders." with links to Orders and the shop.
- An order shows its status badge, the total (R3), and the FR-018 explanation. CONFIRMED and
  CANCELLED keep the same layout; only the badge changes, and the change is announced politely
  ("Order status: Confirmed"). The cancellation reason and the timeline are US-04.
- An error shows the error state with Retry and the request id.

## R10. Polling while PENDING (constitution IV, ADR 0005)

**Decision**: A pure `pendingPollDelay(attempt: number): number` in `shared/lib/polling.ts`
(reused by US-04). It returns 3 s for the first 10 polls (about 30 s), then 6 s, 12 s, and 15 s
from then on. `usePlacedOrder` sets `refetchInterval` to a function that returns the delay while
the order is `null` (within the 60 s window) or `PENDING`, and `false` otherwise. The attempt
counter resets when the status changes. TanStack's defaults give the rest:
`refetchIntervalInBackground: false` pauses polling while the tab is hidden, and
`refetchOnWindowFocus: true` (app default) resumes it on focus. Polls are safe GraphQL reads.

## R11. The cart across sign-in and session ends

**Decision**: Change US-02's "clear the cart on every session end" as follows.

- `onSessionEnd` listeners receive the `EndReason` (`finishEnd(epoch, reason)`; `endSession`
  passes it through). The app clears the cart on `signedOut` only. The query cache is still
  cleared for every reason.
- The cart store gains `owner: string | null`, the `userId` of the session that last used it. A
  new `onSessionStart(profile)` listener (added to the session store next to `onSessionEnd`) calls
  `cart.claim(profile.userId)`. If the owner is `null` (a visitor's cart) or the same user, the
  cart is kept and claimed. If it is another user, the cart is cleared first.
- A `401` or an expiry mid-checkout therefore sends the customer to sign in with
  `returnTo=/cart`. When the same customer signs in again, the cart is exactly as before.

**Rationale**: Spec FR-001, User Story 4 scenario 2 and the edge cases, while a different person
on a shared device never sees someone else's cart. Nothing touches browser storage; the cart
stays memory-only.

## R12. Who may place an order

**Decision**: `useCheckout` reads `useSession()`. Place order is enabled only for a profile with
`hasRole(profile, 'CUSTOMER')` **and** a `customerId`, mirroring Orders' access rule. Otherwise
the panel shows "This account can't place orders. Sign in with a customer account to order."
(the same copy as a `403`, which can still happen when roles changed since the token was issued).
This is a UI convenience; Orders enforces the rule.

## R13. Response validation

**Decision**: In `shared/api/services/orders.ts`:

- `placeOrderResponseSchema = z.object({ orderId: z.uuid() })`. Extra fields are ignored.
- `placedOrderSchema = z.object({ order: z.object({ orderId: z.string().min(1), status:
z.string().min(1), totalAmount: z.number().nullable(), placedAt: z.string().nullable() })
.nullable() })`. `status` stays a string so unknown values reach `StatusBadge`'s neutral
  fallback (principle V); `totalAmount: null` hides the total ("Total not available yet").
- `placeOrder` sends exactly `{ items: [{ productId, quantity, unitPrice }] }`. The contract test
  asserts there is no `customerId` and no other key.

## R14. Layout

**Decision**: One column below `lg`. From `lg`, a three-column grid: the lines span two columns
and the summary/review panel sits in the third, not sticky. Line items are an `ol` of
`article`s. At 360 px each line stacks the plate, then the text, then a row with the stepper and
Remove (44×44 px targets). The panel follows the list in DOM order, so the reading and tab order
is the same at every width.

## R15. Announcements and focus

**Decision**: One polite live region per page, owned by the page and fed by the view model's
`announcement` string. Cart examples: "Quantity of Product A set to 3. Estimated subtotal €59.97."
and "Product A removed. Your cart is empty." Clamp and price notices are announced once, when
they appear. After Remove, focus moves to the next line's Remove button, or the previous one's,
or the empty state's heading. Placing failures render in an `Alert` with `role="alert"`; the
button keeps focus. Success moves focus to the placed screen's `h1` (existing route focus).

## R16. Tests

**Decision**:

- **MSW** `src/shared/test/handlers/orders.ts`: `placeOrder` scenarios (`201`, `400` with the
  documented body, `401`, `403`, `404`, `429`, `503`, `500`, an invalid `201` body, a network
  error, a never-answering request for the timeout via fake timers) and `order` GraphQL scenarios
  (`PENDING`, `CONFIRMED`, `CANCELLED`, unknown status, `null`, `BAD_USER_INPUT`, `UNAUTHENTICATED`).
  Inventory handlers gain per-test stock overrides (lowered, `0`, `404`) and, in milestone B,
  prices.
- **Contract test** `orders.contract.test.ts`: the request body and path from the README example,
  and the `201` and `order` responses from the README examples, through the real schemas.
- **Unit**: `reconcileLines`, `checkoutReadiness`, `estimateOf` (minor units, mixed currencies),
  `formatMoney`, `pendingPollDelay`, `checkoutFailureOf`, cart ownership.
- **Hooks**: `useCart` (clamp, gone, unknown, notices once), `useCheckout` (double-submit,
  recheck stops on change, cart kept on each failure, cleared on success, no retry, abort on
  unmount sets the notice), `usePlacedOrder` (polling stops on CONFIRMED, `null` window, fake
  timers).
- **Components with axe**: cart (lines, low, reduced, unavailable, unknown), empty cart, review
  panel (ready and each blocked reason), each failure, the placed screen (recording, pending,
  confirmed, cancelled, unknown status, not found, error).
- **e2e** `e2e/checkout.spec.ts` (milestone B), with `page.route` mocks: sign in, add a product,
  change its quantity, place the order, see "Order placed" with Pending. The test also asserts
  exactly one `POST /api/orders`. It checks a sold-out item blocks checkout and a `500` keeps the
  cart. Milestone A adds `e2e/cart.spec.ts` (cart and revalidation, no ordering).
