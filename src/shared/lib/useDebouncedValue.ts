import { useEffect, useState } from 'react';

/** Default settle time for typed input. */
export const DEFAULT_DEBOUNCE_MS = 250;

/**
 * Returns `value` once it has stopped changing for `delayMs`. The pending timer is cleared on
 * every change and on unmount.
 */
export function useDebouncedValue<T>(value: T, delayMs: number = DEFAULT_DEBOUNCE_MS): T {
  const [settled, setSettled] = useState(value);
  useEffect(() => {
    const timer = setTimeout(() => {
      setSettled(value);
    }, delayMs);
    return () => {
      clearTimeout(timer);
    };
  }, [value, delayMs]);
  return settled;
}
