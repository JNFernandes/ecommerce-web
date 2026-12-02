---
description: 'Task list for US-04 My Orders with Live Status'
---

# Tasks: US-04 My Orders with Live Status

**Input**: Design documents from `specs/004-my-orders/`

**Prerequisites**: [plan.md](plan.md), [spec.md](spec.md), [research.md](research.md) (R1–R14),
[data-model.md](data-model.md), [contracts/](contracts/), [quickstart.md](quickstart.md)

**Tests**: Required. The constitution (XI, XII) asks for happy and error tests for every new
module, an axe check in every component test, a contract test per consumed API, and an e2e test
for each critical flow ("watch its status change"). Test tasks come before the code they cover
within each phase; write them first and see them fail.

**Organization**: One phase per user story, in the plan's delivery order. US3 (detail) is built
before US2 (live status) because live status runs on both the list and the detail page.

## Format: `[ID] [P?] [Story] Description`

- **[P]**: Can run in parallel (different files, no dependency on an unfinished task)
- **[Story]**: US1 See my orders (P1), US2 Follow a pending order (P1), US3 Understand an order
  (P1), US4 Understand a cancellation (P2), US5 Order again (P3)

## Rules that apply to every task

- After every task, run `npm run check` (lint with zero warnings, format, typecheck, coverage ≥ 80%
  on `src/features` and `src/shared`, build budgets). Never move on with a failing gate.
- Layers: `app → features → shared`. `features/orders` never imports `checkout`, `cart` or
  `catalog`; logic the placed screen also needs lives in `src/shared/lib`. Components render; hooks
  own queries and logic. One key factory: `src/features/orders/ordersKeys.ts`.
- Tests: MSW for HTTP (unhandled requests fail; register scenarios per test with `server.use` from
  `src/shared/test/server.ts`), query by role and name, names like
  `should_show_the_cancellation_reason_for_a_cancelled_order`, fake timers instead of sleeps
  (polling, 300 ms skeleton delay), fake fixtures, `expectNoAxeViolations` (from
  `src/shared/test/axe.ts`) in every component test, `renderWithProviders` from
  `src/shared/test/render.tsx`.
- Copy comes verbatim from [contracts/ui.md](contracts/ui.md). Fields come only from
  [contracts/orders-read-api.md](contracts/orders-read-api.md) and
  [contracts/notifications-api.md](contracts/notifications-api.md); no `currency`, `updatedAt`,
  step history or product name from Orders.
- Ids travel as GraphQL variables or through `URLSearchParams` / `encodeURIComponent`. Explanation
  and reason text are React text nodes only. No total computed client-side.
- Logging only through `src/shared/lib/logger.ts`; never log tokens, customer ids, order ids,
  explanations, reasons or product names.
- Commits: `feat(US-04): …` on `feature/US-04-my-orders`.

---

## Phase 1: Setup

**Purpose**: A green baseline and the orders feature's lazy page module.

- [x] T001 Confirm the branch is `feature/US-04-my-orders`, run `npm ci` and `npm run check` from the repository root (`package.json`), and record any pre-existing failure before changing code
- [x] T002 Create `src/features/orders/pages.ts` (doc comment "Lazy route pages of the orders feature.") re-exporting the existing placeholder `OrdersPage`; point the `orders` route in `src/app/routes.tsx` at `@/features/orders/pages`; reduce `src/features/orders/index.ts` to a doc-commented public surface without screens (it gains `ordersKeys` in T019); keep `src/app/routes.test.tsx` green

---

## Phase 2: Foundational (blocking)

**Purpose**: Pure helpers, the shared polling hook, the three Orders reads, the Notifications read,
the query keys and cache patcher, and the primitive changes. Every user story phase depends on
this.

**⚠️ CRITICAL**: No user story work can begin until this phase is complete.

### Shared helpers (R4, R14, data-model)

