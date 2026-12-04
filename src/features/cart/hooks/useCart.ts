import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  checkoutReadiness,
  estimateOf,
  lineAvailability,
  type CartChange,
  type CartLine,
  type CheckoutInput,
  type LineAvailability,
  type RecheckResult,
  type StockSnapshot,
} from '@/shared/lib/cart';
import { formatMoney } from '@/shared/lib/money';
import type { StockState } from '@/shared/lib/stock';
import { useCartStore } from '@/shared/store/cart';
import { useUiStore } from '@/shared/store/ui';
import { useCartStock } from './useCartStock';

/** One line as the page shows it: the stored line plus what this visit's stock read said. */
export interface CartLineView {
  readonly line: CartLine;
  readonly availability: LineAvailability;
  /** The availability badge, or `null` when there is nothing to say (in stock, or checking). */
  readonly badge: StockState | null;
}

/** A dismissible notice about a change the stock check made (contracts/ui.md "Notices"). */
export interface CartNotice {
  readonly id: string;
  readonly kind: 'quantityLowered' | 'priceChanged';
  readonly productId: string;
  readonly text: string;
}

export interface UseCartResult {
  /** `empty` without lines. The store is the source, so lines never load. */
  readonly status: 'empty' | 'ready';
  /** The lines in the order they were added. */
  readonly lines: readonly CartLineView[];
  /** True while at least one line's stock read has not settled this visit. */
  readonly checking: boolean;
  /** Set when at least one stock read failed: the page shows one alert with Try again. */
  readonly stockError: { readonly requestId: string | undefined } | null;
  /** Changes made by the stock check this visit, each dismissible. */
  readonly notices: readonly CartNotice[];
  readonly dismissNotice: (id: string) => void;
  /**
   * A placement was abandoned mid-request (the checkout set `checkoutNotice`): the page warns the
   * customer to check Orders before ordering again, until dismissed.
   */
  readonly unconfirmedOrder: boolean;
  readonly dismissUnconfirmedOrder: () => void;
  /** The orderable lines are in more than one currency, so there is no estimate. */
  readonly mixedCurrency: boolean;
  /** Text for the page's polite live region (contracts/ui.md "Live region"). */
  readonly announcement: string;
  /** Sets a line's quantity, kept within `1..available`, and announces it. */
  readonly setQuantity: (productId: string, quantity: number) => void;
  /**
   * Removes a line and announces it. Returns where focus goes next: the product id of the next
   * line (else the previous one), whose Remove button takes focus, or `null` for the empty state.
   */
  readonly remove: (productId: string) => string | null;
  /** Re-reads the stock of the lines whose check failed. */
  readonly retryStock: () => void;
  /** What the cart hands to the checkout slot (research R6). */
  readonly checkout: CheckoutInput;
}

function nextFocusAfter(lines: readonly CartLine[], productId: string): string | null {
  const index = lines.findIndex((line) => line.productId === productId);
  if (index === -1) return null;
  return (lines[index + 1] ?? lines[index - 1])?.productId ?? null;
}

function badgeOf(line: CartLine, availability: LineAvailability): StockState | null {
  switch (availability) {
    case 'low':
    case 'reduced':
      return { kind: 'low', count: line.available };
    case 'unknown':
      return { kind: 'unknown' };
    case 'unavailable':
      return { kind: 'gone' };
    case 'available':
    case 'checking':
      return null;
  }
}

function availabilityMap(
  lines: readonly CartLine[],
  snapshots: readonly StockSnapshot[],
): Map<string, LineAvailability> {
  return new Map(
    lines.map((line) => [
      line.productId,
      lineAvailability(
        line,
        snapshots.find((s) => s.productId === line.productId),
      ),
    ]),
  );
}

/** The lines that can still be ordered: every line not known to be unavailable. */
function orderableLines(
  lines: readonly CartLine[],
  availability: ReadonlyMap<string, LineAvailability>,
): CartLine[] {
  return lines.filter((line) => availability.get(line.productId) !== 'unavailable');
}

function inputOf(
  lines: readonly CartLine[],
  availability: ReadonlyMap<string, LineAvailability>,
  recheck: () => Promise<RecheckResult>,
): CheckoutInput {
  const orderable = orderableLines(lines, availability);
  return {
    items: orderable.flatMap(({ productId, name, quantity, unitPrice }) =>
      unitPrice ? [{ productId, name, quantity, unitPrice }] : [],
    ),
    estimate: estimateOf(orderable),
    readiness: checkoutReadiness(lines, availability),
    recheck,
  };
}

type NoticeChange = Extract<CartChange, { kind: 'quantityLowered' | 'priceChanged' }>;

function noticeText(change: NoticeChange): string {
  if (change.kind === 'priceChanged') {
    return `The price of ${change.name} changed from ${formatMoney(change.from)} to ${formatMoney(change.to)}.`;
  }
  return `Only ${String(change.to)} of ${change.name} left, so we lowered your quantity from ${String(change.from)}.`;
}

/** Whether the cart changed in a way the customer must see before ordering. */
function changesOrder(change: CartChange): boolean {
  return change.kind === 'quantityLowered' || change.kind === 'priceChanged';
}

let nextNoticeId = 1;

