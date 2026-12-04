# Implementation Plan: US-07 Admin area (read-only)

**Branch**: `feature/US-07-admin-area` | **Date**: 2026-12-04 | **Spec**: [spec.md](spec.md)

**Input**: Feature specification from `specs/007-admin-area/spec.md`

## Summary

An administrator gets a read-only admin area at `/admin` with a sub-navigation: **Overview**,
**Orders** and **AI usage**.

- **Orders** lists every order on the platform. It uses the documented `orders` GraphQL query
  without `customerId`, which returns all orders to an `ADMIN`, 20 at a time with "Load more", a
  service-side status filter kept in the URL, and live status polling for pending rows. Each order
  opens an admin order page with its summary, the shared timeline and its items, and no actions.
- **AI usage** reads `GET /api/ai/usage/summary`. A UTC date range (validated on the page:
  `from ≤ to`, at most 90 days inclusive) and a Day / Model / Kind grouping are kept in the URL.
  The page shows the service's totals as tiles, the groups as a table, and calls per group as an
  accessible in-house SVG bar chart. The cost is shown digit for digit as returned.
- **Overview** combines one orders read and one "today (UTC)" usage read into three cards, each
  with its own states.

The guard is layered. `RequireRole` keeps customers from loading the admin chunk or making any
request. Every page also turns a service `403` into "You do not have access" and drops earlier
data. The gateway route for the usage summary comes from a separate ecommerce-infra chore PR
(Clarifications), as in US-06. Three new shared primitives (`StatTile`, `BarChart`, `TableScroll`)
come with tests, styleguide entries and design-system docs.

Details: [research.md](research.md) (R1–R17) · [data-model.md](data-model.md) ·
[contracts/](contracts/) · [quickstart.md](quickstart.md).

## Technical Context

**Language/Version**: TypeScript ~6.0 (strict, `noUncheckedIndexedAccess`), Node ≥ 24.

**Primary Dependencies**: React 19, React Router 8 (nested admin routes, `React.lazy` per R2),
TanStack Query 5 (`useInfiniteQuery`, `useQuery`, `keepPreviousData`), zod 4, Tailwind CSS 4.
**No new dependency**: the chart is SVG drawn in-house (R12), and the dates use native
`type="date"` inputs (R9).

**Storage**: N/A. Server data is in TanStack Query and is cleared when the session ends (existing
`sessionWiring`). Filters, range and grouping are in the URL. The range draft is local form state.
Nothing goes to browser storage.

**Testing**: Vitest, Testing Library, vitest-axe, MSW (new `handlers/admin.ts`), and
`vi.setSystemTime` for UTC "today" and the 300 ms skeleton. Contract tests cover `AdminOrders` and
the usage summary. Playwright `e2e/admin.spec.ts` uses `page.route` and axe, and asserts that no
request is made and no chunk is loaded for a customer.

**Target Platform**: Evergreen browsers, same origin: `/api/graphql` (routed) and
`/api/ai/usage/summary` (routed by the infra PR, R1).

**Project Type**: Single-page web application (frontend only).

**Performance Goals**: The total cost is readable within 10 s of opening the admin area (SC-002).
The `admin` chunk is ≤ 100 kB gzipped (expected 12–20 kB). The initial bundle grows only by the
two small route wrappers.

**Constraints**: Read-only, with no mutation call at all. Only documented fields are used, and the
customer is shown by id only. The cost is never parsed. Totals are never re-summed. UTC days.
Unknown statuses, groupings and keys render neutrally. Forbidden shows no stale data. WCAG 2.2 AA,
44×44 px, 360 px, tables scroll in their own region.

**Scale/Scope**: 4 screens (Overview, All orders, Order, AI usage), about 12 components, 6 hooks and
6 pure lib modules in `features/admin`. 2 new API functions (`listAllOrders`, `getUsageSummary`) in
1 changed and 1 new service module. 1 shared helper split (`uniqueOrders`) and 1 hook moved to
shared (`useStatusAnnouncements`). 3 new primitives. 2 app route wrappers. 1 e2e spec. New
assumptions A-28 to A-30, and A-01 moved to Resolved. 1 cross-repo chore (ecommerce-infra route).

