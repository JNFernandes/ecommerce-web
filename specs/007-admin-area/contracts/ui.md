# Contract: admin screens (layout, copy, states, keyboard)

All admin pages render inside the normal `AppLayout` (the same header and `PageShell`). Every page
starts with `AdminNav`, then its own `h1`. Copy is sentence case and never shows a status code, an
error code or service text.

## Shared frame

```text
┌ AppHeader (Shop · Orders · Admin[current]) ─────────────────────────────┐
│ nav "Admin":  [Overview] [Orders] [AI usage]     ← aria-current="page"  │
│ h1 (focus target)                                                       │
│ …page content…                                                          │
│ <div role="status" class="sr-only">  polite announcements               │
└─────────────────────────────────────────────────────────────────────────┘
```

No-access (role check and service `403`): `NoAccessState` with the title "You do not have access"
and the description "This page is for administrators. If you think you should have access, ask an
administrator." For a whole page it uses `headingLevel={1}`. Inside an Overview card it uses
`headingLevel={2}` with the same title. The page `title` is "You do not have access".

Error (`AdminFailureState`, wrapping `ErrorState`). The body copy depends on the failure (R7), then
a **Retry** button and, when present, "Reference: {requestId}" with Copy.

## `/admin`: Overview (title "Admin overview", h1 "Admin")

Three cards in a responsive grid (1 column below `md`). Each card has an `h2`, its own four states
and a link.

| Card       | Success content                                                                                                                                            | Link                                |
| ---------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------- |
| Orders     | A `dl` with Pending n · Confirmed n · Cancelled n · Other n (each a `StatusBadge` + count, Other neutral). "On the newest 20 orders · 132 orders in total" | "View all orders" → `/admin/orders` |
| Assistant  | `StatTile` "Calls" and `StatTile` "Estimated cost" (`US$ 0.275142`), hint "today (UTC)"                                                                    | "View AI usage" → `/admin/ai-usage` |
| Guardrails | `StatTile` "Guardrail blocks", hint "today (UTC)"                                                                                                          | "View AI usage" → `/admin/ai-usage` |

Empty (orders): "No orders yet. Orders placed by customers will appear here." The assistant card
with 0 calls shows "0" and "US$ 0.000000", because a zero is a value.

## `/admin/orders`: All orders (title "All orders · Admin", h1 "All orders")

The intro line reads "Every customer's orders, newest first. This view is read-only."

`Tabs` "Filter by status": All · Pending · Confirmed · Cancelled → `?status=` (absent = All).

`TableScroll` "All orders table" › `<table>` caption "All orders" (sr-only):

| Column   | Content                                                         |
| -------- | --------------------------------------------------------------- |
| Status   | `StatusBadge`                                                   |
| Order    | Link "2EF4C203" → `/admin/orders/{encoded id}`; sr-only full id |
| Customer | "A1B2C3D4"; sr-only full id                                     |
| Placed   | `formatDate(placedAt)` or "—" (not available)                   |
| Items    | `itemCount` or "—"                                              |
| Total    | `formatAmount(totalAmount)` or "—" (right-aligned, tabular)     |

Below the table: "Showing 40 of 132 orders", then **Load more** (hidden when `hasNextPage` is
false). After loading, focus goes to the first new row's order link. If Load more fails, an inline
`Alert` "We couldn't load more orders." with **Try again** appears, and the rows stay.

| State     | Shown                                                                                            |
| --------- | ------------------------------------------------------------------------------------------------ |
| loading   | `LoadingRegion` "Loading orders": 5 skeleton rows (after 300 ms)                                 |
| empty     | All: "No orders yet." / filtered: "No cancelled orders." + "Show all orders" (clears the filter) |
| error     | `AdminFailureState`                                                                              |
| forbidden | `NoAccessState` with `headingLevel={1}`, replacing the page's own h1 and content under the nav   |
| success   | the table, the count and Load more, plus `UpdatingIndicator` while polling pending rows          |

The polite region says "Showing 20 of 132 orders" after a filter change or Load more, and announces
status changes ("Order 2EF4C203 is now confirmed").

