import { useMutation } from '@tanstack/react-query';
import { useCallback, useRef } from 'react';
import { signOut } from '@/shared/api/auth';
import { useUiStore } from '@/shared/store/ui';
import { authKeys } from '../authKeys';

export interface UseSignOut {
  /** Signs out; ignored while a sign-out is already in flight. */
  readonly signOut: () => void;
  readonly isSigningOut: boolean;
}

/**
 * Signs out from the account menu (FR-011): the session ends at once, the person lands on the home
 * page, and "You're signed out" is shown once the navigation has finished. The toast is pushed
 * inside the mutation, so it does not depend on this component still being mounted.
 */
export function useSignOut(): UseSignOut {
  // Set synchronously, so a double activation before the next render signs out once.
  const inFlight = useRef(false);
  const { mutate, isPending } = useMutation({
    mutationKey: authKeys.signOut(),
    mutationFn: async () => {
      await signOut();
      useUiStore.getState().pushToast({ tone: 'success', title: "You're signed out" });
    },
    onSettled: () => {
      inFlight.current = false;
    },
  });

  const start = useCallback(() => {
    if (inFlight.current) return;
    inFlight.current = true;
    mutate();
  }, [mutate]);

  return { signOut: start, isSigningOut: isPending };
}