No NEEDS CLARIFICATION remain: the gateway route was decided in Clarifications (2026-12-04), and the
technical choices are R1–R17.

## Constitution Check

_GATE: Must pass before Phase 0 research. Re-checked after Phase 1 design (below)._

| #    | Principle                | How this plan complies                                                                                                                                                                                                                                                                                                                                                                                                 | Status |
| ---- | ------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------ |
| I    | Layered architecture     | Everything lives in `features/admin`, with one key factory, `adminKeys`, built on `ORDERS_QUERY_ROOT` and the new `AI_USAGE_QUERY_ROOT`. There are no imports from `features/orders`: the shared needs move to `shared` (`uniqueOrders`, `useStatusAnnouncements`). Components render, and hooks own queries, URL state and derivations. Server state is in Query, filters in the URL, the range draft in the form.    | ✅     |
| II   | Security first           | All HTTP goes through `shared/api`, GraphQL uses variables, and ids are encoded in links. The role check is a convenience: services decide, and a `403` on any page shows no-access with no stale data (R8). `401` goes only to the central handler. Customer ids, reasons and model ids render as text. There is no Identity lookup of personal data. Single origin, with no dev rewrite (R1).                        | ✅     |
| III  | Assistant & HITL         | Not affected. The usage page shows aggregates only, and no assistant text.                                                                                                                                                                                                                                                                                                                                             | ✅     |
| IV   | Reliability & live state | Every read has the default timeout and is aborted on key change or unmount. Reads retry within bounds, with no retry after `401` or `403`. There are no mutations. Pending orders in the admin list and detail are polled on the shared schedule (`usePendingPolling`, ADR 0005), paused while hidden (R5). Each region fails on its own (Overview cards, route boundaries).                                           | ✅     |
| V    | API contracts            | Only the documented `orders` and `order` queries and `GET /usage/summary` are used, validated with zod (cost as a decimal string, rates in [0, 1], nullables). An invalid response leads to the error state. Unknown status, grouping and key values are neutral. Gaps A-28 to A-30 are recorded, and A-01 is resolved. Amounts use `formatAmount` (A-16). The cost is shown verbatim and totals are never recomputed. | ✅     |
| VI   | Design system            | New primitives `StatTile`, `BarChart` and `TableScroll` each get tests, `/styleguide` states and `docs/design-system.md` rows in the same PR. `StatusBadge`, `Tabs`, `NoAccessState`, `ErrorState`, `EmptyState`, `OrderRail`, `Skeleton` and `UpdatingIndicator` are reused. Chart fills use token classes, and bar widths are SVG attributes, not inline styles. Status is always colour + icon + word.              | ✅     |
| VII  | UX quality               | Four states (plus not-found, forbidden, range-refused and updating) per page and card ([ui.md](contracts/ui.md)). Skeletons appear after 300 ms. Plain copy with a next step. Range errors show on submit, next to the fields, with focus moved there. The URL holds the state, so Back, reload and deep links work. Tables scroll in their own container.                                                             | ✅     |
| VIII | Accessibility            | Sub-nav with `aria-current`. One focused `h1` per page with a unique title. Tables have captions and scoped headers, and full ids for AT. The chart has a figure, caption and description with the table as its equivalent (SVG `aria-hidden` only then). Polite count and status announcements. 44 px targets, 360 px, keyboard order defined, axe in every component test and in e2e.                                | ✅     |
| IX   | Performance              | The admin pages share one `React.lazy` chunk that customers never load (R2). There is no new dependency. Lists are paginated at 20.                                                                                                                                                                                                                                                                                    | ✅     |
| X    | Observability & privacy  | Only the logger is used, and nothing admin-specific is logged. Validation failures log the path and issue count only (the existing client). The reference id is shown from `X-Request-Id`. No customer ids, order contents or tokens in logs or reports (FR-044).                                                                                                                                                      | ✅     |
| XI   | Coverage                 | Every new module gets happy-path and edge tests: empty, error, 403, 401, 422, 503, timeout, invalid response, unknown status or key, null measures, load-more failure. The 80% gate applies.                                                                                                                                                                                                                           | ✅     |
| XII  | Testing strategy         | Unit (range, format, counts, failure, filter), hook and component tests with axe and fake time, contract tests for both reads, and e2e for admin sign-in (a critical flow). Behavioural names, role queries, no sleeps, fake fixtures.                                                                                                                                                                                 | ✅     |
| XIII | Branching                | `feature/US-07-admin-area` with `feat(US-07): …` commits. The infra change goes on its own `chore/gateway-ai-usage-route` branch in ecommerce-infra. Screenshots are listed in the quickstart.                                                                                                                                                                                                                         | ✅     |
| XIV  | Build integrity          | `npm run check` after every task, and `npm run e2e` before finishing (critical flow).                                                                                                                                                                                                                                                                                                                                  | ✅     |
| Docs | Documentation standards  | `docs/api-assumptions.md` (verified admin facts, A-28 to A-30, A-01 resolved, documented endpoints that are not built). `docs/design-system.md` + `/styleguide`. README feature list, `src/features/README.md`, `src/shared/api/README.md` and `src/shared/ui/README.md`. No ADR is needed: no new dependency, pattern or deviation.                                                                                   | ✅     |

