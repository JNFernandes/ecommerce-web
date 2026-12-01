/** One product in the cart (specs/002-catalog/data-model.md). */
export interface CartLine {
  readonly productId: string;
  /** For labels; refreshed on each add. */
  readonly name: string;
  /** Whole number, `1..available`. */
  readonly quantity: number;
  /** The last known `availableQuantity`: a whole number ≥ 1 when added. */
  readonly available: number;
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
 * Adds `quantity` units of `item`, capped at `item.available`, and refreshes the line's name and
 * known stock. `unavailable` (lines unchanged) when the stock is not a whole number above 0; `full`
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
    existing.available === item.available;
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
