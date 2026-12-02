# Feature Specification: My Orders with Live Status (US-04)

**Feature Branch**: `feature/US-04-my-orders`

**Created**: 2026-12-02

**Status**: Draft

**Input**: User description: "US-04 My orders with live status. A signed-in customer sees their
orders and opens one to follow what is happening. While an order is PENDING the screen updates by
itself; a CONFIRMED or CANCELLED order shows the outcome and, for cancellations, the explanation."
(full request in the `/speckit-specify` invocation of 2026-12-02; requirements 1–10, non-goals,
constraints and acceptance are carried into the sections below)

## Contract check (done before writing this spec)

Read on 2026-12-02: `ecommerce-orders/README.md`, `ecommerce-orders/docs/schema.gql`,
`ecommerce-orders/docs/read-model.md`, `ecommerce-notifications/README.md`,
`ecommerce-notifications/docs/adr/0005-show-ai-order-failure-explanations.md` and
`ecommerce-infra/docs/events.md`. The details are recorded in
[docs/api-assumptions.md](../../docs/api-assumptions.md) ("Verified Orders read and Notifications
facts (US-04)"). Where the request's expectations differ from the documented contract, the
contract wins:

| Request expected                                            | Documented contract                                                                                                                                                                | Effect on this feature                                                                            |
| ----------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------- |
| `id`                                                        | `orderId`                                                                                                                                                                          | Short id is derived from `orderId`.                                                               |
| `createdAt`, `updatedAt`                                    | `placedAt` (nullable), `confirmedAt`, `cancelledAt`; no `updatedAt` in the API                                                                                                     | The rail uses these three times only.                                                             |
| `currency`                                                  | **none** (open A-06 / A-16)                                                                                                                                                        | Totals are shown as amounts without a currency symbol, labelled "Total".                          |
| items with `sku`, `name`, `quantity`, `price`               | items with `productId`, `quantity`, `unitPrice`, `subtotal`; `items` nullable                                                                                                      | Names come from the catalog when the product still exists, otherwise a neutral product reference. |
| cancellation reason or cause                                | `cancellationReason` (nullable, may be `""`)                                                                                                                                       | Shown as plain text when present and non-empty.                                                   |
| pagination arguments                                        | `limit` (1–100, default 20), `offset` (≥ 0), `status`, `customerId`                                                                                                                | "Load more" uses `offset`; tabs use `status`.                                                     |
| `orders` for CUSTOMER vs ADMIN                              | CUSTOMER: own orders only. ADMIN: **every** order (filterable by `customerId`). `order(orderId)`: ADMIN can open any order                                                         | The customer area always restricts to the signed-in user's `customerId`.                          |
| notifications with order id and `ORDER_FAILURE_EXPLANATION` | Both documented: every notification carries `orderId`; `GET /notifications` filters by `orderId` and `type`; `ORDER_FAILURE_EXPLANATION` (from `ai.order-triage-completed`) exists | The explanation block is linkable and in scope.                                                   |
| step-level history (payment held, stock rejected)           | **Not exposed** to clients for an order                                                                                                                                            | Not shown; listed as a gap.                                                                       |

## User Scenarios & Testing _(mandatory)_

### User Story 1 - See my orders (Priority: P1)

A signed-in customer opens **Orders** and sees their own orders, newest first. Each row shows the
order's short id, its status (colour, icon and word), the date it was placed, how many items it
has and its total. They can narrow the list to Active (pending), Confirmed or Cancelled orders, and
load more when there are more than one page.

**Why this priority**: It is the entry point to everything else in this story and answers the most
common question ("did my order go through?") on its own.

**Independent Test**: Sign in as a customer with a mix of pending, confirmed and cancelled orders,
open Orders, switch tabs, reload the page on a tab, and load a second page.

**Acceptance Scenarios**:

1. **Given** a signed-in customer with orders, **When** they open Orders, **Then** they see only
   their own orders, newest first, each with short id, status badge, placed date, item count and
   total.
2. **Given** the Orders list, **When** the customer chooses the Cancelled tab, **Then** only
   cancelled orders are listed and the address reflects the choice, so a reload or a shared link
   opens the same tab.
3. **Given** more orders than fit on one page, **When** the customer chooses "Load more", **Then**
   the next orders are appended below without duplicates and focus stays in a predictable place;
   "Load more" disappears when there are no more orders.
4. **Given** a customer with no orders (or none in the chosen tab), **When** the list loads,
   **Then** an empty state explains it and links to the shop.
5. **Given** a signed-in user whose token has the ADMIN role, **When** they open Orders, **Then**
   they see only orders belonging to their own customer account, never other customers' orders
   (an admin without a customer account sees the empty state).

---

### User Story 2 - Follow a pending order until it is decided (Priority: P1)

The customer opens an order that is still pending. Without reloading, the screen updates when the
order is confirmed or cancelled. A small "Updating" indicator shows that the page is checking, and
screen-reader users hear a polite announcement such as "Order 2EF4C203 is now confirmed". The same
happens on the list for any pending order on screen.

**Why this priority**: It is the core promise of this story ("follow what is happening"); payment
and stock are decided asynchronously, so a static page would be wrong within seconds.

**Independent Test**: Open a pending order, let the order become confirmed in the backend (or the
mocked network), and verify that the badge, the timeline and the announcement change without a
reload, and that checking stops afterwards.

**Acceptance Scenarios**:

1. **Given** an open order that is PENDING, **When** it becomes CONFIRMED, **Then** the status
   badge and timeline update without a reload, and "Order XXXXXXXX is now confirmed" is announced
   politely once.
2. **Given** the list shows at least one PENDING order, **When** time passes, **Then** the page
   checks for changes every 3 seconds at first, slowing down progressively to at most every 15
   seconds while nothing changes, and shows an "Updating" indicator while it is checking.
3. **Given** no PENDING order is visible, **Then** no further checks are made and the "Updating"
   indicator is not shown.
4. **Given** checking is in progress, **When** the browser tab is hidden, **Then** checking pauses;
   **When** the tab becomes visible or focused again, **Then** it checks at once and resumes at the
   fast interval.
5. **Given** the user prefers reduced motion, **When** a status changes, **Then** the change is
   shown without animation (and the pending dot does not pulse).

---

### User Story 3 - Understand an order (Priority: P1)

The customer opens an order from the list (or from the "Order placed" screen of US-03) and sees
its short id and status, when it was placed, its items with quantities, unit prices and line
subtotals, the total, and a timeline built from what the platform actually records: Order placed,
then Confirmed or Cancelled with its time, or a "Waiting" step while pending.

**Why this priority**: The detail is where a customer checks what they bought and when the outcome
happened; the list alone cannot show items or the timeline.

**Independent Test**: Open a confirmed order and an unknown order id; check items, total and
timeline for the first and the generic not-found state for the second.

**Acceptance Scenarios**:

1. **Given** a confirmed order, **When** the customer opens it, **Then** they see the heading with
   the short id and a Confirmed badge, the placed date, every item with quantity, unit price and
   subtotal, the total, and a timeline with "Order placed" (time) and "Confirmed" (time).
2. **Given** a pending order, **Then** the timeline shows "Order placed" followed by a waiting step
   that says payment and stock are being confirmed, without naming steps the platform does not
   report.
3. **Given** an order id that does not exist, **or** one that belongs to another customer, **or**
   a malformed id, **When** the customer opens it, **Then** they see the same generic "Order not
   found" state, with a link back to Orders, and nothing reveals whether the order exists.
4. **Given** the customer just placed an order (US-03), **When** they follow the link from the
   "Order placed" screen, **Then** they land on that order's detail page.
5. **Given** an order whose details are not yet available (placed date, items and total still
   missing because the platform is catching up), **Then** the page shows the status and timeline
   it has and says that the details will appear shortly, instead of failing.

---

### User Story 4 - Understand why an order was cancelled (Priority: P2)

For a cancelled order, the detail shows what went wrong. If the platform has recorded an
explanation of the failure for this order, it is shown in a block labelled as written by the
assistant from the order events. Otherwise the page says "This order was cancelled" and, when the
platform recorded one, the cancellation reason.

**Why this priority**: Cancellations are confusing and the explanation is the main differentiator,
but it depends on stories 1–3 and on a service that may not have produced an explanation yet.

**Independent Test**: Open a cancelled order with an explanation, one with only a cancellation
reason, and one with neither.

**Acceptance Scenarios**:

1. **Given** a cancelled order with a recorded failure explanation, **When** the customer opens it,
   **Then** the explanation is shown as plain text in a block labelled "Written by the assistant
   from the order events", and markup in it appears as literal characters.
2. **Given** a cancelled order without an explanation but with a cancellation reason, **Then**
   the page says "This order was cancelled" followed by the recorded reason as plain text.
3. **Given** a cancelled order with neither, **Then** the page says only "This order was
   cancelled".
4. **Given** the explanation cannot be loaded (error or timeout), **Then** the order page still
   works and falls back to the neutral message; the failure does not replace the order.
5. **Given** an order that changes to CANCELLED while the customer watches it, **Then** the
   explanation appears when the platform records it shortly afterwards, without a reload.

---

### User Story 5 - Order again (Priority: P3)

From a confirmed or cancelled order, the customer can choose "Order again" to put the order's
items that are still available back in their cart, with current catalog prices, and is told which
items could not be added.

**Why this priority**: Convenient but optional; the request allows it only when it can be done
with data the order contains, which it can (product references and quantities).

**Independent Test**: From a cancelled order with one available and one sold-out product, choose
"Order again" and check the cart and the message.

**Acceptance Scenarios**:

1. **Given** an order whose products are all still available, **When** the customer chooses
   "Order again", **Then** every item is added to the cart with its quantity (limited by available
   stock) at the current catalog price, and a confirmation links to the cart.
2. **Given** some products are sold out, unpriced or no longer exist, **Then** only the available
   ones are added and the customer is told which were skipped.
3. **Given** none of the products is available, **Then** nothing is added and the customer is told
   so.
4. **Given** a pending order, **Then** "Order again" is not offered.

---

### Edge Cases

- **Unknown status value** from the API: rendered as a neutral "Unknown" badge; the row and the
  detail still render; it is not counted as pending, so it does not trigger checking.
- **Order without placement data** (confirmation or cancellation projected first): placed date,
  item count and total show "Not available yet"; such orders appear last, as the API orders them.
- **Empty cancellation reason** (`""`): treated as no reason.
- **Several explanations** for one order (the Notifications ADR expects usually two; events.md
  says one per order): the most recent one is shown.
- **Explanation for another customer's order** (possible for an ADMIN token, which sees all
  notifications): ignored; only notifications for the signed-in customer and this order are used.
