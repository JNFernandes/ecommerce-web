# Feature Specification: Cart and Checkout (US-03)

**Feature Branch**: `feature/US-03-cart-checkout`

**Created**: 2026-12-01

**Status**: Draft

**Input**: User description: "US-03 Cart and checkout. A signed-in customer reviews their cart,
changes quantities, and places an order. The order starts PENDING because payment and stock are
confirmed asynchronously, and the UI says so honestly." (full request in the `/speckit-specify`
invocation of 2026-12-01; requirements 1–10, non-goals, constraints and acceptance are carried
into the sections below.)

## Contract findings that shape this feature

Read on 2026-12-01 from `ecommerce-orders/README.md`, `ecommerce-orders/docs/us-01-place-order.md`,
`ecommerce-infra/README.md` (gateway, access rules, CORS, middlewares) and
`ecommerce-inventory/README.md`. These facts are recorded in `docs/api-assumptions.md`.

1. **Placing an order** is one documented request: the customer sends only the list of items,
   each with a product reference, a whole quantity above 0 and a **unit price above 0**. The
   customer is taken from the access token; sending a customer id is rejected. There is **no
   shipping, address, payment or coupon field**, so none appears in the UI.
2. **The success answer carries only the new order's id**: no status, no total, no items. The
   README documents that every placed order starts `PENDING`. The order's total and live status
   exist only in the Orders read model, which is eventually consistent (a just-placed order may
   briefly be "not found").
3. **Orders never checks stock or product existence when the order is placed.** Stock is reserved
   asynchronously; if it is rejected, the order later becomes `CANCELLED` with a reason. So
   "out of stock" and "unknown product" are never an immediate answer to placing an order: the
   only up-front guard is the cart's own stock check.
