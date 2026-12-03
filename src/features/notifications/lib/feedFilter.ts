/** The feed's filter (FR-007): every notification, or only order status changes. */
export type FeedFilter = 'all' | 'orders';

/** The search parameter that keeps the filter in the URL. */
export const FILTER_PARAM = 'filter';

/**
 * The filter in `params`: `orders` only for exactly one `filter=orders`; absent, any other value
 * and repeated parameters mean All.
 */
export function parseFilter(params: URLSearchParams): FeedFilter {
  const values = params.getAll(FILTER_PARAM);
  return values.length === 1 && values[0] === 'orders' ? 'orders' : 'all';
}

/** Whether the URL's filter is absent or valid; anything else is replaced with All. */
export function isValidFilterParam(params: URLSearchParams): boolean {
  return !params.has(FILTER_PARAM) || parseFilter(params) === 'orders';
}
