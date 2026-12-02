import type { QueryClient } from '@tanstack/react-query';
import { clearCart, useCartStore } from '@/shared/store/cart';
import { onSessionEnd, onSessionStart } from '@/shared/store/session';

/**
 * Connects the session to the data it owns (research R11, ADR 0001):
 *
 * - every session end (sign-out, `401`, expiry) cancels and clears the query cache, so nothing
 *   loaded for that session is shown again;
 * - only a sign-out empties the cart; after a `401` or an expiry it is kept for the same user;
 * - every session start hands the cart to the signed-in user (`claim`), which keeps a visitor's or
 *   the same user's cart and empties another user's.
 *
 * Returns a function that undoes the wiring (for tests).
 */
export function wireSession(queryClient: QueryClient): () => void {
  const stopEnd = onSessionEnd((reason) => {
    void queryClient.cancelQueries();
    queryClient.clear();
    if (reason === 'signedOut') clearCart();
  });
  const stopStart = onSessionStart((profile) => {
    useCartStore.getState().claim(profile.userId);
  });
  return () => {
    stopEnd();
    stopStart();
  };
}
