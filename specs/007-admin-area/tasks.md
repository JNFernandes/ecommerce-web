---
description: 'Task list for US-07 Admin area (read-only)'
---

# Tasks: US-07 Admin area (read-only)

**Input**: Design documents from `specs/007-admin-area/`

**Prerequisites**: [plan.md](plan.md), [spec.md](spec.md), [research.md](research.md) (R1–R17),
[data-model.md](data-model.md), [contracts/](contracts/), [quickstart.md](quickstart.md)

**Tests**: Required. The constitution (XI, XII) asks for happy-path and edge tests for every new or
changed module, an axe check in every component test, a contract test per consumed API, and an
e2e test for each critical flow ("admin sign-in"). Test tasks come before the code they cover in
each phase. Write them first and see them fail.

**Organization**: One phase per user story, in the plan's delivery order: US3 (guard, P1) first,
because every page relies on it, then US1 (all orders, P1), US2 (AI usage, P1), US4 (range
validation, P2) and US5 (Overview, P2). The usage page (`AdminUsagePage.tsx`) grows in US2 and
US4. The Overview depends on the hooks of US1 and US2 being available as API calls only, not as
screens.

## Format: `[ID] [P?] [Story] Description`

- **[P]**: Can run in parallel (different files, no dependency on an unfinished task)
- **[Story]**: US1 See every order on the platform (P1), US2 See how much the assistant is used
  and what it costs (P1), US3 Admin-only access, enforced by the services (P1), US4 Friendly date
  range validation (P2), US5 Overview at a glance (P2)

## Rules that apply to every task

- After every task, run `npm run check` (lint with zero warnings, format, typecheck, coverage ≥ 80%
  on `src/features` and `src/shared`, build budgets). Never move on with a failing gate.
- Layers: `app → features → shared`. `src/features/admin` imports only `@/shared/*`, never
  `@/features/orders` (lint-enforced). Code both features need moves to `shared` (T008–T010).
  Components render only; hooks own queries, URL updates and derived state. One key factory:
  `src/features/admin/adminKeys.ts`, built on `ORDERS_QUERY_ROOT` and `AI_USAGE_QUERY_ROOT`.
- Lazy loading (R2): admin screens are reachable only through `React.lazy` in
  `src/app/AdminRoute.tsx` and `src/app/AdminPageRoute.tsx`, never a route-level `lazy`, so a
  customer never fetches the `admin` chunk. All pages are exported from
  `src/features/admin/pages.ts` (one chunk).
- State: server data only in TanStack Query; status filter, range and grouping only in the URL; the
  range draft only in `UsageRangeForm`. Nothing in Zustand or browser storage.
- Read-only (FR-006): no mutation call, no confirm, cancel, export or edit control anywhere.
- Contract: only `AdminOrders` (`orders` without `customerId`), the existing `OrderDetail` and
  `GET /api/ai/usage/summary` with `from`, `to` and `groupBy` always sent
  ([contracts/admin-api.md](contracts/admin-api.md)). Every response is validated with zod; an
  invalid body is the error state. `estimatedCostUsd` is a string, never parsed, never rounded;
  totals come from `totals`, never summed. Unknown status → `StatusBadge` neutral fallback
  ("Unknown", R17); unknown grouping or key → plain text.
- Forbidden (R8): when the latest attempt failed with `forbidden`, the view state is `forbidden`
  even if older data exists, and components receive no rows, tiles or groups. `unauthorized` is
  never a view state (the central `handleUnauthorized` already ran). No retry after `401`/`403`.
- Copy comes verbatim from [contracts/ui.md](contracts/ui.md) and research R7/R9, and lives in
  `src/features/admin/lib/copy.ts`. No status number, error code or service text is ever shown.
- Logging only through `src/shared/lib/logger.ts`; nothing admin-specific is logged. Never customer
  ids, order contents, tokens or usage values (FR-044).
- Tests: MSW for HTTP (unhandled requests fail; use `server.use` from `src/shared/test/server.ts`
  and the builders in `src/shared/test/handlers/admin.ts` / `orders.ts`), query by role and name,
  names like `should_show_the_cost_exactly_as_returned`, fake timers and `vi.setSystemTime` instead
  of sleeps (300 ms skeleton, UTC today, polling), fake fixtures and fake UUIDs
  (`00000000-0000-4000-8000-0000000000NN`), obviously fake model ids (`claude-sonnet-fake`),
  `expectNoAxeViolations` (`src/shared/test/axe.ts`) in every component test,
  `renderWithProviders` from `src/shared/test/render.tsx`.
- Design system: `shared/ui` primitives and tokens only; no hex, arbitrary px or inline styles
  (bar widths are SVG attributes). A new primitive updates `docs/design-system.md`,
  `src/app/styleguide/StyleguidePage.tsx` and `src/shared/ui/README.md` in the same task. Status is
  colour + icon + word; targets 44×44 px; layouts work from 360 px; tables scroll in `TableScroll`.
- Commits: `feat(US-07): …` on `feature/US-07-admin-area`.

---

## Phase 1: Setup

**Purpose**: A green baseline and the cross-repo dependency started early.

