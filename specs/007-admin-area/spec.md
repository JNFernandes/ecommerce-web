# Feature Specification: Admin area (read-only)

**Feature Branch**: `feature/US-07-admin-area`

**Created**: 2026-12-04

**Status**: Draft

**Input**: User description: "US-07 Admin area (read-only). An ADMIN can see what is happening
across the platform: all orders with their status, and how much the AI assistant is being used and
what it costs. Nothing in this area changes data." (full description in the `/speckit-specify`
request of 2026-12-04)

**Source of truth**: `ecommerce-orders/README.md` (GraphQL read path, "Who sees what"),
`ecommerce-identity/README.md` (admin endpoints), `ecommerce-ai/docs/observability.md` ("Usage
summary"), `ecommerce-ai/docs/reference.md`, the ecommerce-ai OpenAPI description of
`GET /usage/summary` (field descriptions), `ecommerce-ai/docs/known-limitations.md`, and the
ecommerce-infra `gateway/dynamic/routes.yml`. Anything this spec relies on that those documents do
not state is listed in Assumptions and recorded in `docs/api-assumptions.md`; anything they do not
document is not built.

## Contract findings that shape this feature

Checked against the documents above on 2026-12-04:

- **All orders**: there is **no separate admin order list**. The same read query customers use
  (`orders`) returns **every** order when the caller is an `ADMIN`, newest first, with optional
  filters `status` and `customerId` (combined with AND), page size 1–100 (default 20) by offset,
  plus `totalCount` and `hasNextPage`. The single-order query (`order`) returns **any** order for
  an `ADMIN` and "nothing" (not an error) for an unknown id. A caller with neither role gets
  `FORBIDDEN`. Both are eventually consistent (a just-placed order may take a moment to appear).
- **Order fields**: `orderId`, `customerId`, `status` (`PENDING`, `CONFIRMED`, `CANCELLED`),
  `totalAmount` (no currency, A-06/A-16), `placedAt`, `confirmedAt`, `cancelledAt`,
  `cancellationReason`, and `items` (`productId`, `quantity`, `unitPrice`, `subtotal`). There is
  **no customer email or name** on an order, and Identity's user list cannot be filtered by
  `customerId`, so the customer is shown **by its id only**.
- **Usage summary**: `GET /api/ai/usage/summary`, `ADMIN` only. Query `from` and `to` are ISO
  dates in **UTC**, both included, `from ≤ to`, at most **90 days** (inclusive count); default the
  last 7 UTC days ending today. `groupBy` is `day` (default), `model` or `kind`. The response has
  `from`, `to`, `groupBy`, `groups` (in key order) and `totals`. Each group and the totals carry
  `calls`, `inputTokens`, `outputTokens`, `estimatedCostUsd` (a **decimal string**; unpriced calls
  count as zero), `latencyP50Ms` and `latencyP95Ms` (null when no call reached the model),
  `errorRate` and `fallbackRate` (shares, null without calls) and `guardrailBlocks` (null when
  grouped by `model` or `kind`). Each group also has `key`: the ISO day, the model id (null means
  "no model answered") or the kind (`chat`, `triage`). Answers: `401` without a valid token, `403`
  without `ADMIN`, `422` for an invalid or too-wide range, `503` when storage is unavailable.
- **Gateway**: the gateway does **not** route `/api/ai/usage/summary` yet. The ecommerce-ai README
  says the demo calls the service directly, and its known-limitations list this route as an
  ecommerce-infra follow-up. See FR-050.
- **Other admin endpoints (documented)**: Identity offers `GET /users`, `GET /users/{id}` and
  `GET /audit` (read-only, `ADMIN`), and `POST /users`, `PATCH /users/{id}/status` and
  `PUT /users/{id}/roles` (mutating). Orders offers `POST /orders/:orderId/confirm` (`ADMIN`) and
  `POST /orders/:orderId/cancel` (`ADMIN` for any order). Mutating endpoints are out of scope. The
  read-only user list and audit trail are documented but not requested here; they are recorded as
  follow-ups, not built.

## Clarifications

### Decided from precedent (2026-12-04)

- The missing gateway route for the usage summary is handled as in US-06 (the approval decision
  route, A-01): a separate ecommerce-infra chore PR adds a gateway router for
  `GET /api/ai/usage/summary` with the normal (buffered) chain. US-07 calls it through the gateway
  like every other call; mocked tests do not depend on it, and the real-stack acceptance runs once
  that PR is merged.

## User Scenarios & Testing _(mandatory)_

### User Story 1 - See every order on the platform (Priority: P1)

An administrator opens the admin area, goes to Orders and sees every customer's orders, newest
first, each with its status, short order id, customer id, date, number of items and total. They
can narrow the list to one status, load more, and open one order to see its details and timeline,
without any way to change it.

**Why this priority**: Knowing what is happening with orders is the core operational need, and
it is the most direct way to spot stuck or cancelled orders.

**Independent Test**: Sign in as an administrator, open Admin → Orders, check that orders from
several customers appear newest first, filter by Cancelled, load more, and open one order.

**Acceptance Scenarios**:

1. **Given** an administrator and orders from several customers, **When** they open Admin →
   Orders, **Then** they see orders from all customers, newest first, each showing status (colour,
   icon and word), short order id, customer id, placed date, item count and total.
2. **Given** the Orders list, **When** the administrator chooses the status "Cancelled", **Then**
   only cancelled orders are listed and the choice is part of the page address, so reloading or
   sharing the address shows the same filter.
3. **Given** more orders than one page, **When** the administrator presses "Load more", **Then**
   the next page is appended below without losing the current position, and the button disappears
   when there are no more orders.
4. **Given** the Orders list, **When** the administrator opens an order, **Then** an admin order
   page shows its items, total, customer id, status and the same order timeline customers see,
   built only from documented data, and offers no confirm, cancel or other action.
5. **Given** an order id that does not exist, **When** the admin order page is opened, **Then** it
   says the order was not found and links back to the admin Orders list.
6. **Given** any admin order screen, **When** it is shown, **Then** it is clearly labelled as the
   admin view of all customers' orders, lives under the admin area's address, and is visually and
   navigationally separate from the customer's own "Orders" area.

---

### User Story 2 - See how much the assistant is used and what it costs (Priority: P1)

An administrator opens Admin → AI usage and sees, for the last 7 days by default, total calls,
tokens in and out, estimated cost, median and 95th percentile latency, error and fallback rates
and guardrail blocks, followed by a breakdown per day, per model or per kind, as a table and as a
simple bar chart.

**Why this priority**: The assistant calls a paid model; cost and reliability have to be visible
to the people who run the platform.

**Independent Test**: Sign in as an administrator, open Admin → AI usage, check the totals for the
default range, switch the grouping to "Model" and back, and pick a different range.

**Acceptance Scenarios**:

1. **Given** an administrator, **When** they open AI usage, **Then** the range defaults to the
   last 7 days (UTC) ending today, grouped by day, and summary tiles show calls, input tokens,
   output tokens, estimated cost, p50 latency, p95 latency, error rate, fallback rate and
   guardrail blocks for the whole range.
2. **Given** the summary, **When** it is shown, **Then** the estimated cost appears exactly as the
   service returned it (the same digits, prefixed "US$"), never rounded or added up by the page,
   and the totals are the service's totals, never sums computed by the page.
3. **Given** the summary, **When** it is shown, **Then** error rate and fallback rate appear as
   percentages, latencies in milliseconds, and any value the service reports as not available
   shows "—" with an accessible "not available" label.
4. **Given** the grouping control, **When** the administrator chooses Day, Model or Kind,
   **Then** the groups table and the chart show one row/bar per group, the choice is part of the
   page address, and the guardrail blocks column is omitted for Model and Kind (the service does
   not provide it there).
5. **Given** the groups, **When** the chart is shown, **Then** it is a horizontal bar chart of
   calls per group with labelled axes, the value written next to each bar, a text title and
   description, and the groups table serves as its data table equivalent.
6. **Given** a range with no usage, **When** the summary loads, **Then** the page says "No usage
   in this period" instead of an empty table or chart.
7. **Given** a model group whose key is empty, **When** it is shown, **Then** it is labelled
   "No model answered".

---

### User Story 3 - Admin-only access, enforced by the services (Priority: P1)

A non-administrator who reaches any admin address sees "You do not have access" and no data. Even
if the page itself let them through, a refusal from a service is shown the same way, so the
interface is never the only guard.

**Why this priority**: The admin area shows other customers' orders and platform cost; leaking it
is a privacy and security failure.

**Independent Test**: Sign in as a customer and open `/admin`, `/admin/orders` and
`/admin/ai-usage` directly; then, in tests, make the services answer "forbidden" to an
administrator session.

**Acceptance Scenarios**:

1. **Given** a signed-in customer, **When** they look at the header, **Then** there is no Admin
   link.
2. **Given** a signed-in customer, **When** they open any admin address directly, **Then** they see
   "You do not have access", no admin data is requested and the admin code is not loaded.
3. **Given** an administrator session whose service calls are refused as forbidden, **When** any
   admin page loads, **Then** that page shows "You do not have access" in place of its content and
   shows no data from earlier responses.
4. **Given** a signed-out visitor, **When** they open an admin address, **Then** they are asked to
   sign in and returned to that address afterwards.
5. **Given** an administrator whose session expires while on an admin page, **When** the next call
   is rejected as unauthenticated, **Then** the usual session-expired handling applies.

---

### User Story 4 - Friendly date range validation (Priority: P2)

The administrator picks a start and end date. A start after the end, or a range longer than the
documented maximum of 90 days, is caught on the page with a plain message, and if the service
still refuses the range the same kind of message is shown instead of the raw error.

**Why this priority**: Range mistakes are common; a raw "422" would be confusing.

**Independent Test**: Choose a 120-day range, then a start after the end, then (in tests) let the
service refuse a range the page accepted.

**Acceptance Scenarios**:

1. **Given** the range picker, **When** the administrator picks a range longer than 90 days,
   **Then** the page says "Choose a range of 90 days or less." next to the dates, does not request
   the summary, and keeps showing the last valid result.
2. **Given** the range picker, **When** the start is after the end, **Then** the page says "The
   start date must be on or before the end date." and does not request the summary.
3. **Given** a range the page accepted, **When** the service refuses it as invalid, **Then** the
   page shows "This date range can't be shown. Choose a range of 90 days or less." with no error
   code, status number or service text.
4. **Given** a valid range, **When** it is applied, **Then** the range is part of the page address
   and reloading shows the same range.

---

### User Story 5 - Overview at a glance (Priority: P2)

The admin area opens on an Overview with three compact summaries, each linking to its detail
page: orders by status on the newest page of orders, today's assistant calls and cost, and today's
guardrail blocks.

**Why this priority**: Useful as a landing page, but everything it shows is available on the
detail pages.

**Independent Test**: Open Admin, check the three summaries and follow each link.

**Acceptance Scenarios**:

1. **Given** an administrator, **When** they open `/admin`, **Then** they land on Overview with
   the sub-navigation Overview, Orders and AI usage, Overview marked as current.
2. **Given** the Overview, **When** it loads, **Then** the orders summary shows how many of the
   newest orders (the first page, its size stated) are Pending, Confirmed, Cancelled or another
   status, plus the total number of orders, and links to Admin → Orders.
3. **Given** the Overview, **When** it loads, **Then** the assistant summary shows today's calls
   and estimated cost (today = the current UTC day, stated as such), exactly as returned, and
   links to Admin → AI usage.
4. **Given** the Overview, **When** it loads, **Then** the guardrail summary shows today's
   guardrail blocks and links to Admin → AI usage.
5. **Given** one summary fails or is forbidden, **When** the Overview is shown, **Then** that
   summary shows its own error or no-access state while the others still show their data.

---

### Edge Cases

- **Unknown order status** (not Pending, Confirmed or Cancelled): shown with the shared neutral
  badge and the word "Unknown", always under or beside a "Status" label so it reads "Status:
  Unknown" (research R17); counted as "Other" on the Overview; the order still opens.
- **Unknown grouping or kind value** returned by the service: the group key is shown as plain
  text; the page never fails because of an unexpected key.
- **Invalid response** (missing or malformed fields): the page shows its error state, not partial
  or made-up numbers.
- **Timeout or network failure**: error state with Retry; reads may be retried automatically a
  bounded number of times before the error state is shown.
- **Server error**: error state with Retry and, when the response carries one, a request id the
  administrator can quote.
- **Service unavailable** (`503`): the same error state, with a "try again shortly" message.
- **Fast responses**: the loading skeleton only appears when loading takes longer than 300 ms.
- **Filter changed while a page is loading**: the outdated request is abandoned and only the new
  result is shown.
- **Order not yet visible** (eventual consistency): an order just placed may be missing from the
  list for a moment; Retry or reload shows it. No special handling.
- **Status filter in the address is not a known status**: it is ignored and the unfiltered list is
  shown, with the filter control reset to "All".
- **Range or grouping in the address is invalid**: replaced by the defaults (last 7 days, by day)
  with no request for the invalid values.
- **Usage "today" across midnight UTC**: the Overview uses the UTC day at the moment it loads and
  says "today (UTC)".
- **Very long model ids or customer ids**: wrap or truncate with the full value available to
  assistive technology; tables scroll inside their own container on narrow screens.
- **Signed out mid-session**: an unauthenticated answer triggers the usual session handling, not
  the no-access state.

## Requirements _(mandatory)_

### Functional Requirements

**Access and navigation**

- **FR-001**: The admin area MUST live under `/admin`, MUST require a signed-in session and MUST be
  loaded as its own on-demand bundle, which is never loaded for a non-administrator.
- **FR-002**: The header MUST show the Admin link only to administrators.
- **FR-003**: Every admin page MUST show "You do not have access" (no data, no partial content)
  when a service refuses its request as forbidden, independently of the page-level role check.
- **FR-004**: A non-administrator opening any admin address directly MUST see "You do not have
  access" and MUST NOT trigger any admin request.
- **FR-005**: The admin area MUST use the same header and page shell as the rest of the app and
  MUST add a sub-navigation with Overview (`/admin`), Orders (`/admin/orders`) and AI usage
  (`/admin/ai-usage`), marking the current one for sighted and assistive-technology users.
- **FR-006**: The admin area MUST NOT offer any action that changes data (no confirm, cancel,
  role, status, create or export control).

**Admin orders**

- **FR-010**: Admin → Orders MUST list every order on the platform, newest first, using the
  documented order read for administrators, 20 per page.
- **FR-011**: Each row MUST show: status (colour, icon and word), short order id (first 8
  characters, full id available to assistive technology), customer id (shortened the same way),
  placed date, item count (sum of item quantities) and total amount (without a currency, as in the
  customer area, A-16).
- **FR-012**: The status filter (All, Pending, Confirmed, Cancelled) MUST be applied by the
  service and MUST be stored in the page address.
- **FR-013**: "Load more" MUST append the next page and MUST disappear when the service reports no
  next page; the number shown and the total ("Showing 40 of 132 orders") MUST be stated.
- **FR-014**: Opening an order MUST show an admin order page at `/admin/orders/{orderId}` with
  status, customer id, placed/confirmed/cancelled times, cancellation reason when present, items
  (product reference, quantity, unit price, subtotal) and total, plus the same order timeline the
  customer sees, built only from documented order data (A-17).
- **FR-015**: The admin order pages MUST be titled and labelled as the admin view of all orders
  ("All orders", "Admin" in the page title and breadcrumb) and MUST NOT reuse the customer's
  "Orders" address or navigation entry.
- **FR-016**: The admin order page MUST NOT read customer-scoped data such as the customer's
  notifications or failure explanations.

**AI usage**

- **FR-020**: Admin → AI usage MUST offer a start date and end date (UTC days, both included),
  defaulting to the last 7 days ending today (UTC), and a grouping control with exactly the
  documented values Day, Model and Kind (default Day). Range and grouping MUST be stored in the
  page address.
- **FR-021**: The page MUST reject, before any request, a start after the end ("The start date
  must be on or before the end date.") and a range longer than 90 days counted inclusively
  ("Choose a range of 90 days or less."), and MUST keep showing the last valid result meanwhile.
- **FR-022**: A range refusal from the service MUST be shown as "This date range can't be shown.
  Choose a range of 90 days or less.", never as the raw error.
- **FR-023**: Summary tiles MUST show the service's totals: calls, input tokens, output tokens,
  estimated cost, p50 latency, p95 latency, error rate, fallback rate and guardrail blocks. Counts
  MUST use thousands separators; latencies MUST show "ms"; rates MUST be shown as percentages with
  one decimal place; unavailable values MUST show "—" labelled "not available".
- **FR-024**: Estimated cost MUST be shown exactly as the service returned it (same digits),
  prefixed "US$". The page MUST NOT round, re-sum or recompute any total the service returns.
- **FR-025**: A groups table MUST list each group with its key and the same measures as the
  tiles, omitting guardrail blocks when grouped by Model or Kind. Day keys MUST be shown as dates,
  a null model key as "No model answered", and any other key as plain text.
- **FR-026**: One horizontal bar chart MUST show calls per group: drawn without a charting
  library, with a title, a text description, labelled axes, the value written beside each bar,
  colours from the design tokens only, and no meaning conveyed by colour alone. The groups table
  MUST be its data table equivalent, and the chart MUST be hidden from assistive technology only if
  that table is present.
- **FR-027**: When the range has no calls, the page MUST show the empty state "No usage in this
  period" in place of tiles, table and chart.

**Overview**

- **FR-030**: The Overview MUST show three compact summaries, each linking to its detail page:
  orders by status on the newest page (page size stated, plus the overall total), today's
  assistant calls and estimated cost, and today's guardrail blocks, "today" being the current UTC
  day and labelled so.
- **FR-031**: A summary that cannot be derived from documented data MUST be omitted rather than
  estimated. Each summary MUST have its own loading, error and no-access state.

**Data and states**

- **FR-040**: Every admin page MUST have four states: loading (skeleton shown only after 300 ms),
  empty, error (plain message, Retry, and the request id when the response carries one), and
  success.
- **FR-041**: Every response MUST be validated against the documented shape; a response that does
  not match MUST lead to the error state. Unknown status values MUST render neutral.
- **FR-042**: Every request MUST have a timeout and MUST be abandoned when the page or its inputs
  change. Only reads are made; they may retry a bounded number of times, but never after a
  forbidden or unauthenticated answer.
- **FR-043**: Admin data MUST be cached per query (filter, page, range, grouping) and MUST be
  cleared when the session ends, so that a different user signing in on the same tab never sees
  it.
- **FR-044**: Nothing in the admin area MAY log or report tokens, customer ids, order contents or
  any other personal data.

**Gateway and documentation**

- **FR-050**: The usage summary MUST be reached through the gateway at
  `/api/ai/usage/summary` like every other call. The missing gateway route is added by a separate
  ecommerce-infra chore PR (Clarifications); this feature does not add a direct or dev-only route
  to the AI service.
- **FR-051**: `docs/api-assumptions.md` MUST record the verified admin order and usage summary
  facts (fields, pagination, groups and totals, groupBy values, maximum range, UTC days, decimal
  string cost, nullable values) and the documented admin endpoints that are not built (user list,
  user detail, audit trail as read-only follow-ups; confirm, cancel, user creation, status and
  role changes as out of scope), plus a new open entry for the gateway route.
- **FR-052**: The README feature list MUST include the admin area. Any new shared primitive (for
  example a stat tile or a bar chart) MUST be documented in the design-system document, shown on
  the styleguide page and tested, in the same change.

**Responsiveness and accessibility**

- **FR-060**: Every admin page MUST work from 360 px wide; tables MUST scroll inside their own
  labelled, keyboard-focusable container rather than the page.
- **FR-061**: Every control MUST be reachable and operable by keyboard in a logical order, with a
  visible focus indicator and targets of at least 44 × 44 px; every page MUST pass automated
  accessibility checks at WCAG 2.2 AA.
- **FR-062**: Each page MUST have a unique document title and one main heading that receives focus
  on navigation; filter and range changes MUST announce the new result count politely.

### Key Entities

- **Admin order row**: an order as seen by an administrator: order id, customer id, status, placed
  time, item count, total amount.
- **Admin order detail**: the same order with its items, confirmed/cancelled times and
  cancellation reason, from which the timeline is derived.
- **Orders page**: a page of admin order rows, the total number of matching orders and whether
  there is a next page.
- **Usage range**: a start and end UTC day (both included, at most 90 days) and a grouping (day,
  model or kind).
- **Usage measures**: calls, input tokens, output tokens, estimated cost (decimal text), p50 and
  p95 latency, error rate, fallback rate, guardrail blocks; some may be not available.
- **Usage summary**: the applied range and grouping, the groups (each with a key and measures) and
  the totals (measures).

## Success Criteria _(mandatory)_

### Measurable Outcomes

- **SC-001**: An administrator can find all cancelled orders on the platform from the home page in
  3 interactions or fewer (Admin, Orders, status filter).
- **SC-002**: An administrator can read the assistant's total estimated cost for the last 7 days
  within 10 seconds of opening the admin area, and the figure matches the service's answer digit
  for digit.
- **SC-003**: 100% of admin addresses opened by a customer show "You do not have access" and
  produce zero admin data requests; 100% of admin pages show the same state when a service answers
  forbidden.
- **SC-004**: 100% of out-of-range or reversed date ranges produce a plain-language message; no
  raw status code, error code or service text ever appears on an admin page.
- **SC-005**: Every admin page passes automated accessibility checks with zero violations and is
  fully usable by keyboard and at 360 px width with no page-level horizontal scrolling.
- **SC-006**: Every number in the chart is also available as text in the groups table.
- **SC-007**: On the real stack, signed in as admin@example.com, the AI usage page shows the calls
  and cost recorded by the earlier assistant tests, and the Orders page shows orders from more
  than one customer; signed in as ana@example.com, `/admin` shows "You do not have access".
- **SC-008**: The full quality gate passes and the admin area stays within the bundle budget for an
  on-demand chunk.

## Assumptions

- **Gateway route (open)**: `GET /api/ai/usage/summary` is not routed today; an ecommerce-infra
  chore PR adds it (FR-050). Until then the real-stack acceptance for AI usage cannot run through
  the dev proxy; mocked tests are unaffected.
- **UTC days**: the service counts days in UTC. The default range, "today" and the 90-day check use
  the UTC date, and the page says so next to the dates.
- **Rates are fractions**: `errorRate` and `fallbackRate` are documented as "shares"; the page
  takes them to be 0–1 fractions and shows them × 100 as percentages (recorded in
  `docs/api-assumptions.md`).
- **Cost precision**: the cost is documented as a decimal string without a fixed number of
  decimals. The page shows it unchanged; it does not pad or cut it to 6 decimals. Only the bar
  length (if cost were charted) would use a numeric reading; this feature charts calls, so cost is
  never parsed.
- **Guardrail blocks in totals**: documented as null for Model and Kind groupings; the page shows
  "—" when the totals carry null and the Overview asks for the day grouping, where it is provided.
- **Customer reference**: orders carry only `customerId`; no email or name is shown, and Identity
  is not queried to look one up (its user list has no `customerId` filter).
- **Item count**: the sum of item quantities, as in the customer area (US-04).
- **Amounts**: order totals have no documented currency and are shown without one (A-06, A-16);
  usage cost is in USD as documented.
- **Order timeline**: built from `placedAt`, `confirmedAt`, `cancelledAt` and `status` only
  (A-17). The customer-only "Payment refunded" step (from the customer's notifications) is not
  shown in the admin view, because notifications are scoped to the signed-in customer.
- **Overview orders summary**: counts are for the newest page of orders and are labelled as such;
  the overall total comes from the service's `totalCount`.
- **Read-only follow-ups**: Identity's user list and audit trail are documented read-only admin
  endpoints; they are recorded as follow-up stories, not built here.
- **Seed data**: the admin account (admin@example.com) comes from Identity's startup seed and the
  customer (ana@example.com) from the earlier stories; the real-stack acceptance uses them.
