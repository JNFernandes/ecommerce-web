# Data model: US-07 Admin area (read-only)

Phase 1 of [plan.md](plan.md). Wire shapes come from the documents listed in the spec. Nothing
here is stored by the web app beyond the TanStack Query cache, which is cleared when the session
ends.

## Wire entities (validated with zod in `shared/api`)

### AdminOrderRow (reuses `orderSummarySchema`)

| Field         | Type                            | Rule                                                  |
| ------------- | ------------------------------- | ----------------------------------------------------- |
| `orderId`     | string, non-empty               | Shown short (first 8, upper case); full id for AT     |
| `customerId`  | string, non-empty               | Shown short the same way; never looked up in Identity |
| `status`      | string, non-empty               | Free text: unknown → neutral badge "Unknown status"   |
| `placedAt`    | ISO string or `null`            | `null` → "—" labelled "not available"                 |
| `totalAmount` | number or `null`                | `formatAmount`, no currency (A-06, A-16)              |
| `items`       | `{ quantity: int }[]` or `null` | Item count = sum of quantities (`itemCount`)          |

### OrdersPage (reuses `ordersPageSchema`)

`items: AdminOrderRow[]`, `totalCount: int ≥ 0`, `hasNextPage: boolean`.

### AdminOrderDetail (reuses `orderDetailSchema`)

AdminOrderRow plus `confirmedAt`, `cancelledAt`, `cancellationReason` (string or `null`) and
`items: { productId, quantity ≥ 1, unitPrice, subtotal }[] | null`. `order: null` means not found.

### UsageMeasures (new, `aiUsage.ts`)

| Field              | zod                               | Display                                                      |
| ------------------ | --------------------------------- | ------------------------------------------------------------ |
| `calls`            | `int ≥ 0`                         | count with thousands separators                              |
| `inputTokens`      | `int ≥ 0`                         | count                                                        |
| `outputTokens`     | `int ≥ 0`                         | count                                                        |
| `estimatedCostUsd` | `string` matching `^\d+(\.\d+)?$` | `US$ ` + the string, unchanged; never parsed                 |
| `latencyP50Ms`     | `int ≥ 0` or `null`               | `1,234 ms` or "—" (not available)                            |
| `latencyP95Ms`     | `int ≥ 0` or `null`               | same                                                         |
| `errorRate`        | `number in [0, 1]` or `null`      | `× 100`, one decimal, `%`, or "—" (A-29)                     |
| `fallbackRate`     | `number in [0, 1]` or `null`      | same                                                         |
| `guardrailBlocks`  | `int ≥ 0` or `null`               | count or "—"; the column is hidden unless `groupBy` is `day` |

### UsageGroup

UsageMeasures plus `key: string | null`.

### UsageSummary

| Field     | zod                       | Rule                                                   |
| --------- | ------------------------- | ------------------------------------------------------ |
| `from`    | `YYYY-MM-DD` string       | The range applied by the service                       |
| `to`      | `YYYY-MM-DD` string       |                                                        |
| `groupBy` | string                    | Known: `day`, `model`, `kind`; other → keys as text    |
| `groups`  | `UsageGroup[]` (readonly) | In the service's key order; never re-sorted            |
| `totals`  | `UsageMeasures`           | The only source of the tiles; never summed by the page |

A response that fails any rule is an `INVALID_RESPONSE` error (error state, logged without data).

## View entities (feature `admin`)

### UsageQuery (the URL is the state)

| Param     | Values                 | Default                    | Invalid →            |
| --------- | ---------------------- | -------------------------- | -------------------- |
| `from`    | real `YYYY-MM-DD`      | `utcToday − 6 days`        | both dates → default |
| `to`      | real `YYYY-MM-DD`      | `utcToday`                 | both dates → default |
| `groupBy` | `day`, `model`, `kind` | `day` (omitted in the URL) | `day`                |

The range is valid when `from ≤ to` and `daysInclusive(from, to) ≤ 90`. A range in the URL that
fails these rules is treated as absent (defaults, no request with the bad values).

### RangeDraft (form state, local to `UsageRangeForm`)

`{ from: string, to: string }`, seeded from the applied query. On submit, `validateRange` returns:

| Result     | Message (next to the dates, announced)              | Effect                         |
| ---------- | --------------------------------------------------- | ------------------------------ |
| `ok`       | none                                                | Push `?from&to` (keep group)   |
| `reversed` | "The start date must be on or before the end date." | No request; focus "Start date" |
| `tooLong`  | "Choose a range of 90 days or less."                | No request; focus "Start date" |
| `invalid`  | "Enter a date as year, month and day."              | No request; focus the field    |

### OrdersStatusFilter (URL)

`?status=PENDING|CONFIRMED|CANCELLED`. An absent or unknown value means All (the control is reset,
and nothing is sent for an unknown value).

### AdminFailure (R7)

`forbidden | rangeRefused | unavailable | offline | failed`, plus `requestId?`. `unauthorized` is
never a view state.

### View states per page

| Page / region        | States                                                                                                                                                          |
| -------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Orders list          | `loading` (skeleton after 300 ms), `empty`, `error`, `forbidden`, `success`                                                                                     |
| Order detail         | `loading`, `notFound` (null, malformed id → no request), `error`, `forbidden`, `order`                                                                          |
| AI usage             | `loading`, `empty` (`totals.calls === 0`), `error`, `rangeRefused`, `forbidden`, `success` (+ `updating` while a new range loads with the previous result kept) |
| Overview: orders     | `loading`, `empty` (`totalCount === 0`), `error`, `forbidden`, `success`                                                                                        |
| Overview: assistant  | `loading`, `error`, `forbidden`, `success` (0 calls is a value, not empty)                                                                                      |
| Overview: guardrails | `loading`, `error`, `forbidden`, `success`                                                                                                                      |

### StatusCounts (Overview, pure `countByStatus`)

`{ pending, confirmed, cancelled, other, sampleSize, totalCount }`. `sampleSize` is the number of
rows read (≤ 20), and `totalCount` is the service's value.

### Derived values (pure, never stored)

- `shortId(id)`: the existing `shortOrderId`, also applied to customer ids.
- `itemCount(items)`: existing.
- `buildOrderTimeline(order, null)`: existing. The admin view passes `null` for the refund
  (notifications are customer-scoped, FR-016).
- `groupLabel(groupBy, key)`: a day → `formatDate` of the UTC date, a model `null` → "No model
  answered", `chat` → "Chat", `triage` → "Triage", other → the key as text.
- `chartData(groups)`: `{ label: groupLabel, value: calls }[]`. Calls is the only charted measure;
  cost is never charted.

## State placement (principle I)

| State                       | Where                                            |
| --------------------------- | ------------------------------------------------ |
| Orders pages, order, usage  | TanStack Query (`adminKeys`)                     |
| Status filter, range, group | URL search params                                |
| Range draft and its errors  | `UsageRangeForm` local state                     |
| Announcements               | Hooks (`useStatusAnnouncements`, count messages) |
| Nothing                     | Zustand, browser storage                         |
