import { fromMinorUnits, minorUnits, sameMoney, type Money } from './money';
import { stockStateOf } from './stock';

/** One product in the cart (specs/002-catalog/data-model.md). */
export interface CartLine {
  readonly productId: string;
  /** For labels; refreshed on each add. */
  readonly name: string;
  /** Whole number, `1..available`. */
  readonly quantity: number;
  /** The last known `availableQuantity`: a whole number ≥ 1 when added. */
  readonly available: number;
  /**
   * The catalog price at the last add or stock check (a snapshot, research R4), or `null` when the
   * product has no usable price ("Price unavailable"; the line cannot be ordered).
   */
  readonly unitPrice: Money | null;
}

/** What is added: the product as last seen in the catalog. */
export type CartItem = Omit<CartLine, 'quantity'>;

export type AddOutcome = 'added' | 'full' | 'unavailable';

export interface AddToLinesResult {
  readonly lines: readonly CartLine[];
  readonly result: AddOutcome;
  /** Units actually added (0 unless `added`). */
  readonly added: number;
}

function isWholeAbove0(value: number): boolean {
  return Number.isInteger(value) && value > 0;
}

/**
 * Adds `quantity` units of `item`, capped at `item.available`, and refreshes the line's name,
 * known stock and price. `unavailable` (lines unchanged) when the stock is not a whole number above 0; `full`
 * when no unit could be added. If the known stock dropped below the line's quantity, the line is
 * lowered to it, so `1 ≤ quantity ≤ available` always holds (SC-004).
 */
export function addToLines(
  lines: readonly CartLine[],
  item: CartItem,
  quantity: number,
): AddToLinesResult {
  if (!isWholeAbove0(item.available)) return { lines, result: 'unavailable', added: 0 };
  const units = Number.isFinite(quantity) ? Math.max(1, Math.round(quantity)) : 1;
  const index = lines.findIndex((line) => line.productId === item.productId);
  const existing = index === -1 ? undefined : lines[index];
  if (!existing) {
    const added = Math.min(units, item.available);
    return { lines: [...lines, { ...item, quantity: added }], result: 'added', added };
  }
  const nextQuantity = Math.min(existing.quantity + units, item.available);
  const added = Math.max(0, nextQuantity - existing.quantity);
  const unchanged =
    nextQuantity === existing.quantity &&
    existing.name === item.name &&
    existing.available === item.available &&
    sameMoney(existing.unitPrice, item.unitPrice);
  if (added === 0 && unchanged) return { lines, result: 'full', added: 0 };
  const next = lines.map((line, i) => (i === index ? { ...item, quantity: nextQuantity } : line));
  return { lines: next, result: added > 0 ? 'added' : 'full', added };
}

/**
 * Sets a line's quantity, rounded and capped at its known stock; at 0 or below the line is
 * removed. An unknown product or a non-number leaves the lines unchanged.
 */
export function setLineQuantity(
  lines: readonly CartLine[],
  productId: string,
  quantity: number,
): readonly CartLine[] {
  if (!Number.isFinite(quantity) || !lines.some((line) => line.productId === productId)) {
    return lines;
  }
  const rounded = Math.round(quantity);
  if (rounded <= 0) return removeLine(lines, productId);
  return lines.map((line) =>
    line.productId === productId ? { ...line, quantity: Math.min(rounded, line.available) } : line,
  );
}

/** The lines without `productId`'s. */
export function removeLine(lines: readonly CartLine[], productId: string): readonly CartLine[] {
  return lines.filter((line) => line.productId !== productId);
}

/** Total units in the cart (the header count). */
export function countOf(lines: readonly CartLine[]): number {
  return lines.reduce((sum, line) => sum + line.quantity, 0);
}

/** Units of one product in the cart, 0 when absent. */
export function quantityOf(lines: readonly CartLine[], productId: string): number {
  return lines.find((line) => line.productId === productId)?.quantity ?? 0;
}

/** The fields of an Inventory product the cart reads when it re-checks stock. */
export interface StockProduct {
  readonly name: string;
  readonly availableQuantity: number;
  /** The usable price (`priceOf`), or `null`. */
  readonly unitPrice: Money | null;
}

