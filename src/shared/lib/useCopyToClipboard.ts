import { useCallback, useEffect, useRef, useState } from 'react';
import { logger } from './logger';

export type CopyState = 'idle' | 'copied' | 'failed';

/** How long `copied` lasts before the state returns to `idle`. */
export const COPIED_MS = 2_000;

/** The name of a thrown value (`NotAllowedError`, …); a DOMException is not always an Error. */
function errorName(error: unknown): string {
  if (typeof error === 'object' && error !== null && 'name' in error) {
    const { name } = error;
    if (typeof name === 'string') return name;
  }
  return 'NonError';
}

export interface UseCopyToClipboardResult {
  readonly state: CopyState;
  readonly copy: (text: string) => Promise<void>;
}

/**
 * Copies text to the clipboard (specs/008 research R10). `copied` lasts `COPIED_MS`, then returns
 * to `idle`; a new copy restarts the timer. Without a clipboard (an insecure context) or when the
 * write is refused, the state is `failed` and only the error's name is logged, never the text.
 * Never throws.
 */
export function useCopyToClipboard(): UseCopyToClipboardResult {
  const [state, setState] = useState<CopyState>('idle');
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  useEffect(
    () => () => {
      clearTimeout(timer.current);
    },
    [],
  );

  const copy = useCallback(async (text: string) => {
    clearTimeout(timer.current);
    // `clipboard` is missing outside a secure context, whatever the DOM types say.
    const clipboard = navigator.clipboard as Clipboard | undefined;
    if (!clipboard) {
      logger.warn('clipboard write failed', { name: 'NoClipboard' });
      setState('failed');
      return;
    }
    try {
      await clipboard.writeText(text);
    } catch (error) {
      logger.warn('clipboard write failed', { name: errorName(error) });
      setState('failed');
      return;
    }
    setState('copied');
    timer.current = setTimeout(() => {
      setState('idle');
    }, COPIED_MS);
  }, []);

  return { state, copy };
}