- **New order appears while paging** (offset paging over a changing list): items already shown are
  not duplicated.
- **Order changes tab while shown** (e.g. a PENDING order on the Active tab becomes CONFIRMED): it
  stays visible with its new status until the list is reloaded or the tab changes, so the row does
  not jump away under the user; the announcement still fires.
- **Session expires or the token is rejected** (`401` / `UNAUTHENTICATED`): handled only by the
  central session handler (sign in again, return to the same page); no page-level error.
- **Forbidden** (`403` / `FORBIDDEN`, e.g. a token without a customer account): an error state
  that says this account cannot view orders, with no retry loop.
- **Service unavailable, server error, timeout, network failure, invalid response**: the error
  state with a short cause, a Retry action and a reference (request id) when the response carries
  one; checking for status changes stops while in error.
- **Very long explanation or reason text**: wraps within the layout; no horizontal scroll at 360 px.
- **Repeated status during checking**: no announcement unless the status actually changes.

## Requirements _(mandatory)_

### Functional Requirements

**Orders list (`/orders`)**

- **FR-001**: The Orders page MUST be available only to signed-in users; a signed-out visitor is
  sent to sign-in and returned to the same address afterwards.
- **FR-002**: The page MUST show a heading and filter tabs **All**, **Active** (PENDING),
  **Confirmed** and **Cancelled**; the selected tab MUST be kept in the address so reload, back and
  forward restore it; an unknown tab value in the address falls back to All.
