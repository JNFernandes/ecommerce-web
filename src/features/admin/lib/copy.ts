/**
 * Every user-facing string of the admin area, verbatim from specs/007-admin-area contracts/ui.md,
 * research R7 and R9 and data-model.md. No status number, error code or service text is ever
 * shown: failures map to these words.
 */

// Frame
export const ADMIN_NAV_LABEL = 'Admin';
export const NAV_OVERVIEW = 'Overview';
export const NAV_ORDERS = 'Orders';
export const NAV_AI_USAGE = 'AI usage';
export const NO_ACCESS_TITLE = 'You do not have access';
/** Page name of the no-access state in the document title ("No access | Parcel"). */
export const NO_ACCESS_PAGE = 'No access';
export const NO_ACCESS_DESCRIPTION =
  'This page is for administrators. If you think you should have access, ask an administrator.';

// Failures (research R7)
export const FAILURE_TITLE = "We couldn't load this page";
export const FAILURE_UNAVAILABLE = 'The admin data is unavailable right now. Try again shortly.';
export const FAILURE_OFFLINE = "We couldn't reach the shop. Check your connection and try again.";
export const FAILURE_FAILED = 'Something went wrong loading this page. Try again.';
export const RANGE_REFUSED = "This date range can't be shown. Choose a range of 90 days or less.";
export const TRY_AGAIN = 'Try again';
export const REFERENCE_LABEL = 'Reference:';
export const COPY = 'Copy';

// Overview (`/admin`)
export const OVERVIEW_TITLE = 'Admin overview';
export const OVERVIEW_HEADING = 'Admin';
export const OVERVIEW_ORDERS_HEADING = 'Orders';
export const OVERVIEW_ASSISTANT_HEADING = 'Assistant';
export const OVERVIEW_GUARDRAILS_HEADING = 'Guardrails';
export const OTHER_STATUS = 'Other';
export const TODAY_UTC = 'today (UTC)';
export const VIEW_ALL_ORDERS = 'View all orders';
export const VIEW_AI_USAGE = 'View AI usage';
export const OVERVIEW_NO_ORDERS = 'No orders yet. Orders placed by customers will appear here.';

// All orders (`/admin/orders`)
export const ORDERS_TITLE = 'All orders';
export const ORDERS_HEADING = 'All orders';
export const ORDERS_INTRO = "Every customer's orders, newest first. This view is read-only.";
export const STATUS_FILTER_LABEL = 'Filter by status';
export const STATUS_FILTER_ALL = 'All';
export const ORDERS_TABLE_LABEL = 'All orders table';
export const ORDERS_TABLE_CAPTION = 'All orders';
export const COLUMN_STATUS = 'Status';
export const COLUMN_ORDER = 'Order';
export const COLUMN_CUSTOMER = 'Customer';
export const COLUMN_PLACED = 'Placed';
export const COLUMN_ITEMS = 'Items';
export const COLUMN_TOTAL = 'Total';
export const LOAD_MORE = 'Load more';
export const LOAD_MORE_FAILED = "We couldn't load more orders.";
export const LOADING_ORDERS = 'Loading orders';
export const NO_ORDERS = 'No orders yet.';
export const NO_ORDERS_DESCRIPTION = 'Orders placed by customers will appear here.';
export const SHOW_ALL_ORDERS = 'Show all orders';
export const NOT_AVAILABLE = 'not available';

// One order (`/admin/orders/:orderId`)
export const BREADCRUMB_LABEL = 'Breadcrumb';
export const BREADCRUMB_ADMIN = 'Admin';
export const BREADCRUMB_ALL_ORDERS = 'All orders';
export const ORDER_TIMELINE_LABEL = 'Order timeline';
export const SECTION_SUMMARY = 'Summary';
export const SECTION_TIMELINE = 'Timeline';
export const SECTION_ITEMS = 'Items';
export const LOADING_ORDER = 'Loading this order';
/** Page name of one order while it loads or fails ("Admin order | Parcel"). */
export const ORDER_PAGE = 'Admin order';
export const ORDER_NOT_FOUND = 'Order not found';
export const ORDER_NOT_FOUND_DESCRIPTION = 'There is no order with this reference.';
export const BACK_TO_ALL_ORDERS = 'Back to all orders';
export const SUMMARY_CONFIRMED = 'Confirmed';
export const SUMMARY_CANCELLED = 'Cancelled';
export const SUMMARY_REASON = 'Cancellation reason';
export const ITEMS_TABLE_LABEL = 'Order items table';
export const ITEMS_TABLE_CAPTION = 'Items';
export const COLUMN_PRODUCT = 'Product';
export const COLUMN_QUANTITY = 'Quantity';
export const COLUMN_UNIT_PRICE = 'Unit price';
export const COLUMN_SUBTOTAL = 'Subtotal';
export const ITEMS_NOT_AVAILABLE = 'Items are not available';

