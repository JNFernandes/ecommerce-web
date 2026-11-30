import { useEffect, type JSX } from 'react';
import { cn } from '@/shared/lib/cn';
import { AlertIcon, CheckIcon, CrossIcon, InfoIcon } from './icons';

export type ToastTone = 'neutral' | 'success' | 'danger';

export interface ToastItem {
  readonly id: number;
  readonly tone: ToastTone;
  readonly title: string;
  readonly description?: string | undefined;
}

/** Mutation toasts stay at least 5 s (principle VII). */
export const MIN_TOAST_MS = 5_000;

const TONES: Record<ToastTone, { classes: string; icon: JSX.Element }> = {
  neutral: { classes: 'border-line-strong', icon: <InfoIcon className="size-5 text-ink-soft" /> },
  success: { classes: 'border-spruce', icon: <CheckIcon className="size-5 text-spruce" /> },
  danger: { classes: 'border-brick', icon: <AlertIcon className="size-5 text-brick-text" /> },
};

interface ToastProps {
  readonly toast: ToastItem;
  readonly onDismiss: (id: number) => void;
  readonly durationMs?: number;
}

/** One dismissible message; dismisses itself after `durationMs` (never under 5 s). */
export function Toast({ toast, onDismiss, durationMs = 6_000 }: ToastProps) {
  // Clamped to the largest delay setTimeout supports.
  const duration = Math.min(Math.max(MIN_TOAST_MS, durationMs), 2_147_483_647);
  useEffect(() => {
    const timer = setTimeout(() => {
      onDismiss(toast.id);
    }, duration);
    return () => {
      clearTimeout(timer);
    };
  }, [toast.id, duration, onDismiss]);
  const tone = TONES[toast.tone];
  return (
    <li
      className={cn(
        'flex w-full items-start gap-3 rounded-panel border-l-4 bg-paper p-4 shadow-md',
        tone.classes,
      )}
    >
      {tone.icon}
      <div className="flex-1">
        <p className="font-semibold text-ink">{toast.title}</p>
        {toast.description ? <p className="text-sm text-ink-soft">{toast.description}</p> : null}
      </div>
      <button
        type="button"
        onClick={() => {
          onDismiss(toast.id);
        }}
        className="-m-2 inline-flex size-11 items-center justify-center rounded-control text-ink-soft hover:bg-bone"
        aria-label={`Dismiss: ${toast.title}`}
      >
        <CrossIcon className="size-4" />
      </button>
    </li>
  );
}

export interface ToastRegionProps {
  readonly toasts: readonly ToastItem[];
  readonly onDismiss: (id: number) => void;
}

/** The polite live region holding all toasts; the app renders it once. */
export function ToastRegion({ toasts, onDismiss }: ToastRegionProps) {
  return (
    <section
      aria-label="Notifications"
      aria-live="polite"
      className="pointer-events-none fixed right-4 bottom-4 left-4 z-50 flex justify-end sm:left-auto sm:w-96"
    >
      <ol className="pointer-events-auto flex w-full flex-col gap-2">
        {toasts.map((toast) => (
          <Toast key={toast.id} toast={toast} onDismiss={onDismiss} />
        ))}
      </ol>
    </section>
  );
}
