# Implementation Plan: US-04 My Orders with Live Status

**Branch**: `feature/US-04-my-orders` | **Date**: 2026-12-02 | **Spec**: [spec.md](spec.md)

**Input**: Feature specification from `specs/004-my-orders/spec.md`

## Summary

A signed-in customer opens `/orders` and sees their own orders (scoped by the session's
`customerId`, foreign rows discarded), newest first, filtered by URL tabs (All, Active, Confirmed,
Cancelled) and extended with "Load more" over Orders' offset paging. A row opens
`/orders/:orderId`, which shows the order's items (names from the catalog), the API total, an
`OrderRail` built only from documented times, and, for a cancelled order, the assistant's failure
explanation from Notifications, the cancellation reason, or a neutral message. "Order again" puts
still-available items back in the cart at current prices.

While a visible order is PENDING, both pages poll with the existing `pendingPollDelay` schedule
(3 s → 15 s), owned by a new `usePendingPolling` hook: paused while hidden, restarted on focus and
on change, stopped on error or when nothing is pending. The list uses one "pending watch" request
per tick and patches changed rows in place. Every status change is announced once in a polite live
region. ADR 0005 is written to record polling as the mechanism.

Details: [research.md](research.md) (R1–R14) · [data-model.md](data-model.md) ·
[contracts/](contracts/) · [quickstart.md](quickstart.md).

## Technical Context

**Language/Version**: TypeScript ~6.0 (strict, `noUncheckedIndexedAccess`), Node ≥ 24.

**Primary Dependencies**: React 19, React Router 8 (`useSearchParams`), TanStack Query 5
(`useInfiniteQuery`, `useQueries`, `refetchInterval`, `focusManager`), Zustand 5 (cart store
only), zod 4, Tailwind CSS 4. No new dependency.

**Storage**: N/A. Orders, notifications and product names in TanStack Query; the tab in the URL;
"Order again" writes to the existing in-memory cart store. Nothing in browser storage.

**Testing**: Vitest, Testing Library, vitest-axe, MSW (new notifications handlers, extended orders
handlers), fake timers for polling; Playwright `e2e/orders.spec.ts` with `page.route` mocks.

**Target Platform**: Evergreen browsers, same origin behind the gateway: `POST /api/graphql`,
`GET /api/notifications`, `GET /api/inventory/products/{id}`.

**Project Type**: Single-page web application (frontend only).

**Performance Goals**: Orders visible within 2 s (SC-001); a status change visible within 4 s
early and 16 s late (SC-002); zero requests while hidden or nothing pending (SC-003); orders chunk
≤ 100 kB gzipped, initial bundle unchanged.

**Constraints**: Documented fields only (no `currency`, `updatedAt`, step history, product name).
Queries via variables only. Every read abortable with a timeout; polling never retries silently.
No total computed client-side. Explanation and reason rendered as text. No cancel action. WCAG
2.2 AA, 44×44 px targets, 360 px.

**Scale/Scope**: 2 screens (list replaced, detail new) + 1 link change (placed screen);
3 GraphQL operations + 1 REST read + reuse of `getProduct`; 2 new primitives (`Tabs`,
`UpdatingIndicator`), 1 changed (`OrderRail`); 1 ADR (0005); 1 e2e spec.

No NEEDS CLARIFICATION remain: the spec carries no open question, and every technical choice is
decided in research R1–R14.

## Constitution Check

_GATE: Must pass before Phase 0 research. Re-checked after Phase 1 design (below)._

