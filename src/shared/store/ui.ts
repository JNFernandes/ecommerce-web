import { create } from 'zustand';

export type ToastTone = 'neutral' | 'success' | 'danger';

export interface ToastMessage {
  readonly id: number;
  readonly tone: ToastTone;
  readonly title: string;
  readonly description?: string | undefined;
}

interface UiState {
  readonly assistantOpen: boolean;
  readonly toasts: readonly ToastMessage[];
  setAssistantOpen: (open: boolean) => void;
  /** Queues a toast and returns its id. */
  pushToast: (toast: Omit<ToastMessage, 'id'>) => number;
  dismissToast: (id: number) => void;
}

let nextToastId = 1;

/**
 * The small cross-component UI store (constitution principle I). UI state only: server state
 * stays in TanStack Query and is never copied here.
 */
export const useUiStore = create<UiState>()((set) => ({
  assistantOpen: false,
  toasts: [],
  setAssistantOpen: (open) => {
    set({ assistantOpen: open });
  },
  pushToast: (toast) => {
    const id = nextToastId++;
    set((state) => ({ toasts: [...state.toasts, { ...toast, id }] }));
    return id;
  },
  dismissToast: (id) => {
    set((state) => ({ toasts: state.toasts.filter((t) => t.id !== id) }));
  },
}));
