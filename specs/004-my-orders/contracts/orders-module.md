# Contract: module surfaces (US-04)

What each layer exposes. Features import only `shared/*`; `orders` never imports `checkout`,
`cart` or `catalog` (lint-enforced).

## `shared/api/services/orders.ts` (extended)

```ts
export const ORDERS_PAGE_SIZE = 20;
export const PENDING_WATCH_LIMIT = 100;
export type OrderStatusFilter = 'PENDING' | 'CONFIRMED' | 'CANCELLED';
export type OrderSummary; export type OrdersPage; export type OrderDetail; export type OrderItem;
export function listMyOrders(args: { customerId: string; status?: OrderStatusFilter; offset: number; limit?: number }, options?: { signal?: AbortSignal }): Promise<OrdersPage>;
export function listPendingOrderIds(customerId: string, options?: { signal?: AbortSignal }): Promise<readonly { orderId: string; customerId: string; status: string }[]>;
export function getOrderDetail(orderId: string, options?: { signal?: AbortSignal }): Promise<OrderDetail | null>;
```

Existing exports (`placeOrder`, `getOrder`, `isMalformedOrderIdError`, `ORDERS_QUERY_ROOT`) are
unchanged.

## `shared/api/services/notifications.ts` (extended)

```ts
export type NotificationItem; export type NotificationsPage;
export function listNotifications(filters: NotificationFilters, options?: { signal?: AbortSignal }): Promise<NotificationsPage>;
```

## `shared/lib/orders.ts` (new, pure)

`shortOrderId`, `isPendingStatus`, `statusWord`, `itemCount`, `statusChangeMessage`,
`buildOrderTimeline(order, refundedAt): RailStep[]`, `deriveOrderNotices(items, scope)`,
`cancellationOutcome(order, explanation)`, `dedupeOrders(pages, customerId)`.
`usePlacedOrder` switches to `statusWord` from here (its local copy is removed).

## `shared/lib/usePendingPolling.ts` (new hook)

```ts
usePendingPolling<T>(args: { active: boolean; watch: T }): {
  refetchInterval: (query: Query) => number | false; // false when inactive or in error
  isPolling: boolean;
}
```

Restarts the schedule when `watch` changes or when the tab becomes visible/focused
(`focusManager`). Uses `pendingPollDelay`. Callers pass `refetchIntervalInBackground: false`.

## `shared/lib/time.ts` (extended)

`formatDate(iso)`, `formatDateTime(iso)`, `isToday(iso)`; invalid input → "—".

## `shared/ui` (new and changed)

`Tabs`, `UpdatingIndicator` (new); `OrderRail` (date when not today). See
[ui.md](ui.md#primitives).

## `features/orders` (filled)

```text
index.ts           → ordersKeys (no screens: keeps the shell's import light)
pages.ts           → OrdersPage, OrderDetailPage (lazy)
ordersKeys.ts
lib/applyOrderUpdate.ts          # patches list pages + detail cache
hooks/useOrdersTab.ts            # ?tab= ↔ filter
hooks/useOrdersList.ts           # infinite query, rows, load more, focus target
hooks/useOrdersLiveStatus.ts     # pending watch + changed-order reads
hooks/useOrder.ts                # detail query, scoping, not-found, polling
hooks/useOrderNotices.ts         # notifications read, re-checks, outcome
hooks/useProductNames.ts         # catalog names per item
hooks/useStatusAnnouncements.ts
hooks/useOrderAgain.ts
components/OrderRow.tsx, OrderList.tsx, OrdersEmpty.tsx, OrderItems.tsx,
           OrderOutcome.tsx, OrderAgain.tsx
OrdersPage.tsx, OrderDetailPage.tsx
```

## `features/checkout` (one change)

`OrderPlacedPage`: primary link "View order" → `/orders/{orderId}`; secondary "All orders" →
`/orders` (FR-011). `usePlacedOrder` moves to `usePendingPolling` (polish phase, behaviour and
tests unchanged).

## `app`

`routes.tsx`: `orders` → `features/orders/pages`.`OrdersPage`; new `orders/:orderId` →
`OrderDetailPage`. `StyleguidePage`: `Tabs`, `UpdatingIndicator`, `OrderRail` with dated steps.