/** What one product's stock read said this visit (data-model.md "StockSnapshot"). */
export type StockSnapshot =
  | { readonly productId: string; readonly kind: 'found'; readonly product: StockProduct }
  /** `404` or `400`: the product is no longer in the shop. */
  | { readonly productId: string; readonly kind: 'gone' }
  /** Network, timeout, `5xx` or an invalid response. */
  | { readonly productId: string; readonly kind: 'failed'; readonly requestId?: string | undefined }
  /** Not settled yet this visit. */
  | { readonly productId: string; readonly kind: 'pending' };

/** What a stock check changed in the cart (data-model.md "CartChange"). */
export type CartChange =
  | {
      readonly kind: 'quantityLowered';
      readonly productId: string;
      readonly name: string;
      readonly from: number;
      readonly to: number;
    }
  | {
      readonly kind: 'nameChanged';
      readonly productId: string;
      readonly from: string;
      readonly to: string;
    }
  | {
      readonly kind: 'priceChanged';
      readonly productId: string;
      readonly name: string;
      readonly from: Money;
      readonly to: Money;
    };

/** A line's availability, derived per visit and never stored (research R5). */
export type LineAvailability =
  'checking' | 'available' | 'low' | 'reduced' | 'unavailable' | 'unknown';

export interface ReconcileResult {
  readonly lines: readonly CartLine[];
  readonly changes: readonly CartChange[];
}

function snapshotFor(
  snapshots: readonly StockSnapshot[],
  productId: string,
): StockSnapshot | undefined {
  return snapshots.find((snapshot) => snapshot.productId === productId);
}

/**
 * Applies fresh stock reads to the lines (research R5). A found product refreshes the name, the
 * price (a change between two prices is reported as `priceChanged`; a price appearing or vanishing
 * is applied silently, since the line shows it) and, when its stock is a whole number of at least
 * 1, the known stock: a quantity above it is lowered to it, and a higher stock never raises the
 * quantity. A stock the cart cannot use (0, negative,
 * fractional) and `gone`, `failed` or `pending` reads leave the quantity and known stock as they
 * are, so `1 ≤ quantity ≤ available` always holds. Returns the same `lines` when nothing changed.
 */
export function reconcileLines(
  lines: readonly CartLine[],
  snapshots: readonly StockSnapshot[],
): ReconcileResult {
  const changes: CartChange[] = [];
  const next = lines.map((line) => {
    const snapshot = snapshotFor(snapshots, line.productId);
    if (snapshot?.kind !== 'found') return line;
    const { name, availableQuantity: stock, unitPrice } = snapshot.product;
    let updated = line;
    if (name !== line.name) {
      changes.push({ kind: 'nameChanged', productId: line.productId, from: line.name, to: name });
      updated = { ...updated, name };
    }
    if (!sameMoney(unitPrice, line.unitPrice)) {
      if (line.unitPrice && unitPrice) {
        changes.push({
          kind: 'priceChanged',
          productId: line.productId,
          name,
          from: line.unitPrice,
          to: unitPrice,
        });
      }
      updated = { ...updated, unitPrice };
    }
    if (isWholeAbove0(stock) && stock !== line.available) {
      const quantity = Math.min(line.quantity, stock);
      if (quantity < line.quantity) {
        changes.push({
          kind: 'quantityLowered',
          productId: line.productId,
          name,
          from: line.quantity,
          to: quantity,
        });
      }
      updated = { ...updated, available: stock, quantity };
    }
    return updated;
  });
  const changed = next.some((line, i) => line !== lines[i]);
  return { lines: changed ? next : lines, changes };
}

/**
 * A line's availability from its stock read (research R5): `checking` until the read settles,
 * `unknown` when it failed (or the stock is a fractional number of at least 1), `unavailable` for
 * a vanished product or a stock below 1, `reduced` when the stock is below the line's quantity,
 * `low` for 1 to 5 units, otherwise `available`. Pass the line as it was before reconciling to
 * see `reduced`.
 */
export function lineAvailability(
  line: CartLine,
  snapshot: StockSnapshot | undefined,
): LineAvailability {
  if (!snapshot || snapshot.kind === 'pending') return 'checking';
  if (snapshot.kind === 'failed') return 'unknown';
  if (snapshot.kind === 'gone') return 'unavailable';
  const stock = snapshot.product.availableQuantity;
  if (stock < 1) return 'unavailable';
  const state = stockStateOf(stock);
  if (state.kind === 'unknown') return 'unknown';
  if (stock < line.quantity) return 'reduced';
  return state.kind === 'low' ? 'low' : 'available';
}