- **FR-003**: Each row MUST show the short order id (first 8 characters of the order id, upper
  case), a status badge (colour, icon and word), the placement date in an absolute, locale-aware
  format, the number of items (sum of quantities), and the total; each row MUST open the order's
  detail.
- **FR-004**: Orders MUST be listed newest first, in the order the API returns them.
- **FR-005**: When more orders exist, a "Load more" action MUST append the next page without
  duplicates; it MUST not be shown when there are no more orders.
- **FR-006**: The customer area MUST only ever show orders of the signed-in user's customer
  account: requests MUST be scoped to that customer account, and any order returned for another
  customer MUST be discarded (defence for ADMIN tokens, which the API lets see every order). A user
  without a customer account sees the empty state. Admin views are out of scope (US-07).

**Order detail (`/orders/:id`)**

- **FR-007**: The detail page MUST show a heading with the short id and status badge, the placed
  date, each item (product name or neutral reference, quantity, unit price, subtotal) and the
  total, all from the API; the page MUST NOT compute a total of its own.
- **FR-008**: Product names MUST come from the catalog when the product still exists; otherwise
  the item shows a neutral reference ("Product" + short product id). A failing catalog lookup MUST
  NOT break the order page.
- **FR-009**: The page MUST show an order timeline (ordered list) built only from documented data:
  "Order placed" with `placedAt`; then "Confirmed" with `confirmedAt` or "Cancelled" with
  `cancelledAt` (final step); while pending, a "Waiting" step stating that payment and stock are
  being confirmed. A "Payment refunded" step MAY be added for a cancelled order when a documented
  `PAYMENT_REFUNDED` notification exists for it, with the time it was recorded. No other steps
  (payment held, stock reserved or rejected) may be shown, because the platform does not expose
  them per order.
