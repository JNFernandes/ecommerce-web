# Data Model: US-04 My Orders with Live Status

Types the plan introduces, where they live and how they are derived. Server data lives only in
TanStack Query (constitution I); nothing here is copied into a store. API field names are exactly
the documented ones ([contracts/orders-read-api.md](contracts/orders-read-api.md),
[contracts/notifications-api.md](contracts/notifications-api.md)).

## OrderStatus (`shared/api/services/orders.ts`)

`'PENDING' | 'CONFIRMED' | 'CANCELLED'` (`ORDER_STATUSES`, existing). Parsed as **free text**
(`z.string().min(1)`) so an unknown future value reaches the neutral "Unknown" badge (FR-026).

| Helper (`shared/lib/orders.ts`) | Rule                                                                       |
| ------------------------------- | -------------------------------------------------------------------------- |
| `isPendingStatus(s)`            | `s === 'PENDING'`; an unknown status is **not** pending (no polling)       |
| `statusWord(s)`                 | Pending / Confirmed / Cancelled / Unknown                                  |
| `shortOrderId(id)`              | first 8 characters, upper case (`2ef4c203-…` → `2EF4C203`)                 |
| `itemCount(items)`              | sum of `quantity`; `null` when `items` is `null`                           |
| `statusChangeMessage(id, s)`    | "Order {SHORT} is now confirmed / cancelled", otherwise "… status changed" |

## OrderSummary (list row, `orders` query)

| Field         | Type                     | Notes                                                               |
| ------------- | ------------------------ | ------------------------------------------------------------------- |
| `orderId`     | string (UUID)            | key; links to `/orders/{orderId}`                                   |
| `customerId`  | string                   | must equal the session's `customerId`, otherwise the row is dropped |
| `status`      | string                   | see OrderStatus                                                     |
| `placedAt`    | string \| null           | ISO 8601; `null` → "Not available yet"                              |
| `totalAmount` | number \| null           | shown with `formatAmount`; `null` → "Not available yet"             |
| `items`       | `{ quantity }[]` \| null | only `quantity` is requested, for the item count                    |

`placedAt`, `totalAmount` and `items` are all null or all set (read-model rule).

## OrdersPage (one `orders` answer)

`{ items: OrderSummary[], totalCount: number, hasNextPage: boolean }`. Pages accumulate in the
infinite query; `nextOffset = sum of items.length of all pages received` (before the customer
filter). Rows = flatten → de-duplicate by `orderId` (first wins) → keep own `customerId`.

## OrderDetail (`order(orderId)`)

OrderSummary fields plus:

| Field                | Type                  | Notes                                       |
| -------------------- | --------------------- | ------------------------------------------- |
| `confirmedAt`        | string \| null        | only when CONFIRMED                         |
| `cancelledAt`        | string \| null        | only when CANCELLED                         |
| `cancellationReason` | string \| null        | `""` is treated as `null`; rendered as text |
| `items`              | `OrderItem[]` \| null | full items                                  |

**OrderItem**: `productId: string`, `quantity: number` (int ≥ 1), `unitPrice: number`,
`subtotal: number`. Shown as returned; the page never recomputes `subtotal` or `totalAmount`.

## OrderNotice (from `GET /notifications`, parsed then reduced)

Parsed item: `id`, `customerId`, `orderId` (nullable), `type` (free text), `message`, `createdAt`.
Other documented fields are accepted and **discarded** by the schema (FR-017).

Derived per order (`deriveOrderNotices(items, { customerId, orderId })`):

| Output        | Rule                                                                                  |
| ------------- | ------------------------------------------------------------------------------------- |
| `explanation` | `{ message, createdAt }` of the first matching `ORDER_FAILURE_EXPLANATION`, or `null` |
| `refundedAt`  | `createdAt` of the first matching `PAYMENT_REFUNDED`, or `null`                       |

"Matching" means `customerId` and `orderId` equal to the session's and the order's.

## CancellationOutcome (derived for a CANCELLED order)

```text
explanation found         → { kind: 'explained', text, label: 'Written by the assistant from the order events' }
no explanation, reason≠"" → { kind: 'reason', text: cancellationReason }
otherwise                 → { kind: 'plain' }       // "This order was cancelled"
notifications failed      → same as "no explanation" (FR-015)
```

## TimelineStep → `RailStep` (`buildOrderTimeline(order, refundedAt)`)

| Order state    | Steps (in order)                                                                                              |
| -------------- | ------------------------------------------------------------------------------------------------------------- |
| PENDING        | Order placed (`placedAt`, done, "Orders") · Waiting — "Confirming payment and stock" (`null`, pending)        |
| CONFIRMED      | Order placed (done) · Confirmed (`confirmedAt`, done)                                                         |
| CANCELLED      | Order placed (done) · Cancelled (`cancelledAt`, failed) · [Payment refunded (`refundedAt`, done, "Payments")] |
| unknown status | Order placed (done) · "Status: Unknown" (`null`, terminal)                                                    |

`placedAt = null` keeps the "Order placed" step with time "—". No other step is ever produced
(FR-009, A-17).

## Live status (`usePendingPolling`, in the hook; never stored)

| Value       | Meaning                                                                     |
| ----------- | --------------------------------------------------------------------------- |
| `active`    | some visible order is PENDING and the query is not in error                 |
| `attempt`   | checks since the last status change or the last time the tab became visible |
| `delay`     | `pendingPollDelay(attempt)`: 3 s ×10, 6 s, 12 s, then 15 s                  |
| `isPolling` | `active` and the tab visible → shows "Updating"                             |

State transitions of a visible order: `PENDING → CONFIRMED | CANCELLED` (announced once); any
change → `attempt = 0`; no visible PENDING → polling stops; error → polling stops until Retry.

## Status announcement (`useStatusAnnouncements`, in the hook)

`lastSeen: Map<orderId, status>` (ref). On each render with orders: for each order whose status
differs from `lastSeen` (and was seen before) → message; update `lastSeen`. Several changes in
one render are joined. The message goes to the page's polite live region.

## Order again (`useOrderAgain`, in the hook)

`phase: 'idle' | 'running' | 'done'`, `result: { added: ItemRef[], skipped: ItemRef[] } | null`
where `ItemRef = { productId, label }`. A skipped item is a product that is gone (`404`), has no
usable price (`priceOf` → `null`), has no stock (`availableQuantity` not a whole number ≥ 1), or
whose read failed.

## Query keys (`features/orders/ordersKeys.ts`, built on `ORDERS_QUERY_ROOT`)

```ts
ordersKeys = {
  all: ['orders'],
  lists: (customerId) => ['orders', 'list', customerId],
  list: (customerId, tab) => ['orders', 'list', customerId, tab],
  pendingWatch: (customerId) => ['orders', 'pending-watch', customerId],
  detail: (orderId) => ['orders', 'detail', orderId],
  orderNotifications: (orderId) => ['orders', 'notifications', orderId],
  product: (productId) => ['orders', 'product', productId],
};
```

`applyOrderUpdate(client, order)` patches `lists(customerId)` (every tab, every page, in place)
and sets `detail(orderId)`. A successful placement already invalidates `ORDERS_QUERY_ROOT`.

## URL state

| Route              | State                                                                                          |
| ------------------ | ---------------------------------------------------------------------------------------------- |
| `/orders`          | `?tab=active                                                                                   | confirmed | cancelled`; absent or unknown → All |
| `/orders/:orderId` | `orderId` (UUID check before any request); navigation state `{ fromTab }` for "Back to orders" |
