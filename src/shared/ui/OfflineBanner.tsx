import { AlertIcon } from './icons';

export interface OfflineBannerProps {
  /** True while the browser reports no connection. */
  readonly offline: boolean;
}

/** The banner's copy (specs/008 contracts/ui.md § Offline banner). */
const OFFLINE_MESSAGE = 'You are offline. Changes will not be sent.';

/**
 * A full-width strip under the header while the browser is offline: amber tint, a warning icon and
 * words, never colour alone. The polite `role="status"` region is always rendered, so the change
 * is announced; online it is empty and takes no height. It cannot be dismissed, and the text
 * wraps on narrow screens.
 */
export function OfflineBanner({ offline }: OfflineBannerProps) {
  return (
    <div role="status">
      {offline ? (
        <p className="flex items-start gap-2 border-b border-amber-text bg-amber-tint px-6 py-3 text-base font-semibold break-words text-amber-text">
          <AlertIcon className="mt-px size-5 shrink-0" />
          <span className="min-w-0">{OFFLINE_MESSAGE}</span>
        </p>
      ) : null}
    </div>
  );
}