/** Why the cart cannot be ordered yet (data-model.md "CheckoutInput"). */
export type BlockedReason = 'unavailable' | 'unknown' | 'priceMissing' | 'mixedCurrency';

/** Whether the cart can be ordered right now. */
export type Readiness =
  | { readonly kind: 'empty' }
  | { readonly kind: 'checking' }
  | { readonly kind: 'ready' }
  | { readonly kind: 'blocked'; readonly reasons: readonly BlockedReason[] };

const REASON_ORDER: readonly BlockedReason[] = [
  'unavailable',
  'unknown',
  'priceMissing',
  'mixedCurrency',
];

/**
 * Why the prices block an order (research R3): a line without a usable price (`priceMissing`), or
 * lines in more than one currency (`mixedCurrency`, since Orders takes no currency). Pass only the
 * lines that can still be ordered (not unavailable).
 */
export function priceBlockers(lines: readonly CartLine[]): BlockedReason[] {
  const reasons: BlockedReason[] = [];
  if (lines.some((line) => line.unitPrice === null)) reasons.push('priceMissing');
  const currencies = new Set(
    lines.flatMap((line) => (line.unitPrice ? [line.unitPrice.currency] : [])),
  );
  if (currencies.size > 1) reasons.push('mixedCurrency');
  return reasons;
}

/**
 * Whether the cart can be ordered (research R5): `empty` without lines; `blocked` with each reason
 * once, in a stable order (an unavailable line, a failed check, a line without a price among the
 * orderable ones, mixed currencies); `checking` while a line's read has not settled; otherwise
 * `ready`. A line missing from `availability` counts as checking.
 */
export function checkoutReadiness(
  lines: readonly CartLine[],
  availability: ReadonlyMap<string, LineAvailability>,
): Readiness {
  if (lines.length === 0) return { kind: 'empty' };
  const states = lines.map((line) => availability.get(line.productId) ?? 'checking');
  const orderable = lines.filter((_line, i) => states[i] !== 'unavailable');
  const found = new Set<BlockedReason>(priceBlockers(orderable));
  if (states.includes('unavailable')) found.add('unavailable');
  if (states.includes('unknown')) found.add('unknown');
  if (found.size > 0) {
    return { kind: 'blocked', reasons: REASON_ORDER.filter((reason) => found.has(reason)) };
  }
  return states.includes('checking') ? { kind: 'checking' } : { kind: 'ready' };
}

/**
 * The estimated subtotal of `lines` (research R3), summed in minor units: lines without a price are
 * left out, and `null` when no line has a price or the prices are in more than one currency. Pass
 * only the lines that can still be ordered. An estimate, never the order total.
 */
export function estimateOf(lines: readonly CartLine[]): Money | null {
  const priced = lines.flatMap((line) =>
    line.unitPrice ? [{ price: line.unitPrice, quantity: line.quantity }] : [],
  );
  const first = priced[0];
  if (!first) return null;
  const { currency } = first.price;
  if (priced.some(({ price }) => price.currency !== currency)) return null;
  const units = priced.reduce((sum, { price, quantity }) => sum + minorUnits(price) * quantity, 0);
  return fromMinorUnits(units, currency);
}

/** One orderable line as the checkout sees it: available and priced. */
export interface CheckoutItem {
  readonly productId: string;
  readonly name: string;
  readonly quantity: number;
  /** The price the customer saw; sent to Orders as `unitPrice`. */
  readonly unitPrice: Money;
}

/**
 * What a re-check before placing found (data-model.md): nothing changed (with the fresh input), the
 * cart changed (a quantity or line), or the cart cannot be ordered.
 */
export type RecheckResult =
  | { readonly kind: 'unchanged'; readonly input: CheckoutInput }
  | { readonly kind: 'changed' }
  | { readonly kind: 'blocked' };

/**
 * What the cart hands to the checkout through the page's `renderCheckout` slot (research R6): the
 * contract between the `cart` and `checkout` features, so neither imports the other. `items` are
 * the lines that are neither unavailable nor unpriced; `estimate` is their estimated subtotal
 * (`null` when there is none, or the currencies are mixed).
 */
export interface CheckoutInput {
  readonly items: readonly CheckoutItem[];
  readonly estimate: Money | null;
  readonly readiness: Readiness;
  /** Re-reads every line's stock, reconciles the cart, and says whether it can still be ordered. */
  readonly recheck: () => Promise<RecheckResult>;
}
