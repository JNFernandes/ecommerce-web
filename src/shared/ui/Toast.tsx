import { useEffect, useRef, useState, type JSX } from 'react';
import { cn } from '@/shared/lib/cn';
import { AlertIcon, CheckIcon, CrossIcon, InfoIcon } from './icons';

export type ToastTone = 'neutral' | 'success' | 'danger';

export interface ToastItem {
  readonly id: number;
  readonly tone: ToastTone;
  readonly title: string;
  readonly description?: string | undefined;
  /** One text button before dismiss, named "{label}: {title}"; pressing it also dismisses. */
  readonly action?: { readonly label: string; readonly onAction: () => void } | undefined;
}

/** Mutation toasts stay at least 5 s (principle VII). */
export const MIN_TOAST_MS = 5_000;
/** How long a toast stays by default. */
export const TOAST_MS = 6_000;
/** A toast with an action stays longer, so there is time to reach it. */
export const ACTION_TOAST_MS = 8_000;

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

/**
 * One dismissible message, with an optional action (e.g. Undo). It dismisses itself after
 * `durationMs` (never under 5 s; 8 s by default with an action, 6 s without); the timer pauses
 * while the pointer is over it or focus is inside it, and resumes with the time left.
 */
export function Toast({ toast, onDismiss, durationMs }: ToastProps) {
  const requested = durationMs ?? (toast.action ? ACTION_TOAST_MS : TOAST_MS);
  // Clamped to the largest delay setTimeout supports.
  const duration = Math.min(Math.max(MIN_TOAST_MS, requested), 2_147_483_647);
  const [hovered, setHovered] = useState(false);
  const [focused, setFocused] = useState(false);
  const paused = hovered || focused;
  const itemRef = useRef<HTMLLIElement>(null);
  const remaining = useRef(duration);
  // Pausing is not an interaction of its own, so it listens natively rather than through handlers
  // that would make the list item look interactive.
  useEffect(() => {
    const item = itemRef.current;
    if (!item) return undefined;
    const enter = () => {
      setHovered(true);
    };
    const leave = () => {
      setHovered(false);
    };
    const focusIn = () => {
      setFocused(true);
    };
    const focusOut = (event: FocusEvent) => {
      if (!(event.relatedTarget instanceof Node && item.contains(event.relatedTarget))) {
        setFocused(false);
      }
    };
    item.addEventListener('mouseenter', enter);
    item.addEventListener('mouseleave', leave);
    item.addEventListener('focusin', focusIn);
    item.addEventListener('focusout', focusOut);
    return () => {
      item.removeEventListener('mouseenter', enter);
      item.removeEventListener('mouseleave', leave);
      item.removeEventListener('focusin', focusIn);
      item.removeEventListener('focusout', focusOut);
    };
  }, []);
  useEffect(() => {
    remaining.current = duration;
  }, [duration]);
  useEffect(() => {
    if (paused) return undefined;
    const startedAt = Date.now();
    const timer = setTimeout(() => {
      onDismiss(toast.id);
    }, remaining.current);
    return () => {
      clearTimeout(timer);
      remaining.current = Math.max(0, remaining.current - (Date.now() - startedAt));
    };
  }, [paused, toast.id, duration, onDismiss]);
  const tone = TONES[toast.tone];
  const { action } = toast;
  return (
    <li
      className={cn(
        'flex w-full items-start gap-3 rounded-panel border-l-4 bg-paper p-4 shadow-md',
        tone.classes,
      )}
      ref={itemRef}
    >
      {tone.icon}
      <div className="flex-1">
        <p className="font-semibold text-ink">{toast.title}</p>
        {toast.description ? <p className="text-sm text-ink-soft">{toast.description}</p> : null}
      </div>
      {action ? (
        <button
          type="button"
          onClick={() => {
            action.onAction();
            onDismiss(toast.id);
          }}
          className="-my-2 inline-flex min-h-11 items-center rounded-control px-3 text-sm font-semibold text-spruce hover:bg-spruce-tint"
          aria-label={`${action.label}: ${toast.title}`}
        >
          {action.label}
        </button>
      ) : null}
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