- [x] T003 [P] Write `src/shared/lib/time.test.ts`: `formatDate` ("2 Dec 2026" style, locale-aware via `Intl.DateTimeFormat(undefined, …)`), `formatDateTime` (date + `HH:MM`), `isToday` (today, yesterday, other year) and "—" for `null`, `""` and invalid ISO input; use fake system time
- [x] T004 Add `formatDate(iso)`, `formatDateTime(iso)` and `isToday(iso)` to `src/shared/lib/time.ts` per T003 (existing exports unchanged)
- [x] T005 [P] Write `src/shared/lib/orders.test.ts` covering: `shortOrderId` (`2ef4c203-…` → `2EF4C203`); `isPendingStatus` (unknown status is not pending); `statusWord` (Pending / Confirmed / Cancelled / Unknown); `itemCount` (sum of quantities, `null` for `null` items); `statusChangeMessage` ("Order {SHORT} is now confirmed" / "… is now cancelled" / "… status changed"); `buildOrderTimeline` for every row of the data-model "TimelineStep" table (PENDING waiting step with source "We are confirming payment and stock", CONFIRMED, CANCELLED with and without `refundedAt`, unknown status, `placedAt = null` → time "—") and that no other step is ever produced; `deriveOrderNotices` (first `ORDER_FAILURE_EXPLANATION` and first `PAYMENT_REFUNDED` win, foreign `customerId` or `orderId` ignored, unknown types ignored); `cancellationOutcome` (`explained` with the label "Written by the assistant from the order events", `reason`, `plain`, `""` reason → `plain`); `dedupeOrders` (flatten pages, first occurrence by `orderId` wins, foreign `customerId` dropped)
- [x] T006 Create `src/shared/lib/orders.ts` with the pure helpers of T005 (signatures from [contracts/orders-module.md](contracts/orders-module.md); `buildOrderTimeline` returns the `RailStep[]` type of `src/shared/ui/OrderRail.tsx`)
- [x] T007 [P] Write `src/shared/lib/usePendingPolling.test.tsx` (fake timers, real `QueryClient`): inactive → `refetchInterval` returns `false` and `isPolling` is false; active → 3 s for ten checks, then 6 s, 12 s, 15 s (via `pendingPollDelay` of `src/shared/lib/polling.ts`); a change of `watch` restarts at 3 s; `focusManager.setFocused(true)` restarts at 3 s; a query in `error` returns `false`; `isPolling` false while the document is hidden
- [x] T008 Create `src/shared/lib/usePendingPolling.ts` (`usePendingPolling({ active, watch })` → `{ refetchInterval, isPolling }`, R4) to pass T007

### Orders read API ([contracts/orders-read-api.md](contracts/orders-read-api.md), R2, R3, R5)

- [x] T009 [P] Extend `src/shared/test/handlers/orders.ts` with recording scenario factories (fake UUIDs and amounts): `MyOrders` — mixed page (PENDING, CONFIRMED, CANCELLED), two pages with `hasNextPage`, a shifted second page that repeats an order, an ADMIN page with a foreign-customer order, empty, unknown status, an order with `placedAt/items/totalAmount = null`, `FORBIDDEN`, `SERVICE_UNAVAILABLE` with a request id, invalid body; `PendingOrders` — pending ids, then without a given id; `OrderDetail` — confirmed, pending, pending that flips to CONFIRMED or CANCELLED after n reads, cancelled with reason `"payment failed: card declined"` and with `""`, missing details, `null`, foreign customer, `BAD_USER_INPUT`, `FORBIDDEN`, 5xx, invalid body. Handlers match on `operationName` and expose the recorded variables
- [x] T010 [P] Extend `src/shared/api/services/orders.contract.test.ts` for `listMyOrders`, `listPendingOrderIds` and `getOrderDetail`: valid fixtures parse (nullable fields, unknown status kept as text), every error answer of the contract's table maps to the documented error (`UNAUTHENTICATED` reaches `handleUnauthorized` only), invalid bodies → `invalidResponse`, and each request carries ids only in `variables` (the query document contains no id); existing `placeOrder`/`getOrder` tests unchanged
- [x] T011 Add `ORDERS_PAGE_SIZE`, `PENDING_WATCH_LIMIT`, `OrderStatusFilter`, the `OrderSummary`/`OrdersPage`/`OrderDetail`/`OrderItem` zod schemas and types, and `listMyOrders`, `listPendingOrderIds`, `getOrderDetail` (the `MyOrders`, `PendingOrders`, `OrderDetail` documents verbatim from the contract, through `graphqlQuery`, abortable) to `src/shared/api/services/orders.ts`; existing exports unchanged

### Notifications read API ([contracts/notifications-api.md](contracts/notifications-api.md), R8)

- [x] T012 [P] Create `src/shared/test/handlers/notifications.ts` with recording scenario factories for `GET */api/notifications`: `withExplanation`, `withTwoExplanations` (newest first), `withRefund`, `reasonOnly` (no matching items), `foreignCustomer`, `markupMessage` (`<b>card</b> declined`), `explanationAfter(n)`, `failure(status)`, `timeout`, `invalidBody`; items include the advisory fields (`suggestedAction`, `source`, `confidence`, `promptVersion`) so stripping can be tested
- [x] T013 [P] Create `src/shared/api/services/notifications.contract.test.ts`: query string built with `URLSearchParams` (`customerId`, `orderId`, `limit`), `auth: 'session'`, valid page parses, unknown `type` kept, advisory fields and `channel`/`status`/`sourceEventId` stripped from the parsed items, `401` → `handleUnauthorized`, `403`/`422`/`503`/timeout/invalid body → typed errors
- [x] T014 Add the `NotificationItem`/`NotificationsPage` zod schemas and `listNotifications(filters, { signal })` to `src/shared/api/services/notifications.ts` (safe GET read with the default timeout, using the existing `notificationsPaths.list()`)