**Result**: PASS, no violations.

**Post-design re-check (after Phase 1)**: PASS.

- The admin feature imports only `shared`. The two pieces it would have copied from
  `features/orders` (row de-duplication, status announcements) move to `shared/lib` with unchanged
  behaviour, and the orders feature's imports and tests follow them.
- No admin data lives outside Query or the URL. The "keep the last valid result" behaviour comes
  from the URL not changing on an invalid range, not from copying data.
- `adminFailure` maps by `messageKey`, so GraphQL `FORBIDDEN` and REST `403` behave the same. No
  raw code reaches the copy.
- `BarChart` meets "no inline styles": SVG `width` attributes are presentation attributes and the
  fills are token classes. This is verified by the lint run in the gate.
- The polling of pending admin rows reuses the existing schedule and indicator, with no new timing
  constants.

## Project Structure

### Documentation (this feature)

```text
specs/007-admin-area/
├── spec.md                       # + Clarifications (gateway route)
├── plan.md                       # this file
├── research.md                   # Phase 0: R1–R17
├── data-model.md                 # Phase 1
├── quickstart.md                 # Phase 1: automated, real-stack and manual validation
├── contracts/
│   ├── admin-api.md              # reads, answers, contract tests, MSW, infra route
│   ├── admin-module.md           # shared / feature / app surfaces
│   └── ui.md                     # layout, copy, states, keyboard order
├── checklists/requirements.md
└── tasks.md                      # Phase 2 (/speckit-tasks)
```

### Source code (repository root)

