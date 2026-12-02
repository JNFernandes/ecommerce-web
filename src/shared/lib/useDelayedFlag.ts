import { useEffect, useState } from 'react';

/** How long a loading indicator waits before it shows (principle VII). */
export const LOADING_DELAY_MS = 300;

/**
 * True once `active` has stayed true for `delayMs`, and false as soon as it turns false, so a
 * fast answer never flashes a loading indicator. The pending timer is cleared on every change
 * and on unmount.
 */
export function useDelayedFlag(active: boolean, delayMs: number = LOADING_DELAY_MS): boolean {
  const [elapsed, setElapsed] = useState(false);
  useEffect(() => {
    if (!active) return undefined;
    const timer = setTimeout(() => {
      setElapsed(true);
    }, delayMs);
    return () => {
      clearTimeout(timer);
      setElapsed(false);
    };
  }, [active, delayMs]);
  return active && elapsed;
}
