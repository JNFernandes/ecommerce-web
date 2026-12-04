# Research: US-07 Admin area (read-only)

Phase 0 of [plan.md](plan.md). Each decision follows Decision / Rationale / Alternatives. Facts
were checked on 2026-12-04 against `ecommerce-orders/README.md` and `docs/schema.gql`,
`ecommerce-ai/docs/observability.md` ("Usage summary"), `ecommerce-ai/docs/reference.md`,
`ecommerce-ai/docs/known-limitations.md`, the ecommerce-ai route and response models
(`src/ecommerce_ai/api/usage.py`, the source of its OpenAPI description) and
`ecommerce-infra/gateway/dynamic/routes.yml`.

## R1. Gateway route for the usage summary (FR-050, new A-28)

**Decision**: A separate ecommerce-infra chore PR (`chore/gateway-ai-usage-route`) adds the
router `ai-usage` with the rule ``Path(`/api/ai/usage/summary`)`` and the **buffered** chain
`[rate-limit-ai, api, strip-ai]` (a plain JSON `GET`, like `ai-chat`), and adds the line to the
route comment at the top of `routes.yml`. The web calls `/api/ai/usage/summary` like every other
call. No Vite rewrite and no direct `:8002` call. Mocked unit, component and PR e2e tests do not
depend on it. The real-stack acceptance (SC-007, AI usage part) and the nightly e2e need it merged.
A new open entry **A-28** records this until then.

**Rationale**: This is the clarified answer (spec, Clarifications 2026-12-04, precedent US-06 R1).
It matches follow-up 2 in ecommerce-ai's `known-limitations.md` and ADR 0006 there. It keeps a
single origin (principle II) and keeps the gateway an allowlist. The service enforces `ADMIN`
itself, so the route needs no extra middleware.

**Alternatives**: A dev-only proxy rewrite to `:8002`. Rejected: it bypasses the gateway's rate
limit and headers, and the container build would still answer 404. Building the page without the
route. Rejected: SC-007 could never pass.

**Housekeeping found while checking**: the decision route of US-06 (A-01) is merged in
ecommerce-infra (`chore(gateway): route the assistant approval decision`, PR #27, router
`ai-chat-decision`). A-01 moves to **Resolved** in the same docs change.

## R2. Admin routes and the lazy chunk (FR-001, FR-004, FR-005)

**Decision**: Keep the existing guard nesting `RequireSession → RequireRole("ADMIN")` and grow the
`admin` route into a small tree:

```text
admin                      element: <AdminRoute />           (React.lazy → AdminLayout: sub-nav + <Outlet/>)
├── index                  element: <AdminPageRoute page="overview" />
├── orders                 element: <AdminPageRoute page="orders" />
├── orders/:orderId        element: <AdminPageRoute page="order" />
└── ai-usage               element: <AdminPageRoute page="usage" />
```

`AdminRoute` and `AdminPageRoute` live in `src/app` and use `React.lazy` on
`@/features/admin/pages`, never a route-level `lazy`. A route-level `lazy` is fetched as soon as
the path matches, before `RequireRole` renders. That is why US-01 R9 chose `React.lazy` for
`/admin`, and every admin child keeps the same rule. All pages are exported from one module, so
Vite emits one `admin` chunk. Each child keeps `ErrorBoundary: RouteError`.

**Rationale**: It gives a non-admin zero admin requests and zero admin code (FR-004, SC-003),
because `RequireRole` renders the no-access page in place of the outlet before any lazy component
mounts. Nested routes give `aria-current` sub-navigation, deep links and Back for free.

**Alternatives**: Route-level `lazy` on the children. Rejected: it loads the chunk for customers.
A single `/admin` page with in-page tabs. Rejected: the spec asks for addresses per page
(`/admin/orders`, `/admin/ai-usage`) and deep links to an order.

## R3. Reading every order (FR-010, FR-012)

**Decision**: Add `listAllOrders({ status?, offset, limit? })` to `shared/api/services/orders.ts`.
It sends a new `AdminOrders` operation, the documented `orders` query **without** `customerId`:
`orders(status: $status, limit: $limit, offset: $offset)`, with the same selection as `MyOrders`.
The page size is 20 (`ORDERS_PAGE_SIZE`). The single order reuses `getOrderDetail`
(`ORDER_DETAIL_QUERY`), which already returns any order for an `ADMIN` and `null` for an unknown
id. The status filter is sent as the documented `OrderStatus` variable, so the service filters
(FR-012).

