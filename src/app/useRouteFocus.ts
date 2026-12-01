import { useEffect, useRef } from 'react';
import { useLocation } from 'react-router';

const HEADING = 'main h1';

/**
 * After every route change (not the first load), moves focus to the new page's `h1` so keyboard
 * and screen-reader users start at the top of the new page (contracts/ui.md, research R14). The
 * heading must be focusable (`tabIndex={-1}`). If it is not there yet (a page still loading behind
 * `Suspense`), focus moves as soon as it appears.
 */
export function useRouteFocus(): void {
  const { key } = useLocation();
  // Compared by key rather than a "has run" flag, so StrictMode's double effect run on mount does
  // not count as a navigation.
  const initialKey = useRef(key);

  useEffect(() => {
    if (key === initialKey.current) return undefined;
    const heading = document.querySelector<HTMLElement>(HEADING);
    if (heading) {
      heading.focus();
      return undefined;
    }
    const observer = new MutationObserver(() => {
      const late = document.querySelector<HTMLElement>(HEADING);
      if (!late) return;
      observer.disconnect();
      late.focus();
    });
    observer.observe(document.querySelector('main') ?? document.body, {
      childList: true,
      subtree: true,
    });
    return () => {
      observer.disconnect();
    };
  }, [key]);
}