- **FR-010**: An unknown order id, a malformed id, and an order of another customer (including one
  an ADMIN token could read) MUST all show the same generic not-found state with a link back to
  Orders and a Retry action (a just-placed order can briefly be unknown to the read side).
- **FR-011**: The "Order placed" screen (US-03) MUST link to the detail of the order just placed,
  replacing its generic "View orders" placeholder; a secondary link to the Orders list MAY stay.

**Cancellation outcome**

- **FR-012**: For a cancelled order, the page MUST look up the platform's failure explanations for
  that order and the signed-in customer; when one exists, it MUST show the most recent one as plain
  text, labelled "Written by the assistant from the order events".
- **FR-013**: Otherwise it MUST show "This order was cancelled" and, when a non-empty cancellation
  reason is recorded, the reason as plain text. No text may be invented or paraphrased.
- **FR-014**: Explanation and reason text MUST be rendered as text, never interpreted as markup.
- **FR-015**: A failure to load explanations MUST fall back to FR-013 without an error state for
  the order.
- **FR-016**: When an order becomes CANCELLED while on screen, the explanation MUST be looked up
  then and re-checked a limited number of times (at most 3 further checks over about 15 seconds),
  because it is recorded a few seconds after the cancellation; checking stops as soon as one is
  found.
- **FR-017**: The advisory fields of an explanation (suggested action, confidence, source, prompt
  version) MUST NOT be shown or acted upon.

**Order again**

- **FR-018**: Confirmed and cancelled orders with items MAY offer "Order again", which adds each
  item whose product is still available and priced to the cart with the order's quantity (limited
  by available stock) at the current catalog price, then reports what was added and what was
  skipped. It MUST NOT place an order. It is not offered for pending orders or orders without items.

**Live status**

- **FR-019**: While at least one visible order is PENDING (on the list or the detail), the page
  MUST check for changes every 3 seconds, increasing the interval progressively while nothing
  changes up to 15 seconds, and returning to 3 seconds after a change; it MUST stop when no visible
  order is pending, pause while the tab is hidden, and check immediately and resume when the tab
  becomes visible or focused.
- **FR-020**: A visible "Updating" indicator MUST be shown while checking is active, and hidden
  when it stops.
- **FR-021**: Every observed status change of a visible order MUST be announced once through a
  polite live region, e.g. "Order 2EF4C203 is now confirmed" / "… is now cancelled"; an unknown new
  status is announced as "… status changed".
- **FR-022**: Status-change animation and the pending pulse MUST appear only when the user allows
  motion.
- **FR-023**: Checks MUST be abortable and cancelled when the user leaves the page; a check that
  fails stops checking and shows the error state with Retry (no silent infinite retries).
- **FR-024**: ADR 0005 MUST record that polling is the current mechanism and that moving to push
  requires a new ADR.

**States, layout and accessibility**

- **FR-025**: Both pages MUST implement four states: loading (skeleton shown only after 300 ms),
  empty (with a link to the shop), error (short cause, Retry, request id when present) and success.
- **FR-026**: Unknown status values and unexpected but valid responses MUST never crash a page;
  responses that do not match the expected shape MUST show the error state.
- **FR-027**: On wide screens the list and the open order MAY sit side by side; on narrow screens
  they stack; both pages MUST work from 360 px wide with no horizontal scroll.