**Rationale**: The Orders README says there is no separate admin list: the same `orders` query
returns every order to an `ADMIN`, newest first. One function per documented operation
(principle V). Leaving `customerId` out is the documented way to ask for all orders. Sending the
admin's own id would narrow the list to nothing.

**Alternatives**: Calling `listMyOrders` with an empty `customerId`. Rejected: that sends a
meaningless filter and hides the intent. Using Identity's user list to add names. Rejected: it has
no `customerId` filter (spec findings), so it would mean N lookups of personal data.

## R4. Paging, de-duplication and the admin list hook

**Decision**: `useAdminOrders(status)` uses `useInfiniteQuery` like the customer list (US-04 R2).
The next offset is the number of rows received. Rows are flattened and de-duplicated by
`orderId`. The current `dedupeOrders(pages, customerId)` in `shared/lib/orders.ts` is split:
`uniqueOrders(pages)` (keeps the first occurrence) is used by admin, and `dedupeOrders` becomes
`uniqueOrders` plus the customer filter. No customer filter is applied for admin. The hook exposes
`totalCount` (from the newest page) for "Showing 40 of 132 orders" (FR-013) and the id of the first
row added by "Load more" for focus. A `FORBIDDEN` answer gives `state: 'forbidden'` (no retry, no
rows).

**Rationale**: It is the same proven offset-paging behaviour. It shares the pure helper instead of
copying it, which keeps the feature boundary (no admin → orders import).

**Alternatives**: A numbered `Pagination`. Rejected: the spec asks for "Load more". Re-filtering
by status on the client. Rejected: FR-012 says the service filters.

## R5. Live status in the admin views (principle IV, ADR 0005)

**Decision**: The constitution's polling rule covers any visible `PENDING` order, admin views
included:

- **List**: while any shown row is `PENDING`, the infinite query refetches on the shared schedule
  (`usePendingPolling`: 3 s, backing off to 15 s), paused while the tab is hidden. This re-reads
  the loaded pages (at most `rows / 20` small reads). An "Updating" indicator shows, as on the
  customer list.
- **Detail**: while the order is `PENDING`, `getOrderDetail` is polled on the same schedule.
- **Announcements**: `useStatusAnnouncements` moves from `features/orders/hooks` to
  `shared/lib/useStatusAnnouncements.ts` (it already depends only on `shared/lib/orders`). Both
  features import it from there, and the admin list and detail announce status changes politely.
- The Overview shows counts, not orders, so it is not polled.

**Rationale**: Principle IV says "while any visible order is `PENDING`" without a role exception,
and principle VIII requires status changes to be announced. Moving the hook follows principle I:
code needed by two features moves to `shared`.

**Alternatives**: A platform-wide pending watch (`PendingOrders` without `customerId`, limit 100)
that patches rows. Rejected: across all customers, more than 100 orders can be pending, so it
would miss rows. Re-reading the shown pages is exact. No polling for admin. Rejected: it breaks
principle IV.

## R6. Usage summary API module (FR-020, FR-041)

**Decision**: Add a new service module `shared/api/services/aiUsage.ts` with `aiUsagePaths.summary`
`'/ai/usage/summary'` and `getUsageSummary({ from, to, groupBy }, { signal })`. It is a `GET` with
the query built by `URLSearchParams`, `sendRequestId: true` (ecommerce-ai documents
`X-Request-Id`) and the default timeout, so it is a safe read with bounded retries. The response
is validated with zod (see [data-model.md](data-model.md)):

- `estimatedCostUsd`: a **string** matching `^\d+(\.\d+)?$`. It is never converted to a number
  (FR-024).
- `calls`, `inputTokens`, `outputTokens`: non-negative integers.
- `latencyP50Ms`, `latencyP95Ms`, `guardrailBlocks`: non-negative integers or `null`.
- `errorRate`, `fallbackRate`: numbers in `[0, 1]` or `null` (A-29).
- `groupBy`: free text, mapped to a known grouping or a neutral fallback. `key`: a string or
  `null`.
- `from`, `to`: `YYYY-MM-DD` strings.

**Rationale**: The usage summary belongs to ecommerce-ai but not to the chat contract that
`assistant.ts` mirrors. A separate module keeps "one function per documented endpoint" readable and
leaves the chat module unchanged. The field types follow the response model (`UsageStatsResponse`,
Pydantic `Decimal` → JSON string).

**Alternatives**: Adding the function to `assistant.ts`. Rejected: that module is the chat
contract and its README says listing endpoints are out of it. Parsing the cost as a float.
Rejected: FR-024 asks for the same digits, and floats would lose them.

## R7. Error mapping for admin reads (FR-003, FR-022, FR-040)

