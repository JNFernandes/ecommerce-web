import { create } from 'zustand';

interface AssistantState {
  /** The open conversation's id, or `null` before the first message and after a reset. */
  readonly conversationId: string | null;
  openConversation: (id: string) => void;
  closeConversation: () => void;
}

/**
 * The open assistant conversation's id (specs/006-assistant-approval research R3, FR-032): UI state
 * in memory only, never browser storage, and never any message text (the conversation itself is
 * server state in TanStack Query). `app/sessionWiring` resets it on every session start and end.
 */
export const useAssistantStore = create<AssistantState>()((set) => ({
  conversationId: null,
  openConversation: (id) => {
    set({ conversationId: id });
  },
  closeConversation: () => {
    set({ conversationId: null });
  },
}));

/** Forgets the open conversation (every session start and end). */
export function resetAssistantConversation(): void {
  useAssistantStore.getState().closeConversation();
}