## `/admin/orders/:orderId`: Order (title "Order 2EF4C203 · Admin", h1 "Order 2EF4C203")

Breadcrumb `nav "Breadcrumb"`: Admin › All orders › Order 2EF4C203.

Summary (`dl`): Status (`StatusBadge`), Customer (short id + sr-only full), Placed, Confirmed or
Cancelled time (only the one that applies), Cancellation reason (when present, as text), Total.

`OrderRail` labelled "Order timeline", built from `buildOrderTimeline(order, null)`.

`TableScroll` "Order items table" › table caption "Items" with columns Product (short productId +
sr-only full), Quantity, Unit price, Subtotal, and a footer row "Total". All amounts are
`formatAmount`, shown exactly as returned.

There are **no buttons** other than Retry and links: no confirm or cancel (FR-006).

| State     | Shown                                                                                                   |
| --------- | ------------------------------------------------------------------------------------------------------- |
| loading   | Skeleton shaped like the summary, rail and table                                                        |
| notFound  | `EmptyState` h1 "Order not found", "There is no order with this reference." + link "Back to all orders" |
| error     | `AdminFailureState`                                                                                     |
| forbidden | `NoAccessState`                                                                                         |
| order     | as above, plus `UpdatingIndicator` while `PENDING`. Status changes are announced politely.              |

## `/admin/ai-usage`: AI usage (title "AI usage · Admin", h1 "AI usage")

The intro reads "How much the assistant is used and what it costs. Costs are estimates in US
dollars."

**Range form** (`UsageRangeForm`, a `<form>` labelled "Date range"):

```text
Start date [2026-11-28]   End date [2026-12-04]   [Apply]
Dates are in UTC, both included, up to 90 days.
⚠ Choose a range of 90 days or less.          ← next to the dates, announced, focus → Start date
```

**Group by** `Tabs`: Day · Model · Kind → `?groupBy=`.

**Tiles** (`dl` grid of `StatTile`, from `totals`), in order: Calls · Input tokens · Output tokens ·
Estimated cost · Median latency (p50) · 95th percentile latency (p95) · Error rate · Fallback rate ·
Guardrail blocks.

**Chart** (`BarChart`) has the title "Calls per day" (or model, or kind), the description "Each bar is
the number of assistant calls in that group. The same numbers are in the table below.", the x label
"Calls", the y label "Day" (or Model, or Kind) and `dataTableId` set to the table's id.

**Groups table** (`TableScroll` "Usage by day table", caption "Usage by day"), one row per group in
the service order. The columns are Day/Model/Kind, Calls, Input tokens, Output tokens, Estimated
cost, p50, p95, Error rate, Fallback rate, and Guardrail blocks for `day` only.

| State        | Shown                                                                                                                                    |
| ------------ | ---------------------------------------------------------------------------------------------------------------------------------------- |
| loading      | Skeleton tiles + table (after 300 ms); the form stays usable                                                                             |
| updating     | Previous result kept, `UpdatingIndicator` "Updating"; `aria-busy` on the results region                                                  |
| empty        | `EmptyState` "No usage in this period" + "The assistant wasn't used between {from} and {to}." (no tiles, chart or table)                 |
| rangeRefused | Inline message under the form: "This date range can't be shown. Choose a range of 90 days or less." The results region shows nothing new |
| error        | `AdminFailureState`                                                                                                                      |
| forbidden    | `NoAccessState`; no tiles or groups from earlier answers                                                                                 |
| success      | tiles, chart, table                                                                                                                      |

The polite region says "Usage for 7 days, grouped by day" after a change is applied and loaded.

## Keyboard order (every page)

Header → Admin sub-nav (3 links) → h1 → page controls in reading order (status tabs ← → arrows / range
inputs → Apply → group tabs) → table region (focusable, scrolls with arrows) → links in the table →
Load more. Nothing is reachable only by pointer. Focus is visible (2 px spruce outline).

## Responsive

From 360 px wide, the Overview cards and tiles stack in one column, the range inputs stack, and the
tables scroll inside `TableScroll` (never the page). The chart's labels wrap above their bars below
`sm`.