**Decision**: A pure `adminFailure(error)` in `features/admin/lib/failure.ts` maps an `ApiError` to:

| Condition                                                         | Kind           | Shown                                                                                                        |
| ----------------------------------------------------------------- | -------------- | ------------------------------------------------------------------------------------------------------------ |
| `messageKey === 'forbidden'` (REST `403`, GraphQL `FORBIDDEN`)    | `forbidden`    | `NoAccessState` in place of the page or summary content. No retry, no earlier data.                          |
| `messageKey === 'badRequest'` on the usage read (`422`)           | `rangeRefused` | "This date range can't be shown. Choose a range of 90 days or less." next to the dates.                      |
| `messageKey === 'unavailable'` (`502`/`503`/`504`, after retries) | `unavailable`  | `ErrorState` "The admin data is unavailable right now. Try again shortly.", with Retry and the reference id. |
| `network`, `timeout`                                              | `offline`      | `ErrorState` "We couldn't reach the shop. Check your connection and try again.", with Retry.                 |
| `invalidResponse`, `server`, anything else                        | `failed`       | `ErrorState` "Something went wrong loading this page.", with Retry and the reference id when present.        |
| `unauthorized`                                                    | (none)         | Never shown: the central `handleUnauthorized` already ended the session (FR-042, US3-5).                     |

Copy never shows a status, code or service text (SC-004).

**Rationale**: It is a single mapping that can be tested as a table. Using `messageKey` instead of
`code` covers both the GraphQL `FORBIDDEN` code and the REST `403`, whose `code` is `HTTP_403`
because FastAPI's `{detail}` body carries none.

**Alternatives**: Each page maps errors itself. Rejected: copy would drift and violate the "no raw
codes" rule.

## R8. Forbidden wipes the earlier data (US3-3)

**Decision**: Hooks compute the view state before choosing data. When the latest attempt failed
with `forbidden`, the state is `forbidden` even if `data` or `placeholderData` is present, and
components receive no rows, tiles or groups. On the usage page, `placeholderData: keepPreviousData`
is used only for the success path.

**Rationale**: TanStack Query keeps the last data after an error, and showing it after a `403`
would leak data the service now refuses.

**Alternatives**: `queryClient.removeQueries` on `403`. Rejected: it is imperative and racy. Making
it a pure state choice is easier to test.

## R9. UTC dates, the default range and validation (FR-020, FR-021, US4)

**Decision**: Pure helpers in `features/admin/lib/usageRange.ts` work on `YYYY-MM-DD` strings and
UTC only:

