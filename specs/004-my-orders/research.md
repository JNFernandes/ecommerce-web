# Research: US-04 My Orders with Live Status

Phase 0 decisions for [plan.md](plan.md). Every contract fact cited here is recorded in
[docs/api-assumptions.md](../../docs/api-assumptions.md) ("Verified Orders read and Notifications
facts (US-04)", A-02, A-06, A-16 to A-19). No NEEDS CLARIFICATION was left in the spec; the items
below are the technical choices the spec leaves to the plan.

## R1. Routes and layout: two pages, no side-by-side split

**Decision**: `/orders` (list) and `/orders/:orderId` (detail) are two separate lazy routes of
the `orders` feature, inside `RequireSession`. The existing `orders/placed/:orderId` route stays
(it is more specific, so React Router ranks it first). The detail page has a "Back to orders" link
that returns to the list with its tab (`?tab=` taken from the navigation state, falling back to
All). FR-027's optional side-by-side layout is **not** built in this story.

**Rationale**: One page at a time gives one heading to focus on navigation (FR-028, the existing
`useRouteFocus`), one live region, and at most one polling loop per screen. A split view would
need a nested route, two polling loops at once and a focus rule for "which pane changed"; the
spec makes it optional and the design reference ("Orders.dc") is not in the repository.

**Alternatives considered**: A nested `orders/:orderId` child route rendered beside the list on
wide screens (rejected for the reasons above; can be added later without changing the hooks,
because the detail hook takes the id as an argument).

## R2. Orders list query: `useInfiniteQuery` over offset pages

**Decision**: `useOrdersList(tab)` uses `useInfiniteQuery` with `initialPageParam: 0` and
`getNextPageParam: (last, all) => last.hasNextPage ? offsetOf(all) : undefined`, where
`offsetOf` is the number of items **received** (before filtering), page size `ORDERS_PAGE_SIZE =
20`. The query sends `customerId` (the session's own), `status` (only for Active, Confirmed,
Cancelled tabs), `limit` and `offset` as GraphQL variables. Rows are the pages flattened and
**de-duplicated by `orderId`** (first occurrence wins), then filtered to `customerId === session
customerId` (FR-006).

**Rationale**: Offset paging is the only paging Orders offers. A new order placed while the
customer pages shifts later pages by one, so the same order can arrive twice: de-duplication
prevents a duplicate row (edge case "new order appears while paging"). The offset counts what the
server returned, not what survived filtering, so a discarded foreign order (ADMIN token) does not
make the next page overlap.

**Alternatives considered**: Numbered pages with `Pagination` (the spec asks for "Load more");
loading 100 at once (still needs paging and breaks the 2 s goal on slow links).

## R3. Live status on the list: one "pending watch" request per tick

**Decision**: While at least one **visible** row is `PENDING`, the list runs a separate query,
`ordersKeys.pendingWatch(customerId)`, that asks `orders(customerId, status: PENDING, limit: 100)`
for `orderId`, `customerId` and `status` only. On each answer, every visible pending id that is
**no longer in the result** is read once with `order(orderId)` (the detail query, R5), and the
new order is written into the caches through one helper, `applyOrderUpdate(queryClient, order)`,
which patches the matching row in every cached list page (`setQueryData`, never removing the
row) and the detail cache. Ids that are still pending stay as they are.

**Rationale**: One request per tick whatever the number of pending orders, and only the orders
that actually changed cost a second read. Patching rows in place gives the edge case "order
changes tab while shown": a row on the Active tab that becomes CONFIRMED keeps its place with the
new badge until the tab changes or the list reloads. Refetching every loaded page each tick (the
`refetchInterval` of `useInfiniteQuery`) costs one request per page and re-runs the offsets,
which can make rows jump; polling each pending order with `order(orderId)` costs one request per
pending order per tick.

**Edge**: more than 100 pending orders makes some visible pending ids absent from the watch;
they are then read individually and stay pending when they are, so the result is still correct,
only costlier. This needs > 100 undecided orders for one customer, which the saga does not leave.

**Alternatives considered**: refetch all pages (above), one `order` per pending row (above), a
push channel (out of scope: constitution IV, ADR 0005).

## R4. One back-off schedule, owned by a shared hook

**Decision**: The cadence stays the one already shipped in `shared/lib/polling.ts`
(`pendingPollDelay`: 3 s for ten checks, then 6 s, 12 s, then 15 s). A new hook
`shared/lib/usePendingPolling.ts` turns it into a TanStack `refetchInterval` function:

- `active` (some visible order is pending) gates it; inactive → `false` (no request, SC-003).
- The attempt counter restarts at 0 when the watched value changes (a status changed) and when
  the tab becomes visible or focused again (subscribed through TanStack's `focusManager`, which
  already triggers the immediate refetch because `refetchOnWindowFocus` is on).
- `refetchIntervalInBackground: false` pauses it while the tab is hidden.
- A query in the `error` state returns `false` (FR-023: no silent infinite retries).
- `isPolling` is exposed for the "Updating" indicator (FR-020).

The detail page and the pending watch both use it. The checkout's `usePlacedOrder` is migrated to
it in the polish phase (same schedule, its tests unchanged), so ADR 0005 describes one mechanism.

**Rationale**: The spec's example curve (3, 5, 8, 12, 15 s) is illustrative ("the exact curve is
a plan decision"). The existing curve already meets SC-002 (≤ 4 s early, ≤ 16 s late) and the
constitution, and one curve for the whole app is easier to reason about and document.

**Alternatives considered**: A new curve for orders only (two schedules for the same promise); a
hand-written `setTimeout` scheduler (re-implements what TanStack Query already does, including
abort on unmount).

## R5. Order detail query

**Decision**: `useOrder(orderId)` reads `order(orderId)` with every documented field
([contracts/orders-read-api.md](contracts/orders-read-api.md)). The route id is checked as a UUID
first; a malformed id goes straight to `notFound` without a request. `null`, `BAD_USER_INPUT`
and an order whose `customerId` is not the session's all become the same `notFound` state
(FR-010, SC-005). While the order is `PENDING` the query polls through `usePendingPolling`. Each
new answer goes through `applyOrderUpdate` so the list agrees (spec assumption "the two never
disagree"). `notFound` offers Retry (a just-placed order can be briefly unknown).

**Rationale**: Mirrors the placed screen's proven handling while keeping the stricter "foreign
order is not found" rule required for ADMIN tokens, which the API lets open any order.

## R6. Customer scoping and users without a customer account

**Decision**: The customer id comes from `useSession().profile.customerId` (server-verified, US-01).
Without one, no orders query is sent and the list shows the empty state; the detail shows
`notFound`. `FORBIDDEN` (`403`) maps to an error state "This account can't view orders" without
Retry. Query keys include the customer id, so a different user never sees another's cache (the
cache is also cleared on session end).

**Rationale**: FR-006, US1-5. Sending `customerId` is harmless for CUSTOMER (equal to omitting
it) and restricts ADMIN tokens; the client-side filter is the second defence.

## R7. Product names on the detail page

**Decision**: For each distinct `productId` of the order's items, `useQueries` reads
`getProduct(id)` (Inventory, public) under `ordersKeys.product(id)` with `staleTime` 5 min and no
retry on `404`. The item shows the product name when the read succeeded, otherwise "Product" +
the first 8 characters of the product id, upper case. A failing or slow read never blocks the
items (they render at once with the neutral reference and update when the name arrives, inside
the same row height so nothing shifts).

**Rationale**: FR-008, A-19. Orders carries no name. Per-item reads match the cart's
`useCartStock` pattern; orders are small. Loading the whole catalog (`listProducts`, 200 items)
for a handful of names is wasteful and still misses products beyond 200.

## R8. Explanations and refunds: one Notifications read per cancelled order

**Decision**: New `listNotifications({ customerId, orderId, limit })` in
`shared/api/services/notifications.ts` (`GET /api/notifications`, `auth: 'session'`, safe read,
zod-validated, `type` kept as free text). For a `CANCELLED` order the detail hook reads
`ordersKeys.orderNotifications(orderId)` with `customerId`, `orderId` and `limit: 20` (no `type`
filter), then keeps only items whose `customerId` and `orderId` match, and derives:

- the **explanation**: the first `ORDER_FAILURE_EXPLANATION` (the API is newest first, A-18);
- the **refund step**: the first `PAYMENT_REFUNDED`, with its `createdAt` (FR-009, optional step).

Only `message` and `createdAt` are used; `suggestedAction`, `source`, `confidence` and
`promptVersion` are not even kept in the parsed model (FR-017). The read is enabled only for
`CANCELLED`. When the order **turned** CANCELLED on screen, the query re-checks every 5 s at most
3 times while no explanation was found (FR-016); otherwise it reads once. Any failure (error,
timeout, invalid body) falls back to the neutral message without an error state (FR-015); a
`401` still goes through the central handler.

**Rationale**: One request covers both optional sources. Filtering by `type` would need two
requests. Twenty items cover an order's handful of notifications (received, cancelled, refund,
one or two explanations).

