/** At or below this many units (and above 0) a product shows "Only N left". */
export const LOW_STOCK_THRESHOLD = 5;

/** What the shop says about a product's availability (specs/002-catalog/data-model.md). */
export type StockState =
  | { readonly kind: 'inStock' }
  | { readonly kind: 'low'; readonly count: number }
  | { readonly kind: 'soldOut' }
  | { readonly kind: 'unknown' }
  /** The product no longer exists or can no longer be ordered (the cart's view; never derived). */
  | { readonly kind: 'gone' };

/**
 * Derives the stock state from a snapshot quantity: a whole number above the threshold is in
 * stock, 1 to 5 is low, 0 is sold out, and anything else (negative, fractional, `NaN`) is unknown.
 * It never returns `gone`, which only the cart assigns.
 */
export function stockStateOf(availableQuantity: number): StockState {
  if (!Number.isInteger(availableQuantity) || availableQuantity < 0) return { kind: 'unknown' };
  if (availableQuantity === 0) return { kind: 'soldOut' };
  if (availableQuantity <= LOW_STOCK_THRESHOLD) return { kind: 'low', count: availableQuantity };
  return { kind: 'inStock' };
}

/** True when the product can be added to the cart: in stock or low. */
export function canAdd(state: StockState): boolean {
  return state.kind === 'inStock' || state.kind === 'low';
}