```text
src/
├── app/
│   ├── AdminRoute.tsx                 # CHANGE: React.lazy → AdminLayout (sub-nav + Outlet)
│   ├── AdminPageRoute.tsx             # NEW: React.lazy per admin page (+ test via routes.test)
│   ├── routes.tsx                     # CHANGE: admin index / orders / orders/:orderId / ai-usage
│   ├── routes.test.tsx, AppLayout.test.tsx, sessionWiring.test.ts   # CHANGE: admin cases
│   └── styleguide/StyleguidePage.tsx  # CHANGE: StatTile, BarChart, TableScroll
├── features/
│   ├── admin/                         # REWORK (placeholder AdminPage removed)
│   │   ├── index.ts, pages.ts, adminKeys.ts                                   (+ test)
│   │   ├── AdminLayout.tsx, AdminOverviewPage.tsx, AdminOrdersPage.tsx,
│   │   │   AdminOrderPage.tsx, AdminUsagePage.tsx                             (+ tests)
│   │   ├── hooks/useAdminOrders, useAdminOrdersFilter, useAdminOrder,
│   │   │        useUsageQuery, useUsageSummary, useAdminOverview             (+ tests)
│   │   ├── components/AdminNav, AdminOrdersTable, AdminOrderSummary,
│   │   │              AdminOrderItemsTable, AdminFailureState, UsageRangeForm,
│   │   │              UsageTiles, UsageGroupsTable, UsageChart, OverviewOrdersCard,
│   │   │              OverviewAssistantCard, OverviewGuardrailsCard          (+ tests)
│   │   └── lib/failure, usageRange, usageFormat, statusCounts, statusFilter, copy  (+ tests)
│   └── orders/hooks/useStatusAnnouncements.ts   # MOVED → shared/lib (imports updated)
└── shared/
    ├── api/services/
    │   ├── orders.ts                  # CHANGE: ADMIN_ORDERS_QUERY, listAllOrders
    │   ├── orders.contract.test.ts    # CHANGE: AdminOrders fixtures
    │   ├── aiUsage.ts                 # NEW: paths, root key, schemas, getUsageSummary (+ test)
    │   └── aiUsage.contract.test.ts   # NEW
    ├── lib/
    │   ├── orders.ts                  # CHANGE: uniqueOrders (dedupeOrders built on it)
    │   └── useStatusAnnouncements.ts  # MOVED (+ test)
    ├── ui/
    │   ├── StatTile.tsx               # NEW (+ test)
    │   ├── BarChart.tsx               # NEW (+ test)
    │   └── TableScroll.tsx            # NEW (+ test)
    └── test/handlers/admin.ts         # NEW: adminOrdersHandlers, usageHandlers

e2e/admin.spec.ts, e2e/support/admin.ts           # NEW
docs/api-assumptions.md, docs/design-system.md    # CHANGE
README.md, src/features/README.md, src/shared/{api,ui,lib}/README.md   # CHANGE

ecommerce-infra (separate chore PR): gateway/dynamic/routes.yml   # ai-usage router (R1)
```

**Structure Decision**: This keeps the existing single-SPA, feature-based layout
(app → features → shared). All admin screens and logic are in `src/features/admin`. Shared
changes are limited to two read functions, one helper split, one hook move, three primitives and
test handlers. The app layer gains only route wiring.

## Delivery order (input for /speckit-tasks)

1. **Infra chore** (ecommerce-infra, in parallel): the `ai-usage` route, so the real-stack
   acceptance can run at the end.
2. **Foundation**: `listAllOrders` and `aiUsage.ts`, with contract tests and MSW handlers.
   `uniqueOrders` and the move of `useStatusAnnouncements`. `adminKeys`, `adminFailure` and copy.
   The routes (`AdminRoute`, `AdminPageRoute`, children), `AdminLayout` and `AdminNav`. The
   placeholder is removed.
3. **US3 (P1) guard first**: no-access on role and on service `403` for every page skeleton, a
   test that no request or chunk is made for a customer, and session clear.
4. **US1 (P1)**: the `TableScroll` primitive, the All orders page (filter, Load more, polling,
   announcements) and the Order page (summary, timeline, items, not found).
5. **US2 (P1)**: the `StatTile` and `BarChart` primitives (docs and styleguide), the usage query in
   the URL, tiles, the groups table, the chart, empty and updating states.
6. **US4 (P2)**: `usageRange` validation, `UsageRangeForm` errors and focus, and the 422 mapping.
7. **US5 (P2)**: `countByStatus` and the three Overview cards with independent states.
8. **Polish**: e2e, assumptions doc (A-28 to A-30, A-01 resolved, endpoints not built), READMEs,
   the real-stack quickstart and screenshots.

## Complexity Tracking

No constitution violations to justify.
