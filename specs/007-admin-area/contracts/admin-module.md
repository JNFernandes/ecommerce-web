# Contract: module surfaces (app / features/admin / shared)

The surfaces other layers rely on. Signatures are indicative; the tests pin the behaviour.

## shared/api

```ts
// services/orders.ts (added)
export const ADMIN_ORDERS_QUERY: string;               // 'query AdminOrders(...)', no customerId
export function listAllOrders(
  args: { readonly status?: OrderStatusFilter; readonly offset: number; readonly limit?: number },
  options?: { signal?: AbortSignal },
): Promise<OrdersPage>;

// services/aiUsage.ts (new)
export const aiUsagePaths: { summary: () => '/ai/usage/summary' };
export const AI_USAGE_QUERY_ROOT: readonly ['ai-usage'];
export const USAGE_GROUPINGS: readonly ['day', 'model', 'kind'];
export type UsageGrouping = (typeof USAGE_GROUPINGS)[number];
export const MAX_USAGE_RANGE_DAYS = 90;
export const usageMeasuresSchema, usageGroupSchema, usageSummarySchema;   // zod
export type UsageMeasures, UsageGroup, UsageSummary;
export function getUsageSummary(
  query: { readonly from: string; readonly to: string; readonly groupBy: UsageGrouping },
  options?: { signal?: AbortSignal },
): Promise<UsageSummary>;
```

## shared/lib

```ts
// orders.ts (changed)
export function uniqueOrders<T extends { orderId: string }>(pages: readonly { items: readonly T[] }[]): T[];
export function dedupeOrders(...);        // unchanged signature: uniqueOrders + customer filter

// useStatusAnnouncements.ts (moved from features/orders/hooks, unchanged behaviour)
export function useStatusAnnouncements(orders: readonly AnnouncedOrder[]): string;
```

The orders feature updates its import. Its tests move with the hook.

## shared/ui (new primitives: tests + `/styleguide` + `docs/design-system.md`)

```ts
export interface StatTileProps {
  readonly label: string;
  readonly value: string | null; // null → "—" + sr-only "not available"
  readonly hint?: string; // e.g. "today (UTC)"
  readonly href?: string; // makes the tile's "View details" link
  readonly linkLabel?: string;
}

export interface BarChartDatum {
  readonly label: string;
  readonly value: number;
}
export interface BarChartProps {
  readonly title: string;
  readonly description: string;
  readonly xLabel: string; // e.g. "Calls"
  readonly yLabel: string; // e.g. "Day"
  readonly data: readonly BarChartDatum[];
  readonly valueFormat?: (value: number) => string;
  readonly dataTableId?: string; // present → SVG aria-hidden, the description points to the table
}

export interface TableScrollProps {
  readonly label: string; // region name, e.g. "All orders table"
  readonly children: ReactNode; // one <table>
}
```

`StatusBadge` is unchanged. Its neutral fallback (bone, info icon, the word "Unknown") is what
the customer area already shows, and admin uses it as is (research R17).

## features/admin

```text
index.ts           export { AdminLayout }                     (used by app/AdminRoute)
pages.ts           export { AdminOverviewPage, AdminOrdersPage, AdminOrderPage, AdminUsagePage }
adminKeys.ts       the single key factory (research R14)
hooks/
  useAdminOrders(status)          → { state, rows, totalCount, hasNextPage, loadMore, isFetchingNextPage,
                                      nextPageError, retryNextPage, firstNewRowId, failure, retry,
                                      isPolling, announcement }
  useAdminOrdersFilter()          → { status, selectStatus }          (URL ?status=)
  useAdminOrder(orderId)          → { state, order, timeline, failure, retry, isPolling, announcement }
  useUsageQuery()                 → { query: {from,to,groupBy}, apply(range), selectGrouping(g) }  (URL)
  useUsageSummary(query)          → { state, summary, failure, retry, isUpdating, announcement }
  useAdminOverview()              → { orders: {state, counts, failure, retry},
                                      usage:  {state, totals, today, failure, retry} }
components/
  AdminNav, AdminOrdersTable, AdminOrderSummary, AdminOrderItemsTable, AdminFailureState,
  UsageRangeForm, UsageTiles, UsageGroupsTable, UsageChart, OverviewOrdersCard,
  OverviewAssistantCard, OverviewGuardrailsCard
lib/
  failure.ts       adminFailure(error) → AdminFailure        (R7)
  usageRange.ts    utcToday, defaultRange, daysInclusive, validateRange, readUsageParams  (R9)
  usageFormat.ts   formatCount, formatLatency, formatRate, formatCost, groupLabel          (R10, R11)
  statusCounts.ts  countByStatus(rows)                       (R13)
  statusFilter.ts  statusFilterOf(param)                     (unknown → All)
  copy.ts          every user-visible string of the feature
```

Rules: components render only. Hooks own queries, URL updates and derived state. The admin feature
imports nothing from another feature (lint-enforced).

## app

```ts
// AdminRoute.tsx (changed): React.lazy → AdminLayout (sub-nav + Outlet), PageSkeleton fallback
// AdminPageRoute.tsx (new): React.lazy per page from '@/features/admin/pages'
// routes.tsx (changed): admin children index / orders / orders/:orderId / ai-usage
// styleguide/StyleguidePage.tsx (changed): StatTile, BarChart, TableScroll in every state
```

`AppLayout` already shows "Admin" in the main nav for administrators only (FR-002), so it is
unchanged. Its test gains an assertion for a customer. `sessionWiring` is unchanged: the cache clear
covers admin keys (a test proves it).