### Orders feature cache (data-model "Query keys", R3)

- [x] T015 [P] Create `src/features/orders/ordersKeys.ts` on `ORDERS_QUERY_ROOT` with `all`, `lists(customerId)`, `list(customerId, tab)`, `pendingWatch(customerId)`, `detail(orderId)`, `orderNotifications(orderId)`, `product(productId)`; export it from `src/features/orders/index.ts`
- [x] T016 [P] Write `src/features/orders/lib/applyOrderUpdate.test.ts`: patches the matching row in every cached tab and page of `lists(customerId)` in place (never removes or reorders a row, also when the new status no longer matches the tab), leaves other rows and other customers' caches untouched, and sets `detail(orderId)`
- [x] T017 Create `src/features/orders/lib/applyOrderUpdate.ts` (`applyOrderUpdate(queryClient, order)`) to pass T016

### Primitives ([contracts/ui.md](contracts/ui.md#primitives), R10, R14)

- [x] T018 [P] Write `src/shared/ui/Tabs.test.tsx`: `role="tablist"` labelled by `label`, `aria-selected`, `aria-controls={panelId}`, one tab stop (roving `tabIndex`), ArrowRight/ArrowLeft wrap and select, Home/End, click selects, selected state not by colour alone; axe
- [x] T019 Create `src/shared/ui/Tabs.tsx` (props `label`, `tabs: {id,label}[]`, `selected`, `onSelect`, `panelId`; automatic activation; 44 px min height; tokens only: spruce underline + `spruce-tint` + selected weight)
- [x] T020 [P] Write `src/shared/ui/UpdatingIndicator.test.tsx`: visible word "Updating", dot `aria-hidden`, not a live region, pulse class only under `motion-safe`; axe
- [x] T021 Create `src/shared/ui/UpdatingIndicator.tsx` to pass T020
- [x] T022 [P] Extend `src/shared/ui/OrderRail.test.tsx`: a step dated today shows `HH:MM`; a step on another day shows `formatDateTime`; `null` time shows "—"; existing tests unchanged; axe
- [x] T023 Change `src/shared/ui/OrderRail.tsx` to show the date with the time when the step is not today (props unchanged), using `isToday`/`formatDateTime` from `src/shared/lib/time.ts`
- [x] T024 Add `Tabs`, `UpdatingIndicator` and a dated `OrderRail` (pending, confirmed, cancelled with refund, older-than-today) to `src/app/styleguide/StyleguidePage.tsx`; document both new primitives and the `OrderRail` change in `docs/design-system.md` and `src/shared/ui/README.md`

**Checkpoint**: Helpers, API functions, cache patcher and primitives tested; user stories can start.

---

## Phase 3: User Story 1 - See my orders (Priority: P1) 🎯 MVP

**Goal**: `/orders` lists the signed-in customer's own orders, newest first, with URL tabs and
"Load more", in four states (FR-001 to FR-006, FR-025, FR-026, FR-028).

**Independent Test**: Sign in as a customer with pending, confirmed and cancelled orders; open
Orders; switch tabs; reload on a tab; load a second page; repeat with an ADMIN token whose answer
contains a foreign order.

### Tests for User Story 1