**Alternatives considered**: Two filtered requests (double cost); reading explanations on the
list (not asked; one request per cancelled row).

## R9. Status-change announcements

**Decision**: Each page owns one polite live region (`role="status"`). A hook
`useStatusAnnouncements(orders)` keeps the last seen status per `orderId` (in a ref keyed by id)
and, when a visible order's status differs from the last seen one, sets the message "Order
{SHORT} is now confirmed" / "… is now cancelled" / "… status changed" (unknown status). First
sight of an order never announces. Repeated equal statuses never announce (edge case). When two
orders change in one tick, the messages are joined into one sentence so neither is lost.

**Rationale**: FR-021, SC-006 "exactly once". Keying by id (not by row index) survives paging and
tab switches.

## R10. Tabs in the URL, as a real tab list

**Decision**: The tab is `?tab=active|confirmed|cancelled`; no parameter (or an unknown value)
means All (FR-002). Changing tab uses `setSearchParams` with `replace: false` so Back and Forward
move between tabs. The tab list is a new `Tabs` primitive in `shared/ui` (WAI-ARIA tabs with
automatic activation: arrow keys and Home/End move and select, one tab stop, `aria-selected`,
`aria-controls` pointing to the panel that holds the list). Each tab is at least 44×44 px.

**Rationale**: FR-028 requires a real tab list; no tab primitive exists yet, and the notifications
and admin stories will need one (constitution VI: a reusable pattern becomes a primitive, with
styleguide entry and design-system doc).

