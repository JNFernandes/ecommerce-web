import { create } from 'zustand';
import {
  addToLines,
  countOf,
  quantityOf,
  reconcileLines,
  removeLine,
  setLineQuantity,
  type CartChange,
  type CartItem,
  type CartLine,
  type StockSnapshot,
} from '@/shared/lib/cart';

export type { CartItem, CartLine } from '@/shared/lib/cart';

/** What an add did (specs/002-catalog/data-model.md). */
export type AddResult =
  | { readonly status: 'added'; readonly added: number; readonly token: number }
  | { readonly status: 'full' }
  | { readonly status: 'unavailable' };

interface CartState {
  /** Insertion order. */
  readonly lines: readonly CartLine[];
  /** The latest add, so its toast can undo exactly that add; cleared by any other change. */
  readonly lastAdd: { readonly token: number; readonly before: readonly CartLine[] } | null;
  /** The `userId` that last claimed the cart; `null` for a visitor's cart (research R11). */
  readonly owner: string | null;
}

interface CartActions {
  /** Adds `quantity` units, capped at `item.available`. */
  add: (item: CartItem, quantity: number) => AddResult;
  /** Restores the cart from before the add `token` names, if it is still the latest change. */
  undo: (token: number) => void;
  setQuantity: (productId: string, quantity: number) => void;
  remove: (productId: string) => void;
  /**
   * Hands the cart to `userId` when a session starts: a visitor's cart or the same user's cart is
   * kept; another user's cart is emptied first, so nobody sees someone else's cart.
   */
  claim: (userId: string) => void;
  /**
   * Applies fresh stock reads (`reconcileLines`): lowers quantities above the stock and refreshes
   * names, keeping `1 ≤ quantity ≤ available`. A vanished product's line is left as it is (the
   * page shows it as unavailable). Returns what changed.
   */
  applyStock: (snapshots: readonly StockSnapshot[]) => readonly CartChange[];
  /** Empties the cart and forgets its owner. */
  clear: () => void;
  /** Empties the cart but keeps its owner (after an order is placed). */
  empty: () => void;
}

let nextToken = 1;

/**
 * The in-memory cart shared by the header, the catalog and (US-03) the cart and checkout. UI
 * state only, never persisted: a page reload or a sign-out empties it, and it belongs to the user
 * who last claimed it (it survives a `401` or an expiry for the same user).
 */
export const useCartStore = create<CartState & CartActions>()((set, get) => ({
  lines: [],
  lastAdd: null,
  owner: null,
  add: (item, quantity) => {
    const before = get().lines;
    const outcome = addToLines(before, item, quantity);
    if (outcome.result === 'unavailable') return { status: 'unavailable' };
    if (outcome.result === 'full') {
      if (outcome.lines !== before) set({ lines: outcome.lines, lastAdd: null });
      return { status: 'full' };
    }
    const token = nextToken++;
    set({ lines: outcome.lines, lastAdd: { token, before } });
    return { status: 'added', added: outcome.added, token };
  },
  undo: (token) => {
    const { lastAdd } = get();
    if (lastAdd?.token !== token) return;
    set({ lines: lastAdd.before, lastAdd: null });
  },
  setQuantity: (productId, quantity) => {
    set((state) => ({ lines: setLineQuantity(state.lines, productId, quantity), lastAdd: null }));
  },
  remove: (productId) => {
    set((state) => ({ lines: removeLine(state.lines, productId), lastAdd: null }));
  },
  claim: (userId) => {
    const { owner } = get();
    if (owner === null || owner === userId) set({ owner: userId });
    else set({ lines: [], lastAdd: null, owner: userId });
  },
  applyStock: (snapshots) => {
    const before = get().lines;
    const { lines, changes } = reconcileLines(before, snapshots);
    if (lines !== before) set({ lines, lastAdd: null });
    return changes;
  },
  clear: () => {
    set({ lines: [], lastAdd: null, owner: null });
  },
  empty: () => {
    set({ lines: [], lastAdd: null });
  },
}));

/** Total units in the cart, for the header. */
export function useCartCount(): number {
  return useCartStore((state) => countOf(state.lines));
}

/** Units of one product already in the cart. */
export function useCartQuantity(productId: string): number {
  return useCartStore((state) => quantityOf(state.lines, productId));
}

/** Empties the cart and forgets its owner, outside React: the app calls it on sign-out. */
export function clearCart(): void {
  useCartStore.getState().clear();
}