- [x] T025 [P] [US1] Write `src/features/orders/hooks/useOrdersTab.test.tsx`: no `?tab` → All; `active`/`confirmed`/`cancelled` → `PENDING`/`CONFIRMED`/`CANCELLED` filter; unknown value → All; selecting a tab pushes a history entry (`replace: false`) and All removes the parameter
- [x] T026 [P] [US1] Write `src/features/orders/hooks/useOrdersList.test.tsx`: sends the session `customerId`, `status` (omitted for All), `limit: 20`, `offset: 0` as variables; drops a foreign-customer row; de-duplicates a repeated order across pages; next `offset` counts received items before filtering; `hasNextPage: false` → no more pages; no session `customerId` → no request and empty rows; exposes the id of the first new row after a page arrives; query key includes the customer id and the tab
- [x] T027 [P] [US1] Write `src/features/orders/components/OrderRow.test.tsx`: one link to `/orders/{orderId}` with accessible name "Order {SHORT}, {status word}, placed {date}, {n} items, total {amount}"; "1 item" singular; `<time>` with the ISO date; "Not available yet" for missing placement data; unknown status → "Unknown" badge; link carries `{ fromTab }` navigation state; 44 px target; axe
- [x] T028 [P] [US1] Write `src/features/orders/components/OrdersEmpty.test.tsx`: All copy with "Go to the shop" (`/`); Active/Confirmed/Cancelled copy with "Show all orders" and "Go to the shop"; axe
- [x] T029 [P] [US1] Replace `src/features/orders/OrdersPage.test.tsx` (placeholder tests removed): heading "Your orders" receives focus on navigation; tabs labelled "Filter orders" with the panel holding the list; skeleton only after 300 ms; success rows newest first in API order; empty per tab; error "We couldn't load your orders" with Retry and "Reference {id}"; `FORBIDDEN` → "This account can't view orders" without Retry; invalid body → error state; tab in URL survives a re-render from `?tab=cancelled`; "Load more orders" appends without duplicates, is `aria-busy` while fetching, moves focus to the first new row's link and disappears when there are no more; a failed page shows "We couldn't load more orders" with Retry and keeps the rows; axe in every state; no horizontal overflow classes at 360 px (`min-w-0`, wrapping)

### Implementation for User Story 1

- [x] T030 [P] [US1] Create `src/features/orders/hooks/useOrdersTab.ts` (`useSearchParams`, R10) to pass T025
- [x] T031 [US1] Create `src/features/orders/hooks/useOrdersList.ts` (`useInfiniteQuery` on `ordersKeys.list`, `listMyOrders`, `dedupeOrders`, customer scoping from `useSession().profile.customerId`, first-new-row focus target, R2, R6, R11) to pass T026
- [x] T032 [P] [US1] Create `src/features/orders/components/OrderRow.tsx` (`StatusBadge`, `formatDate`, `itemCount`, `formatAmount`, `shortOrderId`) to pass T027
- [x] T033 [P] [US1] Create `src/features/orders/components/OrdersEmpty.tsx` (`EmptyState`) to pass T028
- [x] T034 [US1] Create `src/features/orders/components/OrderList.tsx`: `ul` of `OrderRow`, "Load more orders" button (`Button`, busy state), inline danger `Alert` for a failed page with Retry, focus on the first new row's link (depends on T032)
- [x] T035 [US1] Replace the placeholder `src/features/orders/OrdersPage.tsx` with the list page (`Tabs`, `OrderList`, `OrdersEmpty`, `Skeleton` via `useDelayedFlag`, `ErrorState` with reference, `FORBIDDEN` variant) to pass T029; keep `src/features/orders/pages.ts` exporting it

**Checkpoint**: US1 works on its own: the Orders page shows real, scoped data with tabs and paging.

---

## Phase 4: User Story 3 - Understand an order (Priority: P1)

**Goal**: `/orders/:orderId` shows the order's heading, placed date, items with names, total and a
timeline from documented times; unknown, malformed and foreign ids share one not-found state; the
placed screen links here (FR-007 to FR-011, FR-025, FR-028).

**Independent Test**: Open a confirmed order and check items, total and timeline; open a pending
order and see the waiting step; open an unknown UUID, `not-a-uuid` and a foreign order and see the
same "Order not found"; follow "View order" from the placed screen.

### Tests for User Story 3

- [x] T036 [P] [US3] Write `src/features/orders/hooks/useOrder.test.tsx` (non-polling behaviour): malformed id → `notFound` with no request; `null`, `BAD_USER_INPUT` and a foreign `customerId` → the same `notFound`; no session `customerId` → `notFound` without a request; `FORBIDDEN` → forbidden; 5xx/invalid → error with request id; success → order under `ordersKeys.detail(orderId)`; Retry refetches after `notFound`
- [x] T037 [P] [US3] Write `src/features/orders/hooks/useProductNames.test.tsx`: one read per distinct `productId` under `ordersKeys.product(id)`; name on success; neutral "Product {SHORT PRODUCT ID}" while loading, on `404` (no retry) and on failure; never throws
- [x] T038 [P] [US3] Write `src/features/orders/components/OrderItems.test.tsx`: each item shows name or neutral reference, "Qty {n}", "Unit price {amount}", "Subtotal {amount}" exactly as returned; "Total {amount}" from `totalAmount` (a fixture whose subtotals do not add up proves no client-side sum); `items = null` → info `Alert` "Order details will appear shortly" and no total; axe
- [x] T039 [P] [US3] Write `src/features/orders/OrderDetailPage.test.tsx` (static states): `h1` "Order {SHORT}" focused on navigation with `StatusBadge`; "Placed {formatDateTime}" or "Not available yet"; sections with `h2`; timeline `ol` labelled "Order timeline" for confirmed ("Order placed", "Confirmed" with times) and pending (waiting step, no other steps); missing-details notice with status and timeline still shown; skeleton after 300 ms; not-found copy, Retry and "Back to orders" for unknown, malformed (no request) and foreign ids; error state with reference; `FORBIDDEN` copy; "Back to orders" returns to `?tab=` from navigation state, else All; no cancel button; axe in every state
- [x] T040 [P] [US3] Update `src/features/checkout/OrderPlacedPage.test.tsx`: primary link "View order" goes to `/orders/{orderId}`; secondary "All orders" goes to `/orders`