**Alternatives considered**: Links styled as tabs with `aria-current` (simpler, but FR-028 asks
for tab semantics); manual activation (one more key press for no benefit, since each tab is
cheap to show).

## R11. "Load more" and focus

**Decision**: "Load more" calls `fetchNextPage`; the button shows a busy state (`aria-busy`,
disabled while fetching). When the page arrives, focus moves to the link of the first **new** row
(so it does not stay on a button that may disappear). A failed page shows an inline `Alert` with
Retry under the list, keeping the rows already shown.

**Rationale**: US1-3 "focus stays in a predictable place". Moving to the first new row is the
pattern screen-reader users expect after an append and keeps keyboard users in the content.

## R12. Errors during live checking

**Decision**: The first load failing shows the page's `ErrorState` (short cause, Retry, request id
when present, FR-025). A failure **after** content is shown (a poll, the pending watch, a detail
refresh) stops checking (R4) and shows an inline danger `Alert` "We couldn't check for updates"
with Retry and the reference above the content, which stays visible and keeps its last known
status; the "Updating" indicator is hidden. Retry restarts checking at the fast interval.

**Rationale**: FR-023 asks for the error state with Retry and no silent retries; constitution IV
asks that a failing part does not take the page down. Replacing a correct order with an error
screen because one background check failed would hide information the customer already had.

## R13. "Order again"

**Decision**: `useOrderAgain(order)` (orders feature) runs on click: for each item it reads the
product fresh (`queryClient.fetchQuery` on `ordersKeys.product(id)` with `staleTime: 0`), then
adds it to the cart store with `add({ productId, name, available, unitPrice: priceOf(product) },
item.quantity)` when the product exists, has a usable price and stock (the store caps the
quantity at `available`). It reports `{ added, skipped }`; the page shows a polite `Alert` "Added
N items to your cart" with a link to the cart, and lists skipped items by name or neutral
reference. The button is disabled while running. It is offered only for CONFIRMED or CANCELLED
orders with items (FR-018) and never places an order.

**Rationale**: The cart store is shared UI state (`shared/store/cart`), so the orders feature can
use it without importing the cart feature. The current price comes from the catalog, never from
the old order (US5-1). Nothing on the server changes, so no money mutation is involved.

## R14. Dates, amounts and the short id

**Decision**: `shared/lib/time.ts` gains `formatDate(iso)` ("2 Dec 2026") and `formatDateTime(iso)`
("2 Dec 2026, 14:05"), locale-aware through `Intl.DateTimeFormat(undefined, …)`, both returning
"—" for invalid input. `OrderRail` shows the date with the time when the step is not today (it
currently shows only `HH:MM`, which is ambiguous for old orders): a backwards-compatible change
to the primitive (same props). Amounts use `formatAmount` (no currency, A-06/A-16) under the
label "Total". `shortOrderId(id)` (first 8 characters, upper case) goes to `shared/lib/orders.ts`
with `isPendingStatus`, `statusWord`, `itemCount` and the timeline builder, so the placed screen
and the orders feature share them.

**Rationale**: FR-003, FR-007, FR-009. A primitive change updates `docs/design-system.md` and
`/styleguide` in the same PR (constitution VI).