- `utcToday(nowMs)` returns `new Date(nowMs).toISOString().slice(0, 10)`.
- `defaultRange(today)` returns `{ from: today − 6 days, to: today }`, 7 days inclusive.
- `daysInclusive(from, to)` is computed with `Date.UTC`, never local time.
- `validateRange(from, to)` returns `ok`, `reversed` ("The start date must be on or before the end
  date.") or `tooLong` ("Choose a range of 90 days or less.") when `daysInclusive > 90`.
- `readUsageParams(searchParams, today)` accepts `from`, `to` and `groupBy` only when they are
  well-formed real dates, a valid range and a documented grouping. Otherwise it returns the
  defaults, and nothing invalid is ever requested (edge case "Range or grouping in the address is
  invalid").

The form has two labelled `type="date"` inputs (`TextField`) and an **Apply** button. Errors show on
submit, next to the dates, announced, with focus moved to the first invalid field (principle VII
forms). Apply pushes `?from&to&groupBy` (the URL is the state). An invalid range never changes the
URL, so the last valid result stays on screen (FR-021). The page states "Dates are in UTC" next to
the inputs.

"Today" comes from the browser's clock. The page always sends `from` and `to`, so the service's
own default is never used. A browser clock that is wrong by a day shifts the default range, but
the request is never refused for that, because the service does not reject future days. This is
recorded as **A-30**. **A-29** records that `errorRate` and `fallbackRate` are 0–1 fractions: the
docs say "share", and the response model is a `float` share of `calls`.

**Rationale**: The service counts days in UTC and validates the same two rules, so checking first
on the page avoids needless `422`s. Strings avoid time-zone drift. Server-side `422` is still
handled (R7).

**Alternatives**: Applying on every change. Rejected: half-typed dates would send requests. A date
range picker library. Rejected: native inputs are accessible and cost 0 kB.

## R10. Grouping control (FR-020, FR-025)

**Decision**: The existing `Tabs` primitive, labelled "Group by", with Day, Model and Kind. It
updates `?groupBy=` (`day` is omitted from the URL) and keeps `from` and `to`. The tab panel holds
the groups table and the chart. The guardrail blocks column appears only when the response's
`groupBy` is `day`, read from the **response**, not the request. Keys: a day is shown with
`formatDate` from a UTC date, a `null` model as "No model answered", `chat` as "Chat", `triage` as
"Triage", and any other key as plain text.

**Rationale**: `Tabs` is the documented primitive for "switch views in place", and the customer
orders list uses it the same way. Reading the response's grouping keeps the table consistent with
the data even while an older answer is shown.

**Alternatives**: A `Select`. It works, but it hides three short options behind a click.

## R11. Number formatting (FR-023, FR-024)

**Decision**: Pure formatters in `features/admin/lib/usageFormat.ts` (only admin uses them):

- Counts use `Intl.NumberFormat('en-US')` with thousands separators.
- Latency is `"1,234 ms"`.
- A rate is `rate × 100` with one decimal, written `"2.5%"`, via `Intl.NumberFormat` percent style
  with `minimumFractionDigits: 1` and `maximumFractionDigits: 1`.
- Cost is `"US$ " + estimatedCostUsd`, unchanged.
- `null` becomes `{ text: '—', label: 'not available' }`. The primitive renders the dash
  `aria-hidden` with a visually hidden "not available".

The page never sums, rounds or recomputes a total. Tiles read `totals`, and rows read each group.

**Rationale**: The app is English only (constitution scope), so a fixed `en-US` locale gives stable
test output. The cost string goes straight through (SC-002 digit-for-digit).

**Alternatives**: `formatMoney({ amount, currency: 'USD' })`. Rejected: it parses to a float and
rounds to 2 decimals, which breaks FR-024.

## R12. New shared primitives: `StatTile`, `BarChart`, `TableScroll` (FR-026, FR-052, FR-060)

**Decision**: Three primitives in `shared/ui`, each with tests (axe), a `/styleguide` entry and a
`docs/design-system.md` row:

- **`StatTile`** shows a label, a value and an optional hint ("today (UTC)"), with a
  "not available" form. Both the Overview and AI usage use it (two places → a primitive, principle
  VI). It is a `div` with the label in a `<dt>`/`<dd>` pair inside a `<dl>` grid supplied by the
  caller.
- **`BarChart`** is a horizontal bar chart in a `<figure>`. The visible `<figcaption>` holds the
  title and a text description. The axes are labelled, and every bar is drawn as an SVG `<rect>`
  whose `width` **attribute** is a percentage of the largest value (SVG attributes, not inline
  styles, so the lint rule holds). Each value is written as text beside its bar. Fills come from
  tokens via classes (`fill-spruce`, `fill-line` for the track), and meaning never depends on
  colour, because every bar has its label and number. Props: `title`, `description`, `xLabel`,
  `yLabel`, `data: {label, value}[]`, `dataTableId?`. When `dataTableId` is given, the SVG is
  `aria-hidden` and the description names the table ("The same numbers are in the table below").
  Without it, the SVG gets `role="img"` and a generated text alternative. Zero values draw no bar
  and still show "0". No library, no animation.
- **`TableScroll`** is a `role="region"` container with `aria-label` and `tabIndex={0}` and
  `overflow-x-auto`. It wraps the three admin tables so they scroll inside themselves at 360 px
  (FR-060). The orders feature does not change.

**Rationale**: FR-026 forbids a charting library and requires the table equivalent. SVG percentage
widths avoid both inline styles and arbitrary px classes. Three tables in one feature, and future
admin tables, justify a primitive under the "two places" rule.

**Alternatives**: CSS width via `style`. Rejected: inline styles are lint-banned. A Tailwind width
class per value (`w-[37%]`). Rejected: arbitrary values are banned and do not scale. Recharts or
visx. Rejected: FR-026, and 30–90 kB.

## R13. Overview composition (FR-030, FR-031, US5)

**Decision**: There are two independent queries, so a failure in one does not hide the other:

1. `adminKeys.ordersOverview()`: `listAllOrders({ offset: 0 })` (20 rows). A pure
   `countByStatus(rows)` gives Pending, Confirmed, Cancelled and Other, plus `totalCount`. The tile
   says "On the newest 20 orders" (the page size is stated) and "132 orders in total".
2. `adminKeys.usage({ from: today, to: today, groupBy: 'day' })`: one read gives both the
   "Assistant today (UTC)" summary (calls and cost from `totals`) and the "Guardrails today (UTC)"
   summary (`totals.guardrailBlocks`, provided for `day`). Each summary renders its own loading,
   error and no-access state from that query. A failure in the usage read shows in both usage
   summaries, while the orders summary is unaffected (US5-5).

"Today" is `utcToday(Date.now())` at mount and is not re-computed when midnight passes.

**Rationale**: It uses the fewest requests that still meet the independence requirement. The day
grouping is the only one that provides guardrail blocks (spec findings).

**Alternatives**: A separate read for the guardrails summary. Rejected: it would send the identical
request twice. Counting statuses over every order. Rejected: it would need every page, and the
spec says to label the newest page instead.

## R14. Query keys, caching and session isolation (FR-043)

**Decision**: There is one factory, `adminKeys`, in `features/admin/adminKeys.ts`. Order keys
build on `ORDERS_QUERY_ROOT`: `['orders', 'admin', 'list', status]`,
`['orders', 'admin', 'overview']` and `['orders', 'admin', 'detail', orderId]`. This keeps them
apart from the customer's `['orders', 'detail', id]`, so an admin and a customer view never share
an entry, while a placement's invalidation of the root still reaches them. Usage keys build on a
new `AI_USAGE_QUERY_ROOT = ['ai-usage']` exported by `aiUsage.ts`:
`['ai-usage', 'summary', from, to, groupBy]`. The default `staleTime` (30 s) applies. Session end
already runs `queryClient.cancelQueries()` and `clear()` (`sessionWiring.ts`), which removes every
admin entry, so no new wiring is needed. A test proves it for an admin key.

**Rationale**: It follows one factory per feature (principle I) and the US-06 pattern of shared
roots. The existing session wiring already meets FR-043.

**Alternatives**: `gcTime: 0` on admin reads. Rejected: it is not needed because the clear on
session end covers it, and it would refetch on every sub-nav click.

## R15. Accessibility details (FR-061, FR-062)

**Decision**:

- **Sub-navigation**: `AdminNav` is a `<nav aria-label="Admin">` with `NavLink`s (Overview `end`,
  Orders, AI usage). It sets `aria-current="page"` and uses the spruce-tint selected style. The
  Orders link stays current on `/admin/orders/:id`.
- **Headings**: each page has one `h1` with `tabIndex={-1}`, so `useRouteFocus` focuses it.
- **Titles**: "Admin overview", "All orders · Admin", "Order 2EF4C203 · Admin", "AI usage · Admin"
  and "You do not have access".
- **Breadcrumb** on the order page: `<nav aria-label="Breadcrumb">` with Admin › All orders ›
  Order 2EF4C203.
- **Tables**: a `<caption>`, `scope="col"` headers and numbers right-aligned with tabular figures.
  A short id is shown as visible text, with the full id in `<span class="sr-only">` and the visible
  short id `aria-hidden`.
- **Announcements**: a polite `role="status"` region per page announces "Showing 20 of 132 orders"
  after a filter or load-more change, the group count after a range or grouping change ("7 days
  shown"), and status changes (R5).
- **Targets**: every control is ≥ 44 × 44 px via the existing primitives.

**Rationale**: It meets the spec's accessibility FRs with existing patterns (US-04 tabs, US-06
route focus).

**Alternatives**: None worth noting.

## R16. End-to-end coverage

**Decision**: Add `e2e/admin.spec.ts`, which mocks the network with `page.route`. It covers: admin
sign-in → Admin → Orders → filter Cancelled → open an order (with axe); AI usage defaults, a
grouping switch and a range that is too long; and a customer opening `/admin/ai-usage` gets "You
do not have access" with **no** request to `/api/graphql` or `/api/ai/usage`, and no admin chunk is
requested. Support helpers go in `e2e/support/admin.ts`.

**Rationale**: "Admin sign-in" is a critical flow in principle XII, and SC-003 needs network-level
proof.

**Alternatives**: Component tests only. Rejected: they cannot show that the chunk is not loaded.

## R17. Wording of the unknown status badge (edge case "Unknown status")

**Decision**: Admin uses the existing `StatusBadge` neutral fallback unchanged: bone background,
info icon and the word **"Unknown"**. The Overview counts such orders as "Other". The spec's edge
case wording ("Unknown status") is met in meaning. The badge always sits in a "Status" column or
next to a "Status" label, so it reads as "Status: Unknown". `/speckit-tasks` should align the spec
line to "Unknown" rather than change the primitive.

**Rationale**: Principle VI says a status looks and reads the same everywhere. Changing the
primitive's word only for admin would fork it, and changing it app-wide would alter the customer
screens outside this story's scope.

**Alternatives**: A `fallbackWord` prop. Rejected: two words for the same state is the inconsistency
principle VI forbids.