### Implementation for User Story 3

- [x] T041 [US3] Create `src/features/orders/hooks/useOrder.ts` (UUID check, `getOrderDetail`, scoping and not-found rules of R5/R6; no polling yet) to pass T036
- [x] T042 [P] [US3] Create `src/features/orders/hooks/useProductNames.ts` (`useQueries` with `getProduct`, `staleTime` 5 min, no retry on `404`, R7) to pass T037
- [x] T043 [P] [US3] Create `src/features/orders/components/OrderItems.tsx` (stable row height so names arriving cause no layout shift) to pass T038
- [x] T044 [US3] Create `src/features/orders/OrderDetailPage.tsx` (summary, items, `OrderRail` from `buildOrderTimeline(order, null)`, four states plus not-found, one column under 768 px and two from 768 px) to pass T039; export it from `src/features/orders/pages.ts`
- [x] T045 [US3] Add the `orders/:orderId` route (inside `RequireSession`, lazy from `@/features/orders/pages`, after `orders/placed/:orderId`) to `src/app/routes.tsx` and cover it in `src/app/routes.test.tsx` (signed-out → sign-in with return path; `/orders/placed/{id}` still reaches the placed screen)
- [x] T046 [US3] Change `src/features/checkout/OrderPlacedPage.tsx`: "View order" → `/orders/{orderId}` (encoded) and secondary "All orders" → `/orders` (FR-011) to pass T040

**Checkpoint**: US1 and US3 work: list → detail → back, and placed screen → detail.

---

## Phase 5: User Story 2 - Follow a pending order until it is decided (Priority: P1)

**Goal**: While a visible order is PENDING, the detail and the list check for changes on the shared
schedule, show "Updating", patch the order in place, announce each change once, pause while
hidden, and stop on error with Retry (FR-019 to FR-023).

**Independent Test**: Open a pending order (and the list with a pending row); let the mock flip it
to CONFIRMED; the badge, rail and announcement change without reload and checking stops.

### Tests for User Story 2

- [x] T047 [P] [US2] Write `src/features/orders/hooks/useStatusAnnouncements.test.tsx`: first sight never announces; a change announces "Order {SHORT} is now confirmed" / "… is now cancelled" once; a repeated equal status does not announce; unknown new status → "… status changed"; two changes in one render are joined into one message; keyed by `orderId` across paging and tab changes
- [x] T048 [P] [US2] Write `src/features/orders/hooks/useOrdersLiveStatus.test.tsx` (fake timers): no watch request when no visible row is PENDING or the only non-final status is unknown; one `PendingOrders` request per tick whatever the number of pending rows; a pending id missing from the watch is read once with `OrderDetail` and patched in place through `applyOrderUpdate` (the row stays on the Active tab); still-pending ids are not read; 3 s → back-off → 15 s; restart at 3 s after a change and on focus; no requests while hidden; a failed watch or read stops checking and exposes the error and a `retry` that restarts at the fast interval
- [x] T049 [P] [US2] Extend `src/features/orders/hooks/useOrder.test.tsx` with polling: a PENDING order is re-read after 3 s and on the back-off schedule; reading CONFIRMED stops polling; each answer goes through `applyOrderUpdate` so a cached list row agrees; hidden tab → no reads; focus → immediate read; a failed poll stops polling and keeps the last order with a check error; unmount aborts the in-flight read
- [x] T050 [P] [US2] Extend `src/features/orders/OrdersPage.test.tsx` with live status: "Updating" shown only while a visible row is pending; a row turning CONFIRMED updates its badge without moving and the polite `role="status"` region announces it once; a background failure shows "We couldn't check for updates" with Retry above the kept list and hides "Updating"; axe in the live and check-failure states
- [x] T051 [P] [US2] Extend `src/features/orders/OrderDetailPage.test.tsx` with live status: pending order shows "Updating"; after the flip the badge and rail show "Confirmed" with its time, the announcement fires once and no further request is made in the next 60 s of fake time; check failure → inline `Alert` with Retry, order kept; under `prefers-reduced-motion` the pulse classes are `motion-safe` only; axe