4. **Documented failures** of placing an order: invalid input (`400`, a list of messages), unknown
   customer (`404`: the customer's account has not reached Orders yet, "retry later"), no or bad
   token (`401`), a valid token without the customer role, for example an administrator (`403`),
   Orders cannot verify tokens yet (`503`, retry later), gateway rate limit (`429`) and server
   errors (`5xx`). Requests reach the gateway under `/api/orders`.
5. **No idempotency key is documented**, and the gateway's CORS policy only allows the
   `Authorization` and `Content-Type` request headers, so the app cannot send one. Double
   submission is prevented by the app alone (existing assumption A-05).
6. **Product prices do not exist in any documented source.** Inventory products have only an id
   (shown as the SKU), a name and an available quantity (existing assumption A-04), and no
   currency is documented for any amount (A-06). Decision: Inventory documents a price and
   currency first (FR-022).
7. Orders documents no request id header (A-02); a request id is shown only when a response
   carries one.

## User Scenarios & Testing _(mandatory)_

### User Story 1 - Review and adjust the cart (Priority: P1)

A shopper opens their cart from the header and sees every product they added: its picture
placeholder, name, SKU, unit price, quantity and a remove action, plus a clearly labelled
estimated subtotal. They raise or lower quantities (never above the known stock) and remove
products. Every change is announced to assistive technology. An empty cart says so and points
back to the shop.

**Why this priority**: Without a working cart nothing can be ordered; it also replaces the US-02
placeholder that every "Add to cart" currently leads to.

**Independent Test**: Add two products from the shop, open the cart, change a quantity, remove a
product and empty the cart; no order request is involved.

**Acceptance Scenarios**:

1. **Given** a signed-in customer with two products in the cart, **When** they open the cart,
   **Then** each line shows the product placeholder, name, SKU, unit price, a quantity control
   with labelled decrease and increase buttons, and a Remove action, and the page shows an
   "Estimated subtotal" with a note that the final total is confirmed by the order.
2. **Given** a line whose quantity equals the known stock, **When** the customer looks at the
   increase button, **Then** it is disabled and typing a larger number is clamped to the stock.
3. **Given** the customer changes a quantity, **When** the change is applied, **Then** a polite
   announcement states the product, the new quantity and the new estimated subtotal.
4. **Given** the customer removes the last product, **When** the cart becomes empty, **Then** the
   page shows "Your cart is empty" with a link to the shop and the header count reads 0.
5. **Given** a signed-out visitor with products in the cart, **When** they follow the header cart
   link, **Then** they are sent to sign in and, after signing in, return to the cart with the
   same products and quantities.

---

### User Story 2 - Place an order and see it placed honestly (Priority: P1)

From the cart, the customer reviews what they are about to order (items, estimated subtotal and
what happens next) and presses "Place order". The button shows progress and cannot be pressed
again while the request is in flight. Only once the platform confirms the order was accepted do
they see the "Order placed" screen: the order id, the status "Pending" with its badge, the total
(see FR-022/FR-023), and the explanation "We are confirming payment and stock. This usually
takes a few seconds. You can follow it under Orders.", with links to Orders and to continue
shopping. The cart is then empty.

**Why this priority**: This is the purpose of the story and the platform's core transaction.

**Independent Test**: With the order endpoint answering success, place an order from a filled
cart and verify the placed screen, the empty cart, and that exactly one order request was sent.

**Acceptance Scenarios**:

1. **Given** a cart with valid items, **When** the customer presses "Place order", **Then** the
   button becomes disabled with a visible "Placing order…" progress state, and pressing it again,
   pressing Enter again or double-clicking sends no second request.
2. **Given** the platform accepts the order, **When** the answer arrives, **Then** the customer
   lands on the "Order placed" screen for that order id, the status reads "Pending" with the
   pending badge, the honest explanation text is shown, and the cart is empty.
3. **Given** the platform has not answered yet, **When** the customer waits, **Then** no success
   message, placed screen or cleared cart appears before the answer.
4. **Given** the "Order placed" screen is showing, **When** the customer reloads the page or
   navigates back and forward, **Then** no new order is placed (the screen only ever reads the
   order, it never places one).
5. **Given** the "Order placed" screen, **When** the customer follows "Orders", **Then** they reach
   the Orders page (a placeholder until US-04), and "Continue shopping" goes to the shop.

---

### User Story 3 - Stock revalidation before ordering (Priority: P2)

When the cart opens, and again just before an order is placed, the app re-checks the current
stock of every product in the cart. A product with less stock than the cart holds is marked
"Only N left" and its quantity is lowered to what is available with a visible notice; a product
that is sold out or no longer exists is marked "No longer available" with a Remove action, and
"Place order" stays blocked, with the reason stated, until it is removed.

**Why this priority**: Orders does not check stock when an order is placed; an order for
unavailable stock is cancelled moments later. Catching it in the cart is the only way to spare
the customer that experience.

**Independent Test**: Put products in the cart, make the catalog answer lower stock for one and
"not found" or zero for another, open the cart, and verify the clamp notice, the blocked checkout
and the recovery after removal.

**Acceptance Scenarios**:

1. **Given** the cart holds 5 of a product whose stock is now 2, **When** the cart opens,
   **Then** the line shows "Only 2 left", its quantity becomes 2, and a notice says the quantity
   was lowered because of stock (also announced politely).
2. **Given** a product in the cart now has 0 stock or no longer exists, **When** the cart opens,
   **Then** the line is marked "No longer available" with a Remove action, its quantity control
   is unavailable, it is left out of the estimated subtotal, and "Place order" is disabled with
   the reason "Remove the items that are no longer available to place your order".
3. **Given** the blocked state above, **When** the customer removes the unavailable product,
   **Then** "Place order" becomes available again.
4. **Given** the stock check is still running, **When** the cart is displayed, **Then** quantities
   remain visible, "Place order" waits for the check to finish, and a loading indication appears
   only if the check takes longer than 300 ms.
5. **Given** the stock check fails (network or server), **When** the cart is displayed, **Then**
   the cart is still shown with "Availability unknown" on its lines, a retry action, and "Place
   order" blocked until a check succeeds.
6. **Given** stock changed between opening the cart and pressing "Place order", **When** the
   customer presses it, **Then** the pre-order check finds the change, no order is sent, and the
   cart shows the affected lines as in scenarios 1–2.

---

### User Story 4 - Clear, safe failure handling (Priority: P2)

When placing an order fails, the customer gets a plain message that says what happened and what
to do next, the cart stays exactly as it was, and a reference (request id) is shown when one is
available. No raw status codes or backend messages are ever shown.

**Why this priority**: Failures in a money flow erode trust fastest; an ambiguous failure must
never lead to a duplicate order.

**Independent Test**: For each failure (invalid input, unknown customer, signed out, not allowed,
timeout, network failure, service unavailable, rate limited, server error, malformed success
answer), place an order and verify the message, the kept cart and the re-enabled button.

**Acceptance Scenarios**:

1. **Given** the platform rejects the order as invalid, **When** the answer arrives, **Then** the
   cart is kept and the message reads "We couldn't place this order because some items in your
   cart weren't accepted. Check the quantities and try again." with the affected lines marked
   where the answer allows it.
2. **Given** the customer's session is no longer valid, **When** the order is refused for that
   reason, **Then** the app's central sign-in handling takes over, and after signing in again as
   the same customer they return to the cart with its contents intact; no order was placed.
3. **Given** the signed-in account is not allowed to place orders (for example an administrator),
   **When** the order is refused, **Then** the message reads "This account can't place orders.
   Sign in with a customer account to order." and the cart is kept. Administrators see this
   before submitting too, with "Place order" disabled.
4. **Given** the customer's account is still being set up on the order side (unknown customer),
   **When** the order is refused, **Then** the message reads "Your account is still being set up.
   Please try again in a minute." and the cart is kept.
5. **Given** the request times out or the connection fails, **When** no answer was received,
   **Then** the message reads "We couldn't confirm whether your order was placed. Check Orders
   before trying again so you don't order twice." with a link to Orders, the cart is kept, and
   "Place order" is available again only after the customer acknowledges the message.
6. **Given** the service is temporarily unavailable, rate-limited or answers with a server error,
   **When** the answer arrives, **Then** the message says the order was not placed and to try
   again shortly, and the cart is kept.
7. **Given** the platform answers success with a malformed body, **When** it arrives, **Then** it
   is treated as "could not confirm" (scenario 5), the cart is kept and the problem is reported
   without personal data.

---

### Edge Cases

- **Same product added twice**: the cart already merges lines per product; the order sends one
  item per product.
- **Quantity typed as 0, a negative, a decimal or text**: clamped to the allowed range (0 is not
  a quantity; removal is explicit).
- **Very long product names or SKUs**: wrap without breaking the layout at 360 px.
- **Stock goes up**: the cap rises to the new known stock; quantities are never raised
  automatically.
- **Product data changed** (name): the cart shows the latest name from the stock check.
- **Session ends** (sign-out or a different account signing in): the cart is cleared, as today.
  A session that expired or was refused mid-checkout does not clear the cart before the same
  customer signs in again.
- **Page reload**: the session and the cart are memory only, so a reload empties the cart and
  ends the session (documented non-goal); on the placed screen, a reload after signing in again
  still shows the order by its id and never places another one.
- **Unknown order status** on the placed screen: shown with the neutral "Unknown" badge.
- **Placed order not yet visible in the read model**: the placed screen still shows the order id
  and "Pending" from the accepted placement; see FR-023.
- **Navigating away while the order request is in flight**: the request is not resent; if the
  answer is lost, the customer is told to check Orders on return (no silent duplicate).
- **Cart with many lines** (e.g. 30): the page stays usable and the summary stays reachable.

## Requirements _(mandatory)_

### Functional Requirements

**Cart**

- **FR-001**: The cart page MUST be reached from the header cart link (replacing the US-02
  placeholder) and requires a signed-in session; a signed-out visitor is sent to sign in and
  returned to the cart afterwards with its contents unchanged.
- **FR-002**: Each cart line MUST show the product placeholder image, the product name, the SKU,
  the unit price, a quantity control with labelled decrease and increase buttons bounded by
  `1` and the known stock, and a Remove action.
- **FR-003**: The cart MUST show a summary labelled "Estimated subtotal", computed from the unit
  prices and quantities of the available lines only, with the note that the final total comes
  from the placed order. The app MUST NOT present this figure as the order total.
- **FR-004**: Quantity changes, removals, clamps and the new estimated subtotal MUST be announced
  through a polite live region; focus MUST stay predictable after a removal (moves to the next
  line, or to the empty state's heading).
- **FR-005**: An empty cart MUST show "Your cart is empty" with a link to the shop.

**Revalidation**

- **FR-006**: When the cart opens, the app MUST re-read the current stock of every product in the
  cart, and MUST do so again immediately before sending an order.
- **FR-007**: A line whose quantity exceeds the new stock MUST be lowered to that stock, show
  "Only N left", and show a visible notice that the quantity was lowered.
- **FR-008**: A line whose product is sold out or no longer exists MUST show "No longer
  available" with a Remove action, be excluded from the estimated subtotal, and block "Place
  order" with a stated reason until removed.
- **FR-009**: Until a stock check has succeeded, "Place order" MUST be blocked; a failed check
  MUST offer a retry and show "Availability unknown" on the lines.

**Checkout**

- **FR-010**: The cart page MUST include a review section listing the items to be ordered, the
  estimated subtotal, and what happens next ("Payment and stock are confirmed after you place the
  order. This usually takes a few seconds."), followed by a primary "Place order" button.
- **FR-011**: "Place order" MUST be disabled for administrators (who cannot place orders) with a
  visible explanation, and for carts that are empty, unchecked, or contain unavailable lines.
- **FR-012**: Placing an order MUST send only the documented fields (each item's product
  reference, quantity and unit price; no customer id, address, payment or coupon).
- **FR-013**: While the order request is in flight, the button MUST be disabled and show
  progress, and any further activation (click, double-click, keyboard) MUST NOT send another
  request.
- **FR-014**: The order request MUST NOT be retried automatically, and MUST have a timeout.
- **FR-015**: Success MUST be shown only after the platform's success answer has been received
  and validated. Only then is the cart cleared and the customer taken to the placed screen; the
  app MUST also mark any cached order lists as stale.
- **FR-016**: On any failure the cart MUST be kept unchanged (no quantities lost).

**Order placed screen**

- **FR-017**: The placed screen MUST live at its own address that contains the order id (for
  example `/orders/placed/{orderId}`) and MUST only read, never place, an order.
- **FR-018**: It MUST show the heading "Order placed", the order id, the status with the status
  badge (colour + icon + word), the total (per FR-022/FR-023), the text "We are confirming payment
  and stock. This usually takes a few seconds. You can follow it under Orders.", a link to Orders
  and a "Continue shopping" link to the shop.
- **FR-019**: The placed screen MUST have loading (after 300 ms), not-yet-visible, error and
  success states.

**Errors**

- **FR-020**: Each failure category in User Story 4 MUST map to its own plain, actionable message;
  raw status codes and backend text MUST NOT be shown. A request id MUST be shown as a reference
  when the answer carries one.
- **FR-021**: A session failure while placing the order MUST go through the app's central
  sign-in handling, never handled locally by the checkout.

**Prices and totals (contract gap)**

- **FR-022**: The unit price (and its currency) shown in the cart, used for the estimated
  subtotal and sent with the order MUST come from the product catalog, once Inventory documents a
  price and currency on its products (decision 2026-12-01: prerequisite story in
  `ecommerce-inventory`). The app MUST NOT invent, hard-code or let the customer edit a price.
  Until that contract exists, checkout cannot be built or demonstrated (see Dependencies).
- **FR-023**: The placed screen MUST read the order by its id from the platform and show the
  platform's total and status (decision 2026-12-01). While the order is not yet visible there, it
  shows the order id and "Pending" (what the placement guarantees) and keeps checking, without
  showing a total. While the status is `PENDING`, the screen checks again every 3 seconds, backing
  off up to 15 seconds. It stops when the status changes, pauses while the tab is hidden and resumes
  on focus. A change to Confirmed or Cancelled updates the badge and is announced politely. The
  detailed tracking view (cancellation reason, timeline, history) stays in US-04.

**Cross-cutting**

- **FR-024**: Every screen in this story MUST meet WCAG 2.2 AA, be fully keyboard operable with
  visible focus, have interactive targets of at least 44×44 px, and work from 360 px wide. The
  summary sits beside the lines on wide screens only if that stays simple; otherwise it follows
  the lines.
- **FR-025**: No token, personal data, form value or cart content MUST appear in logs or error
  reports.

### Key Entities

- **Cart line**: one product the customer intends to order: product reference (also the SKU),
  name, quantity, last known stock, unit price (FR-022), and availability state (available,
  reduced, unavailable, unknown). Lives only in memory for the session.
- **Cart revalidation result**: per product, the current stock or "no longer exists", and what
  changed (quantity lowered, now unavailable).
- **Order placement**: the items sent (product reference, quantity, unit price) and its outcome:
  accepted with an order id, or one failure category with an optional request id.
- **Placed order**: order id, status (`PENDING` at placement; `CONFIRMED`, `CANCELLED` later;
  unknown values tolerated), total amount from the platform (FR-023).

## Success Criteria _(mandatory)_

### Measurable Outcomes

- **SC-001**: A signed-in customer can go from a filled cart to the "Order placed" screen in under
  30 seconds and with at most 3 deliberate actions after opening the cart (review, Place order).
- **SC-002**: In every tested double-activation scenario (double click, repeated Enter, click
  during progress), exactly one order request is sent.
- **SC-003**: In 100% of failure scenarios, the cart contents after the failure equal the contents
  before it.
- **SC-004**: A cart containing a sold-out or vanished product can never produce an order request.
- **SC-005**: Reloading or revisiting the placed screen any number of times produces zero
  additional orders.
- **SC-006**: No failure message shows a raw status code or backend text; every failure message
  names a next step.
- **SC-007**: All cart, review, placed and error screens pass automated accessibility checks with
  zero violations and are usable by keyboard alone at 360 px width.
- **SC-008**: Against the running platform, the customer `ana@example.com` places an order that the
  platform accepts as created and sees "Order placed" with the pending status.

## Assumptions

- The customer role, the session and the central sign-in handling from US-01 are reused; the
  cart store and the stock rules from US-02 are reused (one line per product, quantity
  `1..known stock`).
- The cart is kept across a sign-in in the same tab and cleared only by sign-out or a different
  account signing in; it is never persisted, so a reload empties it (non-goal: saved carts).
- The stock check uses the public catalog's single-product read for each cart line; a "not found"
  answer means "No longer available".
- Since Orders does not check stock at placement, an order for stock taken by someone else
  between the check and the placement will be cancelled asynchronously; showing that is US-04
  (live status), and the placed screen's wording ("We are confirming payment and stock") covers
  it honestly.
- Orders trusts the unit price the client sends and computes the total from it. This is recorded
  as a platform risk in `docs/api-assumptions.md`; the app sends the price exactly as shown.
- The currency of the estimate comes with the catalog price (FR-022). The order total from the
  read model has no documented currency (A-06); it is shown in the catalog's currency through the
  single currency formatter, which stays recorded as an assumption until Orders documents one.

## Dependencies

- **Blocking: product price and currency in Inventory.** A story in `ecommerce-inventory` adds a
  documented price and currency to `GET /products` and `GET /products/{id}` (README and any
  events affected). Until it is merged and documented, the cart lines' price, the estimated
  subtotal, "Place order", the e2e test and the acceptance run against the gateway cannot be
  built honestly. The cart parts that need no price (lines, quantities, revalidation, empty state)
  can be built first.
- The Orders read model query `order(orderId)` (documented, US-07 of ecommerce-orders) for the
  placed screen.
- The Orders link on the placed screen goes to the existing Orders placeholder until US-04.
- Payments has no client API: there is no payment step, form or card entry in the UI.
- Non-goals: payment form, shipping address, coupons, order history, live status tracking (US-04),
  saved carts across reloads.