// AI usage (`/admin/ai-usage`)
export const USAGE_TITLE = 'AI usage';
export const USAGE_HEADING = 'AI usage';
export const USAGE_INTRO =
  'How much the assistant is used and what it costs. Costs are estimates in US dollars.';
export const RANGE_FORM_LABEL = 'Date range';
export const START_DATE = 'Start date';
export const END_DATE = 'End date';
export const APPLY = 'Apply';
export const RANGE_HINT = 'Dates are in UTC, both included, up to 90 days.';
export const RANGE_TOO_LONG = 'Choose a range of 90 days or less.';
export const RANGE_REVERSED = 'The start date must be on or before the end date.';
export const RANGE_INVALID = 'Enter a date as year, month and day.';
export const GROUP_BY_LABEL = 'Group by';
export const GROUPING_WORDS = { day: 'Day', model: 'Model', kind: 'Kind' } as const;
/** The first column and y axis of an unknown grouping. */
export const GROUP_FALLBACK = 'Group';
export const LOADING_USAGE = 'Loading usage';
export const USAGE_EMPTY_TITLE = 'No usage in this period';
export const UPDATING = 'Updating';
export const TILE_CALLS = 'Calls';
export const TILE_INPUT_TOKENS = 'Input tokens';
export const TILE_OUTPUT_TOKENS = 'Output tokens';
export const TILE_COST = 'Estimated cost';
export const TILE_P50 = 'Median latency (p50)';
export const TILE_P95 = '95th percentile latency (p95)';
export const TILE_ERROR_RATE = 'Error rate';
export const TILE_FALLBACK_RATE = 'Fallback rate';
export const TILE_GUARDRAIL_BLOCKS = 'Guardrail blocks';
export const COLUMN_P50 = 'p50';
export const COLUMN_P95 = 'p95';
export const CHART_DESCRIPTION =
  'Each bar is the number of assistant calls in that group. The same numbers are in the table below.';
export const CHART_X_LABEL = 'Calls';
export const NO_MODEL_ANSWERED = 'No model answered';
export const KIND_WORDS = { chat: 'Chat', triage: 'Triage' } as const;

/** "Showing 40 of 132 orders" (FR-013). */
export function showingCount(shown: number, total: number): string {
  return `Showing ${shown} of ${total} ${total === 1 ? 'order' : 'orders'}`;
}

/** The filtered empty state: "No cancelled orders." */
export function noFilteredOrders(status: 'PENDING' | 'CONFIRMED' | 'CANCELLED'): string {
  return `No ${status.toLowerCase()} orders.`;
}

/** "Order 2EF4C203" (the order page's heading and breadcrumb). */
export function orderTitle(shortId: string): string {
  return `Order ${shortId}`;
}

/** "Order 2EF4C203 · Admin" (the order page's document title). */
export function orderDocumentTitle(shortId: string): string {
  return `${ORDER_PAGE} ${shortId}`;
}

/** The usage empty state, with both dates already formatted for display. */
export function usageEmptyDescription(from: string, to: string): string {
  return `The assistant wasn't used between ${from} and ${to}.`;
}

/** "Usage for 7 days, grouped by day", announced once a new result has loaded. */
export function usageAnnouncement(days: number, grouping: 'day' | 'model' | 'kind'): string {
  return `Usage for ${days} ${days === 1 ? 'day' : 'days'}, grouped by ${grouping}`;
}

/** "On the newest 20 orders · 132 orders in total" (the Overview's orders card). */
export function newestSample(sampleSize: number, totalCount: number): string {
  const total = `${totalCount} ${totalCount === 1 ? 'order' : 'orders'} in total`;
  return `On the newest ${sampleSize} ${sampleSize === 1 ? 'order' : 'orders'} · ${total}`;
}

/** "Calls per day" (or model, or kind): the chart's title. */
export function chartTitle(grouping: string): string {
  return `Calls per ${grouping}`;
}

/** "Usage by day" (or model, or kind): the groups table's caption; its region adds "table". */
export function usageTableCaption(grouping: string): string {
  return `Usage by ${grouping}`;
}

/** The word for a grouping ("Day", "Model", "Kind"), or "Group" for one this app does not know. */
export function groupingWord(grouping: string): string {
  return Object.hasOwn(GROUPING_WORDS, grouping)
    ? GROUPING_WORDS[grouping as keyof typeof GROUPING_WORDS]
    : GROUP_FALLBACK;
}