### Implementation for User Story 2

- [x] T052 [P] [US2] Create `src/features/orders/hooks/useStatusAnnouncements.ts` (ref `Map<orderId, status>`, `statusChangeMessage`, R9) to pass T047
- [x] T053 [US2] Create `src/features/orders/hooks/useOrdersLiveStatus.ts` (`ordersKeys.pendingWatch`, `listPendingOrderIds`, `usePendingPolling`, `refetchIntervalInBackground: false`, changed-id reads via `getOrderDetail` into `ordersKeys.detail`, `applyOrderUpdate`, R3, R12) to pass T048
- [x] T054 [US2] Add polling to `src/features/orders/hooks/useOrder.ts` (`usePendingPolling` with `active` = PENDING and `watch` = status, `refetchIntervalInBackground: false`, `applyOrderUpdate` on each answer, check-error state after first success, R5, R12) to pass T049
- [x] T055 [US2] Wire live status into `src/features/orders/OrdersPage.tsx` (`useOrdersLiveStatus`, `useStatusAnnouncements` on the visible rows, one polite live region, `UpdatingIndicator` beside the heading, check-failure `Alert` with Retry and reference) to pass T050
- [x] T056 [US2] Wire live status into `src/features/orders/OrderDetailPage.tsx` (`useStatusAnnouncements` on the order, live region, `UpdatingIndicator`, check-failure `Alert`) to pass T051

**Checkpoint**: The core promise works: pending orders update by themselves on both pages, and
checking stops when nothing is pending, the tab is hidden, or a check fails.

---

## Phase 6: User Story 4 - Understand why an order was cancelled (Priority: P2)

**Goal**: A cancelled order shows the assistant's explanation (labelled), else the reason, else a
neutral message; a failed lookup falls back silently; an order turning CANCELLED on screen picks up
the explanation; a refund adds a "Payment refunded" step (FR-009, FR-012 to FR-017).

**Independent Test**: Open a cancelled order with an explanation, one with only a reason and one
with neither; make the notifications request fail; watch a pending order become CANCELLED.

### Tests for User Story 4

- [x] T057 [P] [US4] Write `src/features/orders/hooks/useOrderNotices.test.tsx`: no request unless the order is CANCELLED; one `GET /api/notifications` with `customerId`, `orderId`, `limit=20`; newest explanation used; foreign items ignored; refund time derived; failure/timeout/invalid body → no explanation, no error state, `logger.warn` called with status and code only (no message, ids or text); `401` → `handleUnauthorized`; when the order turned CANCELLED on screen, re-checks every 5 s at most 3 times and stops as soon as an explanation is found (`explanationAfter(n)`); a page opened already cancelled reads once
- [x] T058 [P] [US4] Write `src/features/orders/components/OrderOutcome.test.tsx`: `explained` shows the label "Written by the assistant from the order events" and the text; `<b>card</b> declined` appears as literal characters (no `b` element); `reason` shows "This order was cancelled" and the reason; `plain` shows only "This order was cancelled"; advisory fields never rendered; long text wraps (`break-words`, max 65 ch); axe
- [x] T059 [P] [US4] Extend `src/features/orders/OrderDetailPage.test.tsx` with cancellation: explanation, reason-only and neutral variants; notifications failure keeps the order page; refund notification adds "Payment refunded" with its time to the rail; a pending order flipping to CANCELLED shows the explanation once `explanationAfter(2)` returns it, without reload; axe

### Implementation for User Story 4

- [x] T060 [US4] Create `src/features/orders/hooks/useOrderNotices.ts` (`ordersKeys.orderNotifications`, `listNotifications`, `deriveOrderNotices`, `cancellationOutcome`, bounded re-checks, R8) to pass T057
- [x] T061 [P] [US4] Create `src/features/orders/components/OrderOutcome.tsx` (text nodes only) to pass T058
- [x] T062 [US4] Wire `useOrderNotices` into `src/features/orders/OrderDetailPage.tsx`: Outcome section for CANCELLED, `refundedAt` passed to `buildOrderTimeline`, "turned cancelled" signal from the observed status change, to pass T059

**Checkpoint**: Cancelled orders explain themselves, and no text appears that the platform did not
provide.

---

## Phase 7: User Story 5 - Order again (Priority: P3)

**Goal**: From a CONFIRMED or CANCELLED order with items, put still-available items in the cart at
current prices and report what was skipped (FR-018, R13).

