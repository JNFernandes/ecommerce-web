import { focusManager } from '@tanstack/react-query';
import { useEffect, useState } from 'react';

/**
 * The current time (`Date.now()`), read again every `intervalMs` while the tab is visible, so
 * relative times ("5 minutes ago") stay right (research R11). Nothing ticks while the tab is
 * hidden; the time is read at once when it becomes visible again. Only for wording: never for
 * deciding what is new (FR-013).
 */
export function useNow(intervalMs: number): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    let timer: ReturnType<typeof setInterval> | undefined;
    const stop = () => {
      if (timer !== undefined) clearInterval(timer);
      timer = undefined;
    };
    const start = () => {
      stop();
      timer = setInterval(() => {
        setNow(Date.now());
      }, intervalMs);
    };
    if (focusManager.isFocused()) start();
    const unsubscribe = focusManager.subscribe((focused) => {
      if (focused) {
        setNow(Date.now());
        start();
      } else {
        stop();
      }
    });
    return () => {
      unsubscribe();
      stop();
    };
  }, [intervalMs]);
  return now;
}
