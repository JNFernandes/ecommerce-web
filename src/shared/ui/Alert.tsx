import { useEffect, useRef, type JSX, type ReactNode } from 'react';
import { cn } from '@/shared/lib/cn';
import { AlertIcon, CrossIcon, InfoIcon } from './icons';

export type AlertTone = 'danger' | 'info';

export interface AlertProps {
  readonly tone: AlertTone;
  /** The message in plain words, e.g. "That email and password don't match." */
  readonly title: string;
  /** Explanation and optional actions (links). */
  readonly children?: ReactNode;
  /** Moves focus here when it appears (form-level errors). */
  readonly autoFocus?: boolean;
  /** When set, a 44×44 px "Dismiss" icon button closes the alert by calling it. */
  readonly onDismiss?: () => void;
  /** Accessible name of the dismiss button; "Dismiss" by default. */
  readonly dismissLabel?: string;
  readonly className?: string;
}

const TONES: Record<AlertTone, { role: 'alert' | 'status'; classes: string; icon: JSX.Element }> = {
  danger: {
    role: 'alert',
    classes: 'border-brick bg-brick-tint',
    icon: <AlertIcon className="mt-px size-5 shrink-0 text-brick-text" />,
  },
  info: {
    role: 'status',
    classes: 'border-spruce bg-spruce-tint',
    icon: <InfoIcon className="mt-px size-5 shrink-0 text-spruce" />,
  },
};

/**
 * A message about a whole form or screen: colour, icon and words, never colour alone. `danger` is
 * announced assertively (`role="alert"`); `info` politely (`role="status"`). With `autoFocus` it
 * takes focus when it appears, so keyboard and screen-reader users land on the error. With
 * `onDismiss` it shows a dismiss button (a notice the person can close).
 */
export function Alert({
  tone,
  title,
  children,
  autoFocus = false,
  onDismiss,
  dismissLabel = 'Dismiss',
  className,
}: AlertProps) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (autoFocus) ref.current?.focus();
  }, [autoFocus]);
  const style = TONES[tone];
  return (
    <div
      ref={ref}
      role={style.role}
      tabIndex={autoFocus ? -1 : undefined}
      className={cn(
        'flex items-start gap-3 rounded-panel border-l-4 p-4',
        style.classes,
        className,
      )}
    >
      {style.icon}
      <div className="flex flex-1 flex-col gap-1">
        <p className="font-semibold text-ink">{title}</p>
        {children ? <div className="text-sm text-ink">{children}</div> : null}
      </div>
      {onDismiss ? (
        <button
          type="button"
          onClick={onDismiss}
          aria-label={dismissLabel}
          className="-my-2 -mr-2 inline-flex size-11 shrink-0 items-center justify-center rounded-control text-ink hover:bg-paper"
        >
          <CrossIcon className="size-5" />
        </button>
      ) : null}
    </div>
  );
}