**Independent Test**: From a cancelled order with one available and one sold-out product, choose
"Order again" and check the cart and the message.

### Tests for User Story 5

- [x] T063 [P] [US5] Write `src/features/orders/hooks/useOrderAgain.test.tsx`: fresh product reads (`staleTime: 0`) per item; available items added to the cart store (`src/shared/store/cart`) with the order quantity capped by stock and the current catalog price (not `unitPrice` from the order); skipped when gone (`404`), unpriced, sold out or the read failed; all skipped → nothing added; phase `idle → running → done`; never sends a request to Orders (MSW would fail on an unhandled `POST /api/orders`)
- [x] T064 [P] [US5] Write `src/features/orders/components/OrderAgain.test.tsx`: button "Order again" busy while running; result `Alert` "Added {n} items to your cart" with link "Go to your cart"; "Couldn't add: {labels}" for skipped items; "None of these products can be ordered right now" when all skipped; not rendered for PENDING, unknown status or orders without items; axe

### Implementation for User Story 5

- [x] T065 [US5] Create `src/features/orders/hooks/useOrderAgain.ts` (`queryClient.fetchQuery` on `ordersKeys.product`, `priceOf`, cart store `add`) to pass T063
- [x] T066 [P] [US5] Create `src/features/orders/components/OrderAgain.tsx` to pass T064
- [x] T067 [US5] Add the Order again section to `src/features/orders/OrderDetailPage.tsx` (CONFIRMED or CANCELLED with items only) and a page-level test in `src/features/orders/OrderDetailPage.test.tsx`

**Checkpoint**: All five stories work independently.

---

## Phase 8: Polish & Cross-Cutting Concerns

**Purpose**: One polling mechanism documented, docs complete, the critical flow covered end to
end, and the acceptance run.

- [x] T068 [P] Write `docs/adr/0005-polling-for-live-order-status.md` (polling as the current mechanism, the `pendingPollDelay` schedule, pause-when-hidden, stop-on-error, the pending-watch request; moving to push requires a new ADR, FR-024) and add it to `docs/adr/README.md`
- [x] T069 Migrate `src/features/checkout/hooks/usePlacedOrder.ts` to `usePendingPolling` and `statusWord`/`shortOrderId` from `src/shared/lib/orders.ts` (remove its local copies); `src/features/checkout/hooks/usePlacedOrder.test.tsx` and `src/features/checkout/OrderPlacedPage.test.tsx` pass unchanged
- [x] T070 [P] Update `README.md` (feature list: My orders), `src/features/README.md` (`orders` entry no longer a placeholder: screens, hooks, keys) and `src/shared/lib/README.md` (`orders.ts` helpers, `usePendingPolling`, `time.ts` additions)
- [x] T071 [P] Final pass on `docs/api-assumptions.md`: A-17 (no step history), A-18 (notifications newest first, several explanations), A-19 (no product name in Orders) and the verified-facts section match what was built; A-06/A-16 still referenced for the missing currency
- [x] T072 [P] Extend `e2e/support/orders.ts` with `page.route` mocks for `MyOrders`, `PendingOrders` and `OrderDetail` (pending order flips to CONFIRMED on the second read; cancelled with explanation; cancelled with reason; unknown UUID → `null`) and create `e2e/support/notifications.ts` for `GET /api/notifications`
- [x] T073 Write `e2e/orders.spec.ts` covering the five quickstart e2e steps: list with three rows + axe; Cancelled tab in URL, reload, Back; pending → confirmed without reload, announcement, no GraphQL requests in the next 20 s; explanation, reason, `/orders/not-a-uuid` and unknown UUID → "Order not found"; no horizontal scroll at 360 px on both pages
- [x] T074 Privacy and contract audit: search `src/features/orders`, `src/shared/lib/orders.ts`, `src/shared/lib/usePendingPolling.ts` and `src/shared/api/services/notifications.ts` for `console`, `dangerouslySetInnerHTML`, string-built GraphQL ids, logged ids or text, hex colours, arbitrary px and inline styles; fix any finding
- [x] T075 Run `npm run check` and `npm run e2e`; confirm in the build output that the `features/orders/pages` chunk is ≤ 100 kB gzipped and the initial bundle is unchanged (≤ 200 kB)
- [x] T076 Manual acceptance against the compose stack per [quickstart.md](quickstart.md) "Manual" steps 1–7 (SC-001 to SC-008) and take the PR screenshots listed there (list: each tab, empty, error; detail: pending, confirmed, cancelled with explanation, with reason, not found, details pending; Order again results)

---

## Dependencies & Execution Order

### Phase dependencies