| #    | Principle                | How this plan complies                                                                                                                                                                                                                                                                                               | Status |
| ---- | ------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------ |
| I    | Layered architecture     | Screens, components and hooks in `features/orders` with one factory (`ordersKeys`, on `ORDERS_QUERY_ROOT`). Pure helpers in `shared/lib/orders.ts`, the polling hook in `shared/lib`, API in `shared/api`. "Order again" uses the shared cart store, not the cart feature. No feature-to-feature import.             | ✅     |
| II   | Security first           | All HTTP via `shared/api`; ids as GraphQL variables or `URLSearchParams`/`encodeURIComponent`; route id UUID-checked. `401` only through `handleUnauthorized`. Explanation and reason are React text nodes (no `dangerouslySetInnerHTML`). Customer scoping sent **and** enforced client-side for ADMIN tokens (R6). | ✅     |
| III  | Assistant                | No chat. The explanation is assistant-written text, so it is labelled "Written by the assistant from the order events" (transparency); its advisory fields are stripped (FR-017).                                                                                                                                    | ✅     |
| IV   | Reliability & live state | Polling exactly as principle IV and ADR 0005: 3 s backing off to 15 s, only while a visible order is pending, paused when hidden, immediate on focus (R4). Reads are safe and abortable (unmount aborts). Polling stops on error with Retry (R12). Nothing optimistic; "Order again" changes only the local cart.    | ✅     |
| V    | API contracts            | Four documented operations ([orders-read-api](contracts/orders-read-api.md), [notifications-api](contracts/notifications-api.md)), zod-validated; invalid → error state. Unknown status → neutral badge. Totals from `totalAmount` via `formatAmount` (no currency, A-06/A-16). Gaps A-17 to A-19 recorded.          | ✅     |
| VI   | Design system            | New `Tabs` and `UpdatingIndicator` primitives (each reused or reusable: two pages / later stories), `OrderRail` dated steps; tests, `/styleguide` and `docs/design-system.md` in the same PR. Status colour + icon + word. Tokens only.                                                                              | ✅     |
| VII  | UX quality               | Four states on both pages ([ui.md](contracts/ui.md)), skeletons after 300 ms; "details will appear shortly" for half-projected orders; plain copy; tab and order deep-linkable; Back works.                                                                                                                          | ✅     |
| VIII | Accessibility            | List semantics; real tab list; rail as `ol` with state words; one polite region per page announcing each change once; focus to `h1` on navigation and to the first new row after "Load more"; reduced motion respected; axe in every component test and the e2e.                                                     | ✅     |
| IX   | Performance              | One lazy chunk for both pages; one watch request per tick for any number of pending rows (R3); 20 orders per page; product names cached 5 min; no new dependency.                                                                                                                                                    | ✅     |
| X    | Observability & privacy  | Logger only. No order ids, customer ids, explanations, reasons or product names in logs; a failed notifications read logs status and code only.                                                                                                                                                                      | ✅     |
| XI   | Coverage                 | Every new module and primitive has happy and error/edge tests; 80 % gate.                                                                                                                                                                                                                                            | ✅     |
| XII  | Testing strategy         | Unit (helpers, time), hook and component tests with axe and fake timers, extended Orders contract test and a new Notifications contract test, e2e for the critical flow "watch its status change". Behavioural names, role queries, no sleeps.                                                                       | ✅     |
| XIII | Branching                | `feature/US-04-my-orders`; `feat(US-04): …`; screenshots of every state listed in the quickstart.                                                                                                                                                                                                                    | ✅     |
| XIV  | Build integrity          | `npm run check` after every task; `npm run e2e` before finishing.                                                                                                                                                                                                                                                    | ✅     |
| Docs | Documentation standards  | ADR 0005 (new, FR-024) + ADR index; `docs/api-assumptions.md` (A-17 to A-19, already drafted); `docs/design-system.md` + `/styleguide`; README feature list; `src/features/README.md` (`orders`); `src/shared/lib/README.md` (orders helpers, polling hook).                                                         | ✅     |

**Result**: PASS, no violations.

**Post-design re-check (after Phase 1)**: PASS.

- Only documented fields appear in the three queries and the notifications schema; advisory fields
  are stripped at the boundary.
- Server data stays in TanStack Query; the list patch (`applyOrderUpdate`) writes into the query
  cache, not a store.
- Both screens list their four states in [contracts/ui.md](contracts/ui.md).
- Polling follows principle IV exactly and is the single mechanism documented in ADR 0005.
- The one deviation from the spec's literal wording is deliberate and within it: a background
  check failure shows an inline error with Retry instead of replacing the page (R12, principle IV
  failure containment).

## Project Structure

### Documentation (this feature)

```text
specs/004-my-orders/
├── spec.md
├── plan.md                    # this file
├── research.md                # Phase 0: R1–R14
├── data-model.md              # Phase 1
├── quickstart.md              # Phase 1: automated, e2e and manual validation
├── contracts/
│   ├── orders-read-api.md     # MyOrders, PendingOrders, OrderDetail; answers; contract test
│   ├── notifications-api.md   # GET /notifications as used here; MSW scenarios
│   ├── orders-module.md       # shared/feature module surfaces
│   └── ui.md                  # routes, copy, states, primitives
├── checklists/requirements.md
└── tasks.md                   # Phase 2 (/speckit-tasks)
```

### Source code (repository root)

