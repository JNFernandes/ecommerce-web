import { create } from 'zustand';
import {
  addToLines,
  countOf,
  quantityOf,
  removeLine,
  setLineQuantity,
  type CartItem,
  type CartLine,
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
}

interface CartActions {
  /** Adds `quantity` units, capped at `item.available`. */
  add: (item: CartItem, quantity: number) => AddResult;
  /** Restores the cart from before the add `token` names, if it is still the latest change. */
  undo: (token: number) => void;
  setQuantity: (productId: string, quantity: number) => void;
  remove: (productId: string) => void;
  clear: () => void;
}

let nextToken = 1;

/**
 * The in-memory cart shared by the header, the catalog and (US-03) the cart and checkout. UI
 * state only, never persisted: a page reload or the end of a session empties it.
 */
export const useCartStore = create<CartState & CartActions>()((set, get) => ({
  lines: [],
  lastAdd: null,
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
  clear: () => {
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

/** Empties the cart outside React: the app calls it when a session ends. */
export function clearCart(): void {
  useCartStore.getState().clear();
}