- [x] T001 Confirm the branch is `feature/US-07-admin-area`, run `npm ci` and `npm run check` from the repository root (`package.json`), and record any pre-existing failure before changing code
- [x] T002 [P] In the sibling repository `ecommerce-infra`, on a branch `chore/gateway-ai-usage-route` from `main`, add the `ai-usage` router to `gateway/dynamic/routes.yml` exactly as in [contracts/admin-api.md §7](contracts/admin-api.md#7-cross-repo-change-ecommerce-infra-separate-pr) (rule ``Path(`/api/ai/usage/summary`)``, middlewares `[rate-limit-ai, api, strip-ai]`, service `ai`, same `entryPoints` and field order as the existing routers) plus the line `/api/ai/usage/summary -> ai:8002/usage/summary` in the header comment; open the PR as `chore(gateway): route the AI usage summary`; verification: `curl -i localhost:8090/api/ai/usage/summary` answers `401`, not `404`. Only T085 waits on it (R1, FR-050)

---

## Phase 2: Foundational (blocking)

**Purpose**: The two reads with contract tests and MSW handlers, the shared helper split and hook
move, the feature skeleton (keys, failure mapping, copy, failure state, sub-nav, layout) and the
nested lazy routes. Every user story depends on this.

**⚠️ CRITICAL**: No user story work can begin until this phase is complete.

### Orders read for administrators (R3)

- [x] T003 [P] Extend `src/shared/api/services/orders.test.ts` and `src/shared/api/services/orders.contract.test.ts`: `listAllOrders({ offset: 0 })` posts the `AdminOrders` operation to `/api/graphql` with variables `{ limit: 20, offset: 0 }` and **no** `customerId` key; `status` is sent only when given (`PENDING`, `CONFIRMED`, `CANCELLED`); `limit` overrides the default; a fixture with all three statuses plus an unknown status (`ON_HOLD`) parses through `ordersPageSchema`; a `FORBIDDEN` GraphQL error becomes an `ApiError` with `messageKey: 'forbidden'`; `UNAUTHENTICATED` reaches only the central handler; `SERVICE_UNAVAILABLE` is retried within the bounded read policy then maps to `unavailable`; an invalid body is `invalidResponse`; the call aborts via `signal`
- [x] T004 Add `ADMIN_ORDERS_QUERY` (`query AdminOrders($status: OrderStatus, $limit: Int!, $offset: Int!)` with the selection of [contracts/admin-api.md §1](contracts/admin-api.md#1-all-orders-graphql-adminorders)) and `listAllOrders({ status?, offset, limit? }, { signal })` to `src/shared/api/services/orders.ts` per T003, reusing `ordersPageSchema` and `ORDERS_PAGE_SIZE`; doc comment: "Every order on the platform, for an ADMIN; the documented `orders` query without `customerId`"

### Usage summary read (R6)

- [x] T005 [P] Write `src/shared/api/services/aiUsage.contract.test.ts` and `src/shared/api/services/aiUsage.test.ts` per [contracts/admin-api.md §3 and §5](contracts/admin-api.md#3-usage-summary-get-apiaiusagesummary): the documented example parses for `groupBy` `day`, `model` and `kind`; `key: null`; `null` latencies, rates and guardrail blocks; the cost string keeps its digits (`"0.275142"`, `"12.000000"`); a numeric cost, a rate outside `[0, 1]`, a missing `totals`, a negative count and a malformed `from` are each rejected; an unknown `groupBy` string parses; `getUsageSummary({ from: '2026-11-28', to: '2026-12-04', groupBy: 'model' })` sends `GET /api/ai/usage/summary?from=2026-11-28&to=2026-12-04&groupBy=model` with the bearer token, `Accept: application/json` and an `X-Request-Id`; `403` → `forbidden`, `422` → `badRequest`, `503` retried then `unavailable` with the response's request id, `401` → central handler only, invalid body → `invalidResponse`; aborts via `signal`; `AI_USAGE_QUERY_ROOT` equals `['ai-usage']`, `USAGE_GROUPINGS` equals `['day', 'model', 'kind']`, `MAX_USAGE_RANGE_DAYS` is `90`
- [x] T006 Create `src/shared/api/services/aiUsage.ts` per T005 and [contracts/admin-module.md](contracts/admin-module.md#sharedapi): `aiUsagePaths.summary()`, `AI_USAGE_QUERY_ROOT`, `USAGE_GROUPINGS`, `UsageGrouping`, `MAX_USAGE_RANGE_DAYS`, `usageMeasuresSchema` / `usageGroupSchema` / `usageSummarySchema` with the rules of [data-model.md](data-model.md#usagemeasures-new-aiusagets) and their types, and `getUsageSummary` (query via `URLSearchParams`, `sendRequestId: true`, default timeout, safe read); module doc comment cites `ecommerce-ai/docs/observability.md` "Usage summary" and A-28

### MSW handlers (contracts/admin-api.md §6)

- [x] T007 [P] Create `src/shared/test/handlers/admin.ts`: `adminOrdersHandlers` (`allStatuses`, `paged(n)` serving `n` fake rows from several fake customer ids by `offset`/`limit` with correct `totalCount`/`hasNextPage`, `cancelledOnly`, `empty`, `forbidden`, `unavailable`, `invalid`, `unknownStatus`) matching only the `AdminOrders` operation and recording variables; `usageHandlers` (`byDay(7)`, `byModel` incl. a `null` key, `byKind` incl. an unknown kind, `noUsage`, `forbidden`, `rangeRefused` (422), `unavailable` (503 with `X-Request-Id: req-fake-usage-1`), `invalid`, `unauthorized`) recording the query string; reuse `RecordingHandler` / `untilRecorded` / fixtures from `src/shared/test/handlers/orders.ts`; document the module in `src/shared/test/README.md`

### Shared helper split and hook move (R4, R5)

- [x] T008 [P] Extend `src/shared/lib/orders.test.ts`: `uniqueOrders(pages)` flattens pages and keeps the first occurrence of each `orderId` across pages, keeps order, applies no customer filter; existing `dedupeOrders` assertions unchanged
- [x] T009 Add `uniqueOrders` to `src/shared/lib/orders.ts` per T008 and rebuild `dedupeOrders` as `uniqueOrders` + the customer filter (signature unchanged)
- [x] T010 Move `src/features/orders/hooks/useStatusAnnouncements.ts` and its test to `src/shared/lib/useStatusAnnouncements.ts` / `src/shared/lib/useStatusAnnouncements.test.ts` with unchanged behaviour; update the imports in `src/features/orders/OrdersPage.tsx` and `src/features/orders/OrderDetailPage.tsx` (and any other importer); document it in `src/shared/lib/README.md`; no file left under the old path

### Feature skeleton (R7, R14)

- [x] T011 [P] Write `src/features/admin/adminKeys.test.ts`: `adminKeys.orders(status)` = `['orders', 'admin', 'list', status ?? 'all']`, `ordersOverview()` = `['orders', 'admin', 'overview']`, `order(id)` = `['orders', 'admin', 'detail', id]`, `usage({ from, to, groupBy })` = `['ai-usage', 'summary', from, to, groupBy]`; order keys start with `ORDERS_QUERY_ROOT`, usage keys with `AI_USAGE_QUERY_ROOT`; no admin key equals a customer `ordersKeys` value
- [x] T012 Create `src/features/admin/adminKeys.ts` per T011
- [x] T013 [P] Create `src/features/admin/lib/copy.ts` with every user-visible string of [contracts/ui.md](contracts/ui.md) and research R7/R9 as named constants, plus small functions: `showingCount(shown, total)` → "Showing 40 of 132 orders", `noFilteredOrders(status)` → "No cancelled orders.", `orderTitle(shortId)`, `usageEmptyDescription(from, to)`, `usageAnnouncement(days, grouping)` → "Usage for 7 days, grouped by day", `newestSample(n, total)` → "On the newest 20 orders · 132 orders in total"; with a small test `src/features/admin/lib/copy.test.ts` for the functions
- [x] T014 [P] Write `src/features/admin/lib/failure.test.ts` (table test per R7): `forbidden` (REST `403` with code `HTTP_403`, GraphQL `FORBIDDEN`) → `forbidden`; `badRequest` → `rangeRefused`; `unavailable` → `unavailable` with `requestId`; `network`, `timeout` → `offline`; `invalidResponse`, `server`, unknown → `failed` with `requestId` when present; `unauthorized` → `null`; a non-`ApiError` → `failed`; the result never contains the error's message or code
- [x] T015 Create `src/features/admin/lib/failure.ts` per T014 (`AdminFailure` type and `adminFailure(error)`)
- [x] T016 [P] Write `src/features/admin/components/AdminFailureState.test.tsx` and create `src/features/admin/components/AdminFailureState.tsx`: wraps `ErrorState`; body copy per failure kind (`unavailable`, `offline`, `failed`, `rangeRefused`), a **Retry** button calling `onRetry`, "Reference: {requestId}" with Copy when present; renders nothing for `forbidden` (pages render `NoAccessState` themselves); no status or code text; axe
- [x] T017 [P] Write `src/features/admin/components/AdminNav.test.tsx` and create `src/features/admin/components/AdminNav.tsx` per R15: `<nav aria-label="Admin">` with `NavLink`s Overview (`/admin`, `end`), Orders (`/admin/orders`), AI usage (`/admin/ai-usage`); `aria-current="page"` on the current one, Orders also current on `/admin/orders/:id`; spruce-tint selected style; 44 px targets; wraps at 360 px; axe
- [x] T018 Write `src/features/admin/AdminLayout.test.tsx` and create `src/features/admin/AdminLayout.tsx`: renders `AdminNav` then `<Outlet />`; no heading of its own (each page owns its `h1`); axe
- [x] T019 Delete `src/features/admin/AdminPage.tsx` and `src/features/admin/AdminPage.test.tsx`; create placeholder pages `src/features/admin/AdminOverviewPage.tsx`, `AdminOrdersPage.tsx`, `AdminOrderPage.tsx`, `AdminUsagePage.tsx` (each only `<title>` and a focusable `h1` per [contracts/ui.md](contracts/ui.md): "Admin" / "Admin overview", "All orders" / "All orders · Admin", "Order {short}" / "Order {short} · Admin", "AI usage" / "AI usage · Admin"); `src/features/admin/pages.ts` exporting the four pages (doc comment "Lazy admin pages: one chunk, loaded only for administrators"); `src/features/admin/index.ts` exporting `AdminLayout`
- [x] T020 [P] Extend `src/app/routes.test.tsx` for an admin session: `/admin` shows the sub-nav with Overview current and the heading "Admin"; `/admin/orders`, `/admin/orders/{fake uuid}` and `/admin/ai-usage` render their headings and document titles; an unknown `/admin/x` renders the existing not-found handling; `src/app/routes.tsx` and `src/app/AppLayout.tsx` contain no static import of `@/features/admin` or `@/features/admin/pages`
- [x] T021 Wire the routes per T020 and R2: change `src/app/AdminRoute.tsx` to `React.lazy` → `AdminLayout` (from `@/features/admin`) inside `Suspense` with `PageSkeleton`; create `src/app/AdminPageRoute.tsx` (`page: 'overview' | 'orders' | 'order' | 'usage'`, one `React.lazy` per page from `@/features/admin/pages`, `Suspense` with `PageSkeleton`, doc comment repeating the "never route-level lazy" rule); in `src/app/routes.tsx` give the `admin` route the children `index`, `orders`, `orders/:orderId` and `ai-usage`, each with `ErrorBoundary: RouteError`, still inside `RequireSession → RequireRole("ADMIN")`

**Checkpoint**: Both reads with contract tests and handlers, the shared helpers, keys, failure
mapping, copy, nav, layout and four placeholder pages under nested lazy routes are tested; user
stories can start.

---

## Phase 3: User Story 3 - Admin-only access, enforced by the services (Priority: P1)

**Goal**: A non-admin sees "You do not have access" on every admin address with zero admin
requests and no admin chunk; a service `403` on any page shows the same state with no earlier
data; signed-out visitors are sent to sign in and back; `401` keeps the usual session handling.

**Independent Test**: As a customer, open `/admin`, `/admin/orders` and `/admin/ai-usage`
directly; as an admin, make the services answer forbidden (spec US3 scenarios 1–5).

- [x] T022 [P] [US3] Extend `src/app/routes.test.tsx` for a customer session: `/admin`, `/admin/orders`, `/admin/orders/{fake uuid}` and `/admin/ai-usage` each show the heading "You do not have access" with the description of [contracts/ui.md](contracts/ui.md#shared-frame) and the document title "You do not have access"; no request reaches MSW (record all requests, assert none to `/api/graphql` or `/api/ai/usage`); a `vi.mock` factory of `@/features/admin/pages` and `@/features/admin` counts loads and stays at zero; signed out, each address redirects to sign-in with the return path and returns there after sign-in
- [x] T023 [P] [US3] Extend `src/app/AppLayout.test.tsx`: a customer's header has no "Admin" link; an admin's header has it and marks it current on any `/admin/*` path
- [x] T024 [P] [US3] Extend `src/app/sessionWiring.test.ts`: `should_clear_admin_data_when_the_session_ends` (seed `adminKeys.orders()` and `adminKeys.usage(...)` data, end the session by sign-out and by `401`, both are gone)
- [x] T025 [US3] Align `src/app/guards/RequireRole.tsx` (and its test) with the no-access copy and title of [contracts/ui.md](contracts/ui.md#shared-frame) if they differ, so the role check and a service `403` read identically; `NoAccessState` `headingLevel={1}` on the page
- [x] T026 [P] [US3] Extend `src/features/admin/lib/failure.test.ts` with `resolveView({ isPending, error, hasData })` (R8): an error mapping to `forbidden` → `forbidden` even when `hasData` is true; `unauthorized` → `loading` (never an error or forbidden view); other errors with data → `error`; pending without data → `loading`; data → `success`
- [x] T027 [US3] Add `resolveView` to `src/features/admin/lib/failure.ts` per T026; every admin hook in later phases derives its `state` from it and returns no data for `forbidden`

**Checkpoint**: The guard is proven at the route, header, session and state-choice levels; each
later page test adds its own `forbidden` case on top.

---

## Phase 4: User Story 1 - See every order on the platform (Priority: P1) 🎯 MVP

**Goal**: Admin → Orders lists every customer's orders newest first with the status filter in the
URL, Load more, live pending status and announcements; each order opens a read-only admin order
page with summary, timeline and items, or "Order not found".

**Independent Test**: As an admin with `adminOrdersHandlers.paged(45)`, open `/admin/orders`, see
rows from several customers, choose Cancelled, Load more, open an order, check no action buttons
(spec US1 scenarios 1–6).

### Shared primitive: TableScroll (R12)

- [x] T028 [P] [US1] Write `src/shared/ui/TableScroll.test.tsx` and create `src/shared/ui/TableScroll.tsx`: `role="region"` with `aria-label={label}`, `tabIndex={0}`, `overflow-x-auto`, visible focus ring; renders its one table child; axe; add it to `src/app/styleguide/StyleguidePage.tsx` (a wide table at 360 px), `docs/design-system.md` (component table row + usage rule "tables wider than the viewport scroll inside TableScroll") and `src/shared/ui/README.md`

### Pure helpers

- [x] T029 [P] [US1] Write `src/features/admin/lib/statusFilter.test.ts` and create `src/features/admin/lib/statusFilter.ts`: `statusFilterOf(param)` returns `PENDING`, `CONFIRMED` or `CANCELLED` for those exact values and `undefined` (All) for absent, lower-case, unknown or `__proto__` values

### Hooks

- [x] T030 [P] [US1] Write `src/features/admin/hooks/useAdminOrdersFilter.test.tsx` and create `src/features/admin/hooks/useAdminOrdersFilter.ts`: reads `?status=` via `statusFilterOf`; `selectStatus(s)` pushes `?status=S` and `selectStatus(undefined)` removes it; an unknown value in the URL reads as All
- [x] T031 [US1] Write `src/features/admin/hooks/useAdminOrders.test.tsx`: `should_list_orders_from_every_customer_newest_first` (rows in service order, `customerId` never sent); `should_send_the_status_filter_to_the_service_and_keep_it_in_the_address`; next offset = rows received; duplicate ids across pages appear once (`uniqueOrders`); `totalCount` from the newest page; `hasNextPage` false hides more; `firstNewRowId` is the first row added by `loadMore`; a failed `loadMore` sets `nextPageError` and keeps the rows, `retryNextPage` recovers; a filter change aborts the outdated request; while a row is `PENDING` the pages are re-read on the `usePendingPolling` schedule (fake timers) and paused while hidden, `isPolling` true; a status change produces the `useStatusAnnouncements` text; `announcement` "Showing 20 of 132 orders" after a filter change or Load more; `forbidden` → `state: 'forbidden'` with no rows even after earlier success, no retry; `503` → `failure.kind: 'unavailable'`; empty → `state: 'empty'`
- [x] T032 [US1] Create `src/features/admin/hooks/useAdminOrders.ts` per T031 and [contracts/admin-module.md](contracts/admin-module.md#featuresadmin) (`useInfiniteQuery` on `adminKeys.orders(status)` with `listAllOrders`, `usePendingPolling`, `useStatusAnnouncements`, `resolveView`, `adminFailure`)
- [x] T033 [P] [US1] Write `src/features/admin/hooks/useAdminOrder.test.tsx` and create `src/features/admin/hooks/useAdminOrder.ts`: uses `getOrderDetail` on `adminKeys.order(id)`; a non-UUID id → `notFound` with no request; `null` or `BAD_USER_INPUT` → `notFound`; `timeline` = `buildOrderTimeline(order, null)` (no refund step, no notifications read, FR-016); polled while `PENDING`, status change announced; `forbidden` wipes the order; errors map through `adminFailure`

### Components

- [x] T034 [P] [US1] Write `src/features/admin/components/AdminOrdersTable.test.tsx` and create `src/features/admin/components/AdminOrdersTable.tsx` per [contracts/ui.md](contracts/ui.md#adminorders-all-orders-title-all-orders--admin-h1-all-orders): inside `TableScroll` "All orders table", sr-only caption "All orders", `scope="col"` headers Status, Order, Customer, Placed, Items, Total; `StatusBadge` (unknown status → "Unknown"); order link with visible short id (`aria-hidden`) + sr-only full id to `/admin/orders/{encodeURIComponent(id)}`; customer short id + sr-only full id; `null` placed/items/total → "—" with sr-only "not available"; totals right-aligned and tabular via `formatAmount`; focuses the `firstNewRowId` link after Load more; axe
- [x] T035 [P] [US1] Write `src/features/admin/components/AdminOrderSummary.test.tsx` and create `src/features/admin/components/AdminOrderSummary.tsx`: a `dl` with Status, Customer (short + sr-only full), Placed, Confirmed or Cancelled (only the one that applies), Cancellation reason as plain text when present, Total; no buttons; axe
- [x] T036 [P] [US1] Write `src/features/admin/components/AdminOrderItemsTable.test.tsx` and create `src/features/admin/components/AdminOrderItemsTable.tsx`: `TableScroll` "Order items table", caption "Items", columns Product (short `productId` + sr-only full), Quantity, Unit price, Subtotal, footer row "Total"; all amounts via `formatAmount`; `items: null` → a plain "Items are not available" row; axe

### Pages

- [x] T037 [US1] Write `src/features/admin/AdminOrdersPage.test.tsx`: title "All orders · Admin", focusable `h1` "All orders", intro line; `Tabs` "Filter by status" All/Pending/Confirmed/Cancelled bound to the URL; skeleton only after 300 ms (fake timers) in a `LoadingRegion` "Loading orders"; empty All "No orders yet." and filtered "No cancelled orders." + "Show all orders" clearing the filter; "Showing 40 of 132 orders" and **Load more** (`should_hide_load_more_when_there_is_no_next_page`); Load more failure → inline `Alert` "We couldn't load more orders." + **Try again**, rows kept; `UpdatingIndicator` while polling; polite `role="status"` announcements; error → `AdminFailureState` with Retry and reference; `should_show_you_do_not_have_access_when_the_service_answers_forbidden` (NoAccessState `h1` replaces the page's h1, nav stays); `should_not_show_earlier_data_after_a_forbidden_answer`; no button other than tabs, Load more, Retry/Try again; axe in every state
- [x] T038 [US1] Implement `src/features/admin/AdminOrdersPage.tsx` per T037 with `useAdminOrdersFilter`, `useAdminOrders`, `AdminOrdersTable`, `Tabs`, `EmptyState`, `Alert`, `UpdatingIndicator`, `NoAccessState`, `AdminFailureState` and `useDelayedFlag`
- [x] T039 [US1] Write `src/features/admin/AdminOrderPage.test.tsx`: title "Order 2EF4C203 · Admin" and `h1` "Order 2EF4C203"; breadcrumb `nav "Breadcrumb"` Admin › All orders › Order 2EF4C203; summary, `OrderRail` "Order timeline" without a "Payment refunded" step, items table; `should_show_order_details_without_any_action_buttons` (no confirm, cancel or other button); not found → `h1` "Order not found", "There is no order with this reference.", link "Back to all orders" → `/admin/orders`; malformed id → not found with zero requests; `UpdatingIndicator` while `PENDING` and the status change announced; error and forbidden states as on the list; unknown status → "Unknown" badge and the page still renders; axe
- [x] T040 [US1] Implement `src/features/admin/AdminOrderPage.tsx` per T039 with `useParams`, `useAdminOrder`, `AdminOrderSummary`, `OrderRail`, `AdminOrderItemsTable`, `EmptyState`, `NoAccessState`, `AdminFailureState`
- [x] T041 [P] [US1] Align the "Unknown status" edge case in `specs/007-admin-area/spec.md` with research R17 (the badge word is "Unknown", shown under a "Status" label; counted as "Other" on the Overview)

**Checkpoint**: Admin → Orders and the admin order page work end to end against MSW, with the
guard from US3.

---

## Phase 5: User Story 2 - See how much the assistant is used and what it costs (Priority: P1)

**Goal**: Admin → AI usage shows the last 7 UTC days by day by default: nine tiles from `totals`
(cost verbatim), a Day/Model/Kind grouping in the URL, a groups table and an accessible bar chart
of calls, and the empty state "No usage in this period".

**Independent Test**: As an admin with `usageHandlers.byDay(7)`, open `/admin/ai-usage`, check
the tiles and the request's `from`/`to`/`groupBy`, switch to Model and back (spec US2 scenarios
1–7).

### Shared primitives: StatTile and BarChart (R12)

- [x] T042 [P] [US2] Write `src/shared/ui/StatTile.test.tsx` and create `src/shared/ui/StatTile.tsx` per [contracts/admin-module.md](contracts/admin-module.md#sharedui-new-primitives-tests--styleguide--docsdesign-systemmd): `<dt>` label + `<dd>` value inside a caller-supplied `dl`; `value: null` → "—" `aria-hidden` + sr-only "not available"; optional `hint`; optional `href`/`linkLabel` link (44 px); tabular figures; axe; add every state to `src/app/styleguide/StyleguidePage.tsx`, a row to `docs/design-system.md` and `src/shared/ui/README.md`
- [x] T043 [P] [US2] Write `src/shared/ui/BarChart.test.tsx`: `<figure>` with `<figcaption>` holding title and description; x and y axis labels as text; one `<rect>` per datum whose `width` attribute is a percentage of the largest value (largest = `100%`), zero value draws no bar and still writes "0"; each label and formatted value written as text; fills by token classes (`fill-spruce`, track `fill-line`), no `style` attribute anywhere; with `dataTableId` the SVG is `aria-hidden` and the description references the table; without it the SVG has `role="img"` and a generated text alternative listing every label and value; empty `data` renders the caption and no bars; axe
- [x] T044 [US2] Create `src/shared/ui/BarChart.tsx` per T043 (horizontal bars, labels above bars below `sm`, no library, no animation); add it to `src/app/styleguide/StyleguidePage.tsx` (several values, a zero, one long label, with and without `dataTableId`), `docs/design-system.md` (row + "charts always have a table equivalent" rule) and `src/shared/ui/README.md`

### Pure helpers

- [x] T045 [P] [US2] Write `src/features/admin/lib/usageFormat.test.ts` and create `src/features/admin/lib/usageFormat.ts` per R10/R11: `formatCount(51234)` → "51,234"; `formatLatency(1234)` → "1,234 ms"; `formatRate(0.0238)` → "2.4%", `formatRate(0)` → "0.0%", `formatRate(1)` → "100.0%"; `null` → `{ text: '—', label: 'not available' }` for each; `formatCost('0.275142')` → "US$ 0.275142" and `formatCost('12.000000')` → "US$ 12.000000" (no parsing); `groupLabel('day', '2026-12-04')` → `formatDate` of the UTC day (no off-by-one in a negative-offset time zone), `groupLabel('model', null)` → "No model answered", `groupLabel('kind', 'chat')` → "Chat", `'triage'` → "Triage", any other key or unknown grouping → the key as text
- [x] T046 [P] [US2] Write `src/features/admin/lib/usageRange.test.ts` and create `src/features/admin/lib/usageRange.ts` (first part, R9): `utcToday(nowMs)` uses UTC (just before and after midnight UTC with `vi.setSystemTime`); `defaultRange('2026-12-04')` → `{ from: '2026-11-28', to: '2026-12-04' }`; `daysInclusive` across month, year and leap-day boundaries (`2026-12-04..2026-12-04` = 1); `isIsoDate` rejects `2026-02-30`, `2026-13-01`, `26-12-04`; `readUsageParams(searchParams, today)` returns the URL values only when both dates are real, `from ≤ to`, ≤ 90 days and `groupBy` is documented, otherwise the defaults (dates and grouping independently: a bad `groupBy` keeps a good range)

### Hooks

- [x] T047 [P] [US2] Write `src/features/admin/hooks/useUsageQuery.test.tsx` and create `src/features/admin/hooks/useUsageQuery.ts`: `query` from `readUsageParams(useSearchParams(), utcToday(Date.now()))`; `selectGrouping(g)` keeps `from`/`to` and omits `groupBy` for `day`; invalid URL values are read as defaults without rewriting history
- [x] T048 [US2] Write `src/features/admin/hooks/useUsageSummary.test.tsx`: sends exactly `from`, `to` and `groupBy` of the query; key `adminKeys.usage(query)`; `totals.calls === 0` → `empty`; changing the query keeps the previous summary with `isUpdating: true` (`keepPreviousData`) and aborts the outdated request; `forbidden` → `state: 'forbidden'` and no summary even after an earlier success (`should_not_show_earlier_data_after_a_forbidden_answer`); `422` → `failure.kind: 'rangeRefused'`; `503` → `unavailable` with `requestId`; invalid body → `failed`; `401` → central handler, state not error; `announcement` "Usage for 7 days, grouped by day" once the new result has loaded
- [x] T049 [US2] Create `src/features/admin/hooks/useUsageSummary.ts` per T048 (`useQuery`, `placeholderData: keepPreviousData` on the success path only, `resolveView`, `adminFailure`, `daysInclusive` for the announcement)

### Components

- [x] T050 [P] [US2] Write `src/features/admin/components/UsageTiles.test.tsx` and create `src/features/admin/components/UsageTiles.tsx`: a `dl` grid of nine `StatTile`s from `totals` in the order of [contracts/ui.md](contracts/ui.md#admin-ai-usage-ai-usage-title-ai-usage--admin-h1-ai-usage) (Calls, Input tokens, Output tokens, Estimated cost, Median latency (p50), 95th percentile latency (p95), Error rate, Fallback rate, Guardrail blocks); `should_show_the_cost_exactly_as_returned`; null measures → "—" / "not available"; one column at 360 px; axe
- [x] T051 [P] [US2] Write `src/features/admin/components/UsageGroupsTable.test.tsx` and create `src/features/admin/components/UsageGroupsTable.tsx`: `TableScroll` "Usage by {day|model|kind} table", caption "Usage by {…}", an `id` for the chart; rows in the service order (never re-sorted); first column labelled by `groupLabel`; `should_omit_guardrail_blocks_when_grouped_by_model` (and kind; column shown only when the **response** `groupBy` is `day`); `should_label_a_null_model_key_as_no_model_answered`; an unknown key renders as text; long model ids wrap; axe
- [x] T052 [P] [US2] Write `src/features/admin/components/UsageChart.test.tsx` and create `src/features/admin/components/UsageChart.tsx`: `BarChart` with title "Calls per {day|model|kind}", the description of [contracts/ui.md](contracts/ui.md), x label "Calls", y label "Day"/"Model"/"Kind", `data` = `{ label: groupLabel, value: calls }` per group (cost never charted), `dataTableId` = the table id; every charted number also appears in the table (SC-006); axe

### Page

- [x] T053 [US2] Write `src/features/admin/AdminUsagePage.test.tsx` (US2 part, `vi.setSystemTime('2026-12-04T10:00:00Z')`): title "AI usage · Admin", `h1` "AI usage", intro line; the request uses `from=2026-11-28&to=2026-12-04&groupBy=day`; tiles, chart and table shown; `Tabs` "Group by" Day/Model/Kind updates `?groupBy=` and the table/chart; skeleton tiles + table only after 300 ms; updating keeps the previous result with `UpdatingIndicator` and `aria-busy` on the results region; `noUsage` → `EmptyState` "No usage in this period" with "The assistant wasn't used between {from} and {to}." and no tiles, chart or table; error → `AdminFailureState`; forbidden → `NoAccessState`, nothing from earlier answers; an invalid `?from=` in the URL requests the defaults only; polite announcement; axe in every state
- [x] T054 [US2] Implement `src/features/admin/AdminUsagePage.tsx` per T053 with `useUsageQuery`, `useUsageSummary`, `Tabs`, `UsageTiles`, `UsageChart`, `UsageGroupsTable`, `EmptyState`, `UpdatingIndicator`, `NoAccessState`, `AdminFailureState`, `useDelayedFlag`; leave a clearly marked slot above the grouping tabs for the range form (US4) that shows the applied range as text meanwhile ("28 Nov 2026 – 4 Dec 2026, UTC")

**Checkpoint**: AI usage works for the default range and every grouping against MSW.

---

## Phase 6: User Story 4 - Friendly date range validation (Priority: P2)

**Goal**: The admin picks start and end dates; a reversed or > 90-day range is refused on the page
with a plain message next to the dates and no request, the last valid result stays, and a service
`422` shows a plain message too.

**Independent Test**: Choose a 120-day range, then a reversed range, then let the service refuse an
accepted range (spec US4 scenarios 1–4).

- [x] T055 [P] [US4] Extend `src/features/admin/lib/usageRange.test.ts`: `validateRange` → `ok` for 1 and exactly 90 inclusive days; `tooLong` for 91; `reversed` when `from > to` (checked before length); `invalid` with the field (`from` or `to`) for an empty or unreal date
- [x] T056 [US4] Add `validateRange(from, to)` to `src/features/admin/lib/usageRange.ts` per T055 (results and messages of [data-model.md](data-model.md#rangedraft-form-state-local-to-usagerangeform))
- [x] T057 [P] [US4] Extend `src/features/admin/hooks/useUsageQuery.test.tsx` and `src/features/admin/hooks/useUsageQuery.ts`: `apply({ from, to })` pushes `?from&to` and keeps `groupBy`; applying the same range is a no-op; reloading (re-rendering from the URL) shows the same range
- [x] T058 [US4] Write `src/features/admin/components/UsageRangeForm.test.tsx` and create `src/features/admin/components/UsageRangeForm.tsx`: a `<form>` labelled "Date range" with two `TextField type="date"` "Start date" / "End date" seeded from the applied query (re-seeded when it changes), **Apply**, and the hint "Dates are in UTC, both included, up to 90 days."; on submit `validateRange`: `ok` → `onApply`; `tooLong` → "Choose a range of 90 days or less.", `reversed` → "The start date must be on or before the end date.", `invalid` → "Enter a date as year, month and day.", each next to the dates, announced, `aria-invalid` + `aria-describedby`, focus moved to Start date (or the invalid field), `onApply` not called; an optional `refused` prop shows "This date range can't be shown. Choose a range of 90 days or less." in the same place; inputs stack at 360 px; axe
- [x] T059 [US4] Extend `src/features/admin/AdminUsagePage.test.tsx`: `should_reject_a_range_longer_than_90_days_without_a_request` (no new MSW request, URL unchanged, previous tiles still shown); reversed range, same; a valid range updates the URL and the request; `should_show_a_plain_message_when_the_service_refuses_the_range` (`rangeRefused` → the plain message under the form, no "422", no service text, results region shows nothing new); keyboard order Start date → End date → Apply → group tabs
- [x] T060 [US4] Put `UsageRangeForm` in the slot of `src/features/admin/AdminUsagePage.tsx` per T059 (`onApply` = `useUsageQuery().apply`, `refused` = `failure?.kind === 'rangeRefused'`) and remove the US2 placeholder text

**Checkpoint**: Range errors never reach the service and never show a raw code; US2 behaviour is
unchanged.

---

## Phase 7: User Story 5 - Overview at a glance (Priority: P2)

**Goal**: `/admin` shows three cards (orders by status on the newest 20, today's assistant calls
and cost, today's guardrail blocks), each with its own states and link.

**Independent Test**: Open `/admin`, check the three cards and links; make the usage read fail and
check the orders card still shows its data (spec US5 scenarios 1–5).

- [x] T061 [P] [US5] Write `src/features/admin/lib/statusCounts.test.ts` and create `src/features/admin/lib/statusCounts.ts`: `countByStatus(rows, totalCount)` → `{ pending, confirmed, cancelled, other, sampleSize, totalCount }`; unknown statuses count as `other`; empty rows → all zero with `sampleSize: 0`
- [x] T062 [US5] Write `src/features/admin/hooks/useAdminOverview.test.tsx` and create `src/features/admin/hooks/useAdminOverview.ts` per R13: two independent queries, `adminKeys.ordersOverview()` (`listAllOrders({ offset: 0 })`) and `adminKeys.usage({ from: today, to: today, groupBy: 'day' })` with `today = utcToday(Date.now())` fixed at mount; exactly one request each (no duplicate usage read); `orders.counts` from `countByStatus`; `orders.state` `empty` when `totalCount === 0`; `usage.totals` with 0 calls is `success`, not empty; `should_keep_the_orders_summary_when_the_usage_summary_fails` (and the reverse); `forbidden` per query via `resolveView`; no polling
- [x] T063 [P] [US5] Write `src/features/admin/components/OverviewOrdersCard.test.tsx` and create `src/features/admin/components/OverviewOrdersCard.tsx`: `h2` "Orders"; a `dl` with Pending, Confirmed, Cancelled and Other, each a `StatusBadge` (Other neutral) + count; "On the newest 20 orders · 132 orders in total"; link "View all orders" → `/admin/orders`; loading skeleton after 300 ms, empty "No orders yet. Orders placed by customers will appear here.", error (`AdminFailureState` with Retry), forbidden (`NoAccessState headingLevel={2}`); axe
- [x] T064 [P] [US5] Write `src/features/admin/components/OverviewAssistantCard.test.tsx` and create `src/features/admin/components/OverviewAssistantCard.tsx`: `h2` "Assistant"; `StatTile` "Calls" and "Estimated cost" (verbatim, e.g. "US$ 0.275142"; "0" and "US$ 0.000000" for no calls) with hint "today (UTC)"; link "View AI usage" → `/admin/ai-usage`; own loading, error and forbidden states; axe
- [x] T065 [P] [US5] Write `src/features/admin/components/OverviewGuardrailsCard.test.tsx` and create `src/features/admin/components/OverviewGuardrailsCard.tsx`: `h2` "Guardrails"; `StatTile` "Guardrail blocks" with hint "today (UTC)" ("—" / not available when null); link "View AI usage"; own loading, error and forbidden states; axe
- [x] T066 [US5] Write `src/features/admin/AdminOverviewPage.test.tsx` and implement `src/features/admin/AdminOverviewPage.tsx`: title "Admin overview", `h1` "Admin", sub-nav with Overview current; three cards in a grid (one column below `md`); one card failing or forbidden leaves the others showing data; links reach their pages; axe

**Checkpoint**: All five stories work against MSW.

---

## Phase 8: Polish & Cross-Cutting Concerns

**Purpose**: E2E for the critical flow, documentation, bundle check, real-stack acceptance.

- [x] T067 [P] Create `e2e/support/admin.ts`: `page.route` helpers for `AdminOrders` (several fake customers, paging, cancelled filter honoured from the variables), `OrderDetail` for an admin, and `/api/ai/usage/summary` (by day, by model with a `null` key, a recorder of query strings); an admin sign-in helper built on `e2e/support/identity.ts`; a recorder of every request URL (to prove none goes to admin endpoints or `admin-*.js` for a customer); fake data only
- [x] T068 Write `e2e/admin.spec.ts` with axe (`e2e/support/a11y.ts`) per R16: admin sign-in → header Admin → Overview → Orders → Cancelled (`?status=CANCELLED`, reload keeps it) → open an order (no confirm/cancel); AI usage defaults (`page.clock` at a fixed UTC time; request `from`/`to`/`groupBy=day`), switch to Model (guardrail column gone, "No model answered"), a 120-day range shows "Choose a range of 90 days or less." with no new request; a customer opening `/admin`, `/admin/orders` and `/admin/ai-usage` sees "You do not have access" with **no** request to `/api/graphql` or `/api/ai/usage` and **no** `admin` chunk fetched; keyboard-only path through sub-nav, filters, table region and Load more; 360 px with no page-level horizontal scroll; run `npm run e2e`
- [x] T069 [P] Update `docs/api-assumptions.md` (FR-051): a "Verified admin facts" section (all-orders query without `customerId`, page size and `totalCount`/`hasNextPage`, usage summary fields, groups and totals, `groupBy` values, 90-day inclusive maximum, UTC days, decimal-string cost, nullable measures); new open rows A-28 (gateway route for `/api/ai/usage/summary`, ecommerce-infra), A-29 (rates are 0–1 fractions, ecommerce-ai), A-30 (default range from the browser's UTC clock); move A-01 to Resolved (infra PR #27 merged, router `ai-chat-decision`); a "Documented but not built" table (Identity `GET /users`, `GET /users/{id}`, `GET /audit` as read-only follow-ups; user creation, status and role changes, order confirm and cancel as out of scope; the order notifications feed as customer-scoped)
- [x] T070 [P] Update `README.md` (feature list: the admin area), `src/features/README.md` (the admin feature, its single lazy chunk, `adminKeys` on `ORDERS_QUERY_ROOT` / `AI_USAGE_QUERY_ROOT`, no feature imports), `src/shared/api/README.md` (`listAllOrders`, `aiUsage.ts`) and `src/shared/lib/README.md` (`uniqueOrders`, `useStatusAnnouncements`); confirm `docs/design-system.md`, `src/shared/ui/README.md` and `/styleguide` list `StatTile`, `BarChart` and `TableScroll` (T028, T042, T044)
- [x] T071 Run `npm run check` and confirm in the build output one lazy `admin` chunk ≤ 100 kB gzipped and an initial bundle within noise of `main` (SC-008); grep `src/features/admin` for `@/features/`, `console.`, `localStorage`, `sessionStorage`, `dangerouslySetInnerHTML`, `style=`, `parseFloat`/`Number(` on the cost, and any `mutation` or `POST` other than the GraphQL read (none)
- [x] T072 Run the [quickstart.md](quickstart.md) real-stack steps 1–6 once T002 is merged (SC-002, SC-007): compare the cost digits with the `curl` answer, check orders from more than one customer, the 120-day refusal without a request, the customer no-access with no admin request or chunk, keyboard-only and 360 px; capture the PR screenshots of quickstart §4 (Overview, All orders filtered, Order page, AI usage by day and by model, range error, no-access, 360 px Orders) with fake data only

---

## Dependencies & Execution Order

### Phase dependencies

- **Setup (Phase 1)**: none. T002 runs in the other repository in parallel with everything and
  blocks only T072 (the AI usage half of the real-stack run).
- **Foundational (Phase 2)**: after T001; blocks every user story. Inside it: T004 after T003,
  T006 after T005, T007 after T004 and T006 (it uses their schemas' shapes), T009 after T008 (T010 is
  independent), T012 after T011, T015 after T014, T016 after T013 and
  T015, T018 after T017, T019 after T018, T021 after T019 and T020.
- **US3 (Phase 3)**: after Phase 2. It is the base every page relies on (`resolveView`).
- **US1 (Phase 4)**: after US3. T028, T029 and T030 can start right after Phase 2.
- **US2 (Phase 5)**: after US3; independent of US1 (it reuses only `TableScroll` from T028 — pull
  T028 forward if US2 starts first). T042–T046 can start right after Phase 2.
- **US4 (Phase 6)**: after US2 (it extends `usageRange`, `useUsageQuery` and `AdminUsagePage`).
- **US5 (Phase 7)**: after US3 and the `StatTile` primitive (T042); it uses `listAllOrders`,
  `getUsageSummary`, `usageFormat` (T045) and `usageRange.utcToday` (T046), not the US1/US2 screens.
- **Polish (Phase 8)**: after the stories it covers; T068 needs US1–US5.

### Within each story

- Tests first, see them fail, then the code.
- `lib/*` (pure) → hooks → components → page.
- `src/features/admin/lib/failure.ts`, `usageRange.ts`, `useUsageQuery.ts` and
  `AdminUsagePage.tsx` are touched in more than one phase: never in parallel with each other's
  tasks. `src/app/routes.test.tsx` is touched by T020 and T022: run them in sequence.

## Parallel Opportunities

- Phase 2: T003, T005, T008, T011, T013, T014, T017 and T020 are different files; T016 after its
  inputs.
- US3: T022, T023, T024 and T026 in parallel.
- US1: T028, T029, T030 and T033 in parallel; then T034, T035 and T036 in parallel; T041 anytime.
- US2: T042, T043, T045, T046 and T047 in parallel; then T050, T051 and T052 in parallel.
- US4: T055 and T057 in parallel.
- US5: T061 first; then T063, T064 and T065 in parallel.
- Polish: T067, T069 and T070 in parallel.

### Parallel example: User Story 1

```text
Task: "T028 TableScroll test + primitive + styleguide + design-system row"
Task: "T029 statusFilter test + helper"
Task: "T030 useAdminOrdersFilter test + hook"
Task: "T033 useAdminOrder test + hook"
# then
Task: "T034 AdminOrdersTable test + component"
Task: "T035 AdminOrderSummary test + component"
Task: "T036 AdminOrderItemsTable test + component"
```

### Parallel example: User Story 2

```text
Task: "T042 StatTile test + primitive + docs"
Task: "T043 BarChart test"            (then T044)
Task: "T045 usageFormat test + helpers"
Task: "T046 usageRange test + helpers (defaults, URL reading)"
Task: "T047 useUsageQuery test + hook"
# then
Task: "T050 UsageTiles"
Task: "T051 UsageGroupsTable"
Task: "T052 UsageChart"
```

## Implementation Strategy

### MVP first (US3 + US1)

1. Phase 1 and Phase 2.
2. Phase 3 (US3): the guard, so no later page can leak data.
3. Phase 4 (US1): All orders and the admin order page.
4. Stop and validate with `npx vitest run src/features/admin src/app/routes.test.tsx`.

### Incremental delivery

1. US3 + US1 → administrators see every order; customers see nothing.
2. US2 → AI usage and cost (SC-002).
3. US4 → friendly range errors.
4. US5 → Overview landing page.
5. Polish → e2e for admin sign-in, assumptions and READMEs, bundle check, real-stack acceptance
   after the infra PR.

Each step keeps `npm run check` green and is committed as `feat(US-07): …`.
