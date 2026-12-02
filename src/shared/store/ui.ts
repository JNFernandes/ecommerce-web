import { create } from 'zustand';

export type ToastTone = 'neutral' | 'success' | 'danger';

export interface ToastMessage {
  readonly id: number;
  readonly tone: ToastTone;
  readonly title: string;
  readonly description?: string | undefined;
  /** One button before dismiss, e.g. "Undo"; the toast dismisses after running it. */
  readonly action?: { readonly label: string; readonly onAction: () => void } | undefined;
  /** Pushing a toast with a group first removes the queued toasts of that group. */
  readonly group?: string | undefined;
}

/**
 * A one-time message for the sign-in screen (research R8). Kept in memory only, never in the URL
 * or history state, because `accountReady` carries an email.
 */
export type SignInNotice =
  { readonly kind: 'sessionEnded' } | { readonly kind: 'accountReady'; readonly email: string };

/**
 * A warning for the cart page (specs/003-cart-checkout research R7): a placement was abandoned
 * while its request was in flight, so nobody knows whether the order exists.
 */
export type CheckoutNotice = { readonly kind: 'unconfirmed' };

interface UiState {
  readonly assistantOpen: boolean;
  readonly toasts: readonly ToastMessage[];
  /** Shown once by the sign-in screen, which clears it when it unmounts. */
  readonly signInNotice: SignInNotice | null;
  /** Shown by the cart page until dismissed or until an order is placed. */
  readonly checkoutNotice: CheckoutNotice | null;
  setAssistantOpen: (open: boolean) => void;
  /** Queues a toast (replacing queued ones of the same `group`) and returns its id. */
  pushToast: (toast: Omit<ToastMessage, 'id'>) => number;
  dismissToast: (id: number) => void;
  setSignInNotice: (notice: SignInNotice) => void;
  clearSignInNotice: () => void;
  setCheckoutNotice: (notice: CheckoutNotice) => void;
  clearCheckoutNotice: () => void;
}

let nextToastId = 1;

/**
 * The small cross-component UI store (constitution principle I). UI state only: server state
 * stays in TanStack Query and is never copied here.
 */
export const useUiStore = create<UiState>()((set) => ({
  assistantOpen: false,
  toasts: [],
  signInNotice: null,
  checkoutNotice: null,
  setAssistantOpen: (open) => {
    set({ assistantOpen: open });
  },
  pushToast: (toast) => {
    const id = nextToastId++;
    set((state) => ({
      toasts: [
        ...(toast.group === undefined
          ? state.toasts
          : state.toasts.filter((t) => t.group !== toast.group)),
        { ...toast, id },
      ],
    }));
    return id;
  },
  dismissToast: (id) => {
    set((state) => ({ toasts: state.toasts.filter((t) => t.id !== id) }));
  },
  setSignInNotice: (notice) => {
    set({ signInNotice: notice });
  },
  clearSignInNotice: () => {
    set({ signInNotice: null });
  },
  setCheckoutNotice: (notice) => {
    set({ checkoutNotice: notice });
  },
  clearCheckoutNotice: () => {
    set({ checkoutNotice: null });
  },
}));