/**
 * The cart page's view model (contracts/checkout-module.md): the lines from the in-memory store,
 * re-checked against the catalog on every visit (research R5). Quantities above the stock are
 * lowered once per stock update, with a notice; vanished and sold-out products show as
 * unavailable; failed checks as unknown with a retry. Quantity changes and removals are
 * announced (with the estimated subtotal), price changes found by the check are shown once as
 * notices, and the checkout slot gets the orderable priced items, the estimate, the readiness and
 * a `recheck`.
 */
export function useCart(): UseCartResult {
  const lines = useCartStore((state) => state.lines);
  const unconfirmedOrder = useUiStore((state) => state.checkoutNotice !== null);
  const clearCheckoutNotice = useUiStore((state) => state.clearCheckoutNotice);
  const [announcement, setAnnouncement] = useState('');
  const [notices, setNotices] = useState<readonly CartNotice[]>([]);
  const productIds = useMemo(() => lines.map((line) => line.productId), [lines]);
  const stock = useCartStock(productIds);
  const { snapshots, version, refetchAll, retryFailed } = stock;

  /**
   * Turns lowered quantities and changed prices into notices (one per product and kind, the latest
   * replacing an older one) and announces them once.
   */
  const report = useCallback((changes: readonly CartChange[]) => {
    const fresh: CartNotice[] = [];
    for (const change of changes) {
      if (change.kind !== 'quantityLowered' && change.kind !== 'priceChanged') continue;
      fresh.push({
        id: `notice-${String(nextNoticeId++)}`,
        kind: change.kind,
        productId: change.productId,
        text: noticeText(change),
      });
    }
    if (fresh.length === 0) return;
    const replaced = (notice: CartNotice) =>
      fresh.some((f) => f.productId === notice.productId && f.kind === notice.kind);
    setNotices((current) => [...current.filter((notice) => !replaced(notice)), ...fresh]);
    setAnnouncement(fresh.map((notice) => notice.text).join(' '));
  }, []);

  // Reconcile once per settled stock update, never on a plain re-render.
  const appliedVersion = useRef<string | null>(null);
  useEffect(() => {
    if (appliedVersion.current === version) return;
    appliedVersion.current = version;
    report(useCartStore.getState().applyStock(snapshots));
  }, [version, snapshots, report]);

  const recheck = useCallback((): Promise<RecheckResult> => {
    const run = async (): Promise<RecheckResult> => {
      const fresh = await refetchAll();
      const changes = useCartStore.getState().applyStock(fresh);
      report(changes);
      if (changes.some(changesOrder)) return { kind: 'changed' };
      const current = useCartStore.getState().lines;
      const input = inputOf(current, availabilityMap(current, fresh), run);
      return input.readiness.kind === 'ready' ? { kind: 'unchanged', input } : { kind: 'blocked' };
    };
    return run();
  }, [refetchAll, report]);

  const views = useMemo<readonly CartLineView[]>(() => {
    const availability = availabilityMap(lines, snapshots);
    return lines.map((line) => {
      let state = availability.get(line.productId) ?? 'checking';
      const lowered = notices.some(
        (notice) => notice.kind === 'quantityLowered' && notice.productId === line.productId,
      );
      if (lowered && (state === 'low' || state === 'available')) state = 'reduced';
      return { line, availability: state, badge: badgeOf(line, state) };
    });
  }, [lines, snapshots, notices]);

  const checkout = useMemo<CheckoutInput>(
    () =>
      inputOf(
        lines,
        new Map(views.map((view) => [view.line.productId, view.availability])),
        recheck,
      ),
    [lines, views, recheck],
  );

  const failed = snapshots.find((snapshot) => snapshot.kind === 'failed');

  const setQuantity = (productId: string, quantity: number): void => {
    const line = useCartStore.getState().lines.find((l) => l.productId === productId);
    if (!line || !Number.isFinite(quantity)) return;
    const next = Math.min(line.available, Math.max(1, Math.round(quantity)));
    if (next === line.quantity) return;
    useCartStore.getState().setQuantity(productId, next);
    const availability = new Map(views.map((view) => [view.line.productId, view.availability]));
    const estimate = estimateOf(orderableLines(useCartStore.getState().lines, availability));
    const subtotal = estimate ? ` Estimated subtotal ${formatMoney(estimate)}.` : '';
    setAnnouncement(`Quantity of ${line.name} set to ${String(next)}.${subtotal}`);
  };

  const remove = (productId: string): string | null => {
    const before = useCartStore.getState().lines;
    const line = before.find((l) => l.productId === productId);
    if (!line) return null;
    const focus = nextFocusAfter(before, productId);
    useCartStore.getState().remove(productId);
    setNotices((current) => current.filter((notice) => notice.productId !== productId));
    const empty = useCartStore.getState().lines.length === 0;
    setAnnouncement(empty ? `${line.name} removed. Your cart is empty.` : `${line.name} removed.`);
    return focus;
  };

  const dismissNotice = (id: string): void => {
    setNotices((current) => current.filter((notice) => notice.id !== id));
  };

  return {
    status: lines.length === 0 ? 'empty' : 'ready',
    lines: views,
    checking: views.some((view) => view.availability === 'checking'),
    stockError: failed?.kind === 'failed' ? { requestId: failed.requestId } : null,
    notices,
    dismissNotice,
    unconfirmedOrder,
    dismissUnconfirmedOrder: clearCheckoutNotice,
    mixedCurrency:
      checkout.readiness.kind === 'blocked' && checkout.readiness.reasons.includes('mixedCurrency'),
    announcement,
    setQuantity,
    remove,
    retryStock: retryFailed,
    checkout,
  };
}
