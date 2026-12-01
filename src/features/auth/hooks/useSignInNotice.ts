import { useEffect, useState } from 'react';
import { useUiStore, type SignInNotice } from '@/shared/store/ui';

/**
 * The one-time notice for the sign-in screen (research R8): what was pending when the screen
 * opened. The store is cleared when the screen unmounts, so the notice is not shown on the next
 * visit. The value is kept from the first render, so StrictMode's simulated unmount (which clears
 * the store) does not hide it.
 */
export function useSignInNotice(): SignInNotice | null {
  const [notice] = useState(() => useUiStore.getState().signInNotice);
  useEffect(
    () => () => {
      useUiStore.getState().clearSignInNotice();
    },
    [],
  );
  return notice;
}
