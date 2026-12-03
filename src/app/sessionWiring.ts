import type { QueryClient } from '@tanstack/react-query';
import { resetAssistantConversation } from '@/shared/store/assistant';
import { clearCart, useCartStore } from '@/shared/store/cart';
import { resetSeenMarker } from '@/shared/store/notificationsSeen';
import { onSessionEnd, onSessionStart } from '@/shared/store/session';

/**
 * Connects the session to the data it owns (research R11, ADR 0001):
 *
 * - every session end (sign-out, `401`, expiry) cancels and clears the query cache, so nothing
 *   loaded for that session is shown again;
 * - only a sign-out empties the cart; after a `401` or an expiry it is kept for the same user;
 * - every session start hands the cart to the signed-in user (`claim`), which keeps a visitor's or
 *   the same user's cart and empties another user's;
 * - every session start and end forgets which notifications were seen (specs/005-notifications
 *   R5), so "new" starts over and nothing passes from one person to the next;
 * - every session start and end forgets the open assistant conversation (specs/006-assistant-
 *   approval R3), so one person's conversation is never resumed by the next.
 *
 * Returns a function that undoes the wiring (for tests).
 */
export function wireSession(queryClient: QueryClient): () => void {
  const stopEnd = onSessionEnd((reason) => {
    void queryClient.cancelQueries();
    queryClient.clear();
    if (reason === 'signedOut') clearCart();
    resetSeenMarker();
    resetAssistantConversation();
  });
  const stopStart = onSessionStart((profile) => {
    useCartStore.getState().claim(profile.userId);
    resetSeenMarker();
    resetAssistantConversation();
  });
  return () => {
    stopEnd();
    stopStart();
  };
}