- **Setup (Phase 1)**: none.
- **Foundational (Phase 2)**: after Setup; blocks every story.
- **US1 (Phase 3)**: after Phase 2.
- **US3 (Phase 4)**: after Phase 2; independent of US1 except that the "Back to orders" link and
  the row link meet in the app (both can be tested alone).
- **US2 (Phase 5)**: after US1 and US3 (it adds live status to both pages and extends their hooks).
- **US4 (Phase 6)**: after US3 (detail page); its "turned cancelled" scenario (T059) needs US2's
  polling.
- **US5 (Phase 7)**: after US3 only.
- **Polish (Phase 8)**: after the stories wanted for the release; T069 needs T008; T073 needs US1–US4.

### Story dependencies

- **US1 (P1)**: Foundational only.
- **US3 (P1)**: Foundational only.
- **US2 (P1)**: US1 + US3.
- **US4 (P2)**: US3 (+ US2 for the on-screen transition).
- **US5 (P3)**: US3.

### Within each phase

- Tests first, failing; then hooks; then components; then page wiring.
- Tasks editing the same file run in order: `OrdersPage.tsx` T035 → T055; `OrderDetailPage.tsx`
  T044 → T056 → T062 → T067; `useOrder.ts` T041 → T054; `OrderDetailPage.test.tsx` T039 → T051 →
  T059 → T067.

## Parallel Opportunities

- Phase 2: T003, T005, T007, T009, T010, T012, T013, T015, T016, T018, T020, T022 are all
  different files and can start together; each implementation task follows its own test.
- US1 and US3 can be built in parallel after Phase 2; US5 can run beside US2/US4.
- Every phase's test tasks marked [P] can be written together.

### Parallel example: Foundational (Phase 2)

```text
Together: T003 time.test.ts · T005 orders.test.ts · T007 usePendingPolling.test.tsx ·
          T009 handlers/orders.ts · T012 handlers/notifications.ts · T015 ordersKeys.ts ·
          T018 Tabs.test.tsx · T020 UpdatingIndicator.test.tsx · T022 OrderRail.test.tsx
Then:     T004 · T006 · T008 · T011 · T014 · T017 · T019 · T021 · T023 → T024
```

### Parallel example: User Story 1 (Phase 3)

```text
Together: T025 useOrdersTab.test · T026 useOrdersList.test · T027 OrderRow.test ·
          T028 OrdersEmpty.test · T029 OrdersPage.test
Then:     T030 useOrdersTab · T032 OrderRow · T033 OrdersEmpty (parallel) and T031 useOrdersList
          → T034 OrderList → T035 OrdersPage
```

### Parallel example: User Story 3 (Phase 4)

```text
Together: T036 useOrder.test · T037 useProductNames.test · T038 OrderItems.test ·
          T039 OrderDetailPage.test · T040 OrderPlacedPage.test
Then:     T041 useOrder · T042 useProductNames · T043 OrderItems (parallel) → T044 page → T045 route;
          T046 placed-screen link at any time after T040
```

### Parallel example: User Story 2 (Phase 5)

```text
Together: T047 useStatusAnnouncements.test · T048 useOrdersLiveStatus.test · T049 useOrder.test ·
          T050 OrdersPage.test · T051 OrderDetailPage.test
Then:     T052 · T053 · T054 → T055 · T056
```

### Parallel example: User Stories 4 and 5

```text
Together: T057 useOrderNotices.test · T058 OrderOutcome.test · T063 useOrderAgain.test ·
          T064 OrderAgain.test
Then:     T060 · T061 · T065 · T066 → T062 → T067 (same page file, in order)
```

## Implementation Strategy

### MVP first (US1 only)

1. Phases 1 and 2.
2. Phase 3 (US1). **Stop and validate**: the Orders page replaces the placeholder with real,
   customer-scoped data, tabs and paging.

### Incremental delivery

1. Setup + Foundational → helpers, API and primitives ready.
2. US1 → validate the list.
3. US3 → validate the detail and the placed-screen link.
4. US2 → validate live status on both pages (the story's core promise; the e2e "watch its status
   change" flow becomes possible).
5. US4 → validate the three cancellation outcomes.
6. US5 → validate Order again.
7. Polish → ADR 0005, docs, e2e, `npm run check` + `npm run e2e`, manual acceptance, one PR
   (`feat(US-04): my orders with live status`) with the screenshots.

## Notes

- `[P]` tasks touch different files and depend on no unfinished task.
- Never compute a total, invent a field or name a step the platform does not report.
- Never retry a failed background check silently; never place an order from "Order again".
- Commit after each task or logical group, with the gate green.