- **FR-028**: The list MUST use list semantics; the tabs MUST behave as a real tab list (arrow
  keys, Home/End, one tab stop, selected state announced); the timeline MUST be an ordered list
  whose step states are read as words; moving between list and detail MUST put focus on the new
  page's heading; all targets are at least 44×44 px; every interactive element is keyboard
  reachable.

**Privacy, security, docs**

- **FR-029**: No token, customer id, order content, explanation or reason text may be logged or
  sent in error reports.
- **FR-030**: There MUST be no cancel button (cancelling is US-06 through the assistant), no admin
  view, no push notifications, no invoices or tracking numbers.
- **FR-031**: `docs/api-assumptions.md` MUST record the verified contract and each gap; the design
  system document and styleguide MUST be updated if `OrderRail` or `StatusBadge` change; the README
  feature list MUST include My orders.

### Key Entities

- **Order (read view)**: order id, owner customer id, status (PENDING, CONFIRMED, CANCELLED, or an
  unknown future value), placed time, confirmed time, cancelled time, cancellation reason, total,
  line items. Placed time, items and total may be missing while the platform catches up.
- **Order item**: product reference, quantity, unit price, subtotal.
- **Orders page**: a page of orders plus the total count and whether more exist.
- **Order notification**: a record the platform keeps per order event for the customer; relevant
  types here are the failure explanation (plain text written by the assistant) and the payment
  refund; each has an order id, customer id, type, message and recorded time.
- **Timeline step**: title, time, state (done, failed, final, waiting) and source; derived only
  from the order's times and status and, optionally, a refund notification.
- **Status change announcement**: order short id plus new status, announced once per change.

## Success Criteria _(mandatory)_

### Measurable Outcomes

- **SC-001**: A signed-in customer (e.g. ana@example.com) sees their orders within 2 seconds of
  opening Orders on a normal connection, and 100% of listed orders belong to them, including when
  the token has the ADMIN role.
- **SC-002**: A PENDING order on screen shows its new status (CONFIRMED or CANCELLED) within 4
  seconds of the change on the first check cycle and within 16 seconds after a long wait, without
  a reload.
- **SC-003**: No status checks are made while the tab is hidden or while no visible order is
  pending (0 requests in a 60-second observation window in both cases).
- **SC-004**: 100% of cancelled orders with a recorded explanation show it, and 0 cancelled orders
  show text that the platform did not provide.
- **SC-005**: Opening an unknown id, a malformed id or another customer's order produces the same
  not-found screen in 100% of cases.
- **SC-006**: Both pages pass automated accessibility checks with zero violations in every state
  and are fully usable by keyboard alone; a screen reader announces each status change exactly
  once.
- **SC-007**: Both pages render without horizontal scrolling at 360 px width.
- **SC-008**: The project's quality gate passes, including the bundle budgets.

## Assumptions

- The session already knows the signed-in user's customer account and roles (US-01, from the
  server-verified profile); this is the customer id used for scoping. Users with no customer
  account see an empty list.
- Totals and prices are shown as amounts without a currency symbol, because Orders documents no
  currency (A-06, A-16); this is replaced when the platform documents one.
- Product names come from the catalog read used by the shop; when a product is gone, a neutral
  reference is shown. The catalog has no per-order history, so a renamed product shows its current
  name.
- The "Written by the assistant from the order events" label is used for every
  `ORDER_FAILURE_EXPLANATION`, whether the text was produced by the model or by the assistant
  service's fallback template; both come from the assistant service.
- The design reference "Orders.dc" is not in this repository; the layout follows
  `docs/design-system.md` (`OrderRail`, `StatusBadge`) and the request's description. The plan
  phase confirms it against the design if it becomes available.
- Back-off: the interval grows from 3 s towards 15 s (e.g. 3, 5, 8, 12, 15 s) while no visible
  order changes; the exact curve is a plan decision recorded in ADR 0005.
- A status change seen on the list also refreshes that order's detail if it is open, and vice
  versa, so the two never disagree.
- No request id header is documented for Orders or Notifications (A-02); a reference is shown only
  when a response carries one.
- Step-level history (payment processed or failed, stock reserved or rejected) is not exposed to
  clients per order; it is listed as a gap in `docs/api-assumptions.md` and not shown.