```text
src/
├── app/
│   ├── routes.tsx                     # CHANGE: orders → orders/pages; NEW orders/:orderId
│   └── styleguide/StyleguidePage.tsx  # CHANGE: Tabs, UpdatingIndicator, dated OrderRail
├── features/
│   ├── orders/                        # FILL (placeholder replaced)
│   │   ├── index.ts, pages.ts, ordersKeys.ts
│   │   ├── lib/applyOrderUpdate.ts                                   (+ test)
│   │   ├── hooks/useOrdersTab, useOrdersList, useOrdersLiveStatus, useOrder,
│   │   │         useOrderNotices, useProductNames, useStatusAnnouncements, useOrderAgain (+ tests)
│   │   ├── components/OrderRow, OrderList, OrdersEmpty, OrderItems, OrderOutcome, OrderAgain (+ tests)
│   │   └── OrdersPage.tsx, OrderDetailPage.tsx                       (+ tests)
│   └── checkout/
│       ├── OrderPlacedPage.tsx        # CHANGE: "View order" → /orders/{id} (FR-011)
│       └── hooks/usePlacedOrder.ts    # CHANGE (polish): usePendingPolling, shared statusWord
└── shared/
    ├── api/services/
    │   ├── orders.ts                  # CHANGE: listMyOrders, listPendingOrderIds, getOrderDetail
    │   ├── orders.contract.test.ts    # CHANGE
    │   ├── notifications.ts           # CHANGE: listNotifications + schema
    │   └── notifications.contract.test.ts  # NEW
    ├── lib/
    │   ├── orders.ts                  # NEW: short id, status words, timeline, notices, outcome
    │   ├── usePendingPolling.ts       # NEW
    │   └── time.ts                    # CHANGE: formatDate, formatDateTime, isToday
    ├── ui/
    │   ├── Tabs.tsx, UpdatingIndicator.tsx   # NEW (+ tests)
    │   └── OrderRail.tsx              # CHANGE: date when not today
    └── test/handlers/
        ├── orders.ts                  # CHANGE: list, pending watch, detail scenarios
        └── notifications.ts           # NEW

e2e/orders.spec.ts (NEW), e2e/support/orders.ts (CHANGE), e2e/support/notifications.ts (NEW)
docs/adr/0005-polling-for-live-order-status.md (NEW), docs/adr/README.md, docs/design-system.md,
docs/api-assumptions.md, README.md, src/features/README.md, src/shared/lib/README.md   # CHANGE
```

**Structure Decision**: The existing `app → features → shared` layout is kept. `features/orders`
owns both screens and every orders hook. Logic the placed screen also needs (status words, short
id, polling) moves to `shared/lib`, so `checkout` and `orders` never import each other. API
functions extend the existing `orders.ts` and `notifications.ts` service modules.

## Delivery order (input for /speckit-tasks)

1. **Foundation**: `shared/lib/orders.ts`, `time.ts` additions, `usePendingPolling`; Orders
   `listMyOrders`, `listPendingOrderIds`, `getOrderDetail` + contract tests + MSW scenarios;
   `listNotifications` + contract test + MSW; `ordersKeys`, `applyOrderUpdate`; `Tabs`,
   `UpdatingIndicator`, `OrderRail` dates (tests, styleguide, design-system doc); routes and
   `pages.ts`.
2. **US1 List (P1)**: `useOrdersTab`, `useOrdersList` (scoping, de-duplication, load more, focus),
   `OrderRow`, `OrderList`, `OrdersEmpty`, `OrdersPage` (four states).
3. **US3 Detail (P1)**: `useOrder` (UUID check, not-found rules), `useProductNames`, `OrderItems`,
   timeline, missing-details notice, `OrderDetailPage` (four states); the placed-screen link.
4. **US2 Live status (P1)**: polling on the detail, `useOrdersLiveStatus` (pending watch, changed
   reads, `applyOrderUpdate`), `useStatusAnnouncements`, "Updating", inline check-failure Alert,
   visibility tests.
5. **US4 Cancellation (P2)**: `useOrderNotices` (one read, re-checks after a live change),
   `OrderOutcome`, refund step.
6. **US5 Order again (P3)**: `useOrderAgain`, `OrderAgain`.
7. **Polish**: ADR 0005 + index; `usePlacedOrder` on `usePendingPolling`; READMEs; api-assumptions
   final pass; `e2e/orders.spec.ts`; screenshots; `npm run check` + `npm run e2e`; manual
   acceptance (quickstart).

## Complexity Tracking

No constitution violations to justify.
