import { useId, type ReactNode } from 'react';
import { cn } from '@/shared/lib/cn';
import { AlertIcon } from './icons';

/** Classes of every text-like control. Borders use `ink-soft` to keep 3:1 non-text contrast. */
export const controlClasses =
  'block min-h-11 w-full rounded-control border border-ink-soft bg-paper px-3 text-base text-ink placeholder:text-ink-soft aria-[invalid=true]:border-brick disabled:cursor-not-allowed disabled:border-line disabled:bg-bone';

export interface FieldIds {
  readonly controlId: string;
  readonly describedBy: string | undefined;
  readonly invalid: boolean;
}

interface FieldProps {
  readonly label: ReactNode;
  readonly hint?: ReactNode;
  readonly error?: ReactNode;
  readonly hideLabel?: boolean;
  readonly id?: string | undefined;
  readonly className?: string | undefined;
  readonly children: (ids: FieldIds) => ReactNode;
}

/**
 * Label, hint and error around a control, wired with `htmlFor` and `aria-describedby`. The error
 * shows an icon and text, never colour alone. Internal to the form primitives.
 */
export function Field({
  label,
  hint,
  error,
  hideLabel = false,
  id,
  className,
  children,
}: FieldProps) {
  const generated = useId();
  const controlId = id ?? generated;
  const hintId = `${controlId}-hint`;
  const errorId = `${controlId}-error`;
  const hasError = error !== undefined && error !== null && error !== false;
  const describedBy =
    [hint ? hintId : undefined, hasError ? errorId : undefined].filter(Boolean).join(' ') ||
    undefined;
  return (
    <div className={cn('flex flex-col gap-1', className)}>
      <label
        htmlFor={controlId}
        className={cn('text-sm font-semibold text-ink', hideLabel && 'sr-only')}
      >
        {label}
      </label>
      {hint ? (
        <p id={hintId} className="text-sm text-ink-soft">
          {hint}
        </p>
      ) : null}
      {children({ controlId, describedBy, invalid: hasError })}
      {hasError ? (
        <p id={errorId} className="flex items-start gap-1 text-sm font-medium text-brick-text">
          <AlertIcon className="mt-px size-4 shrink-0" />
          <span>{error}</span>
        </p>
      ) : null}
    </div>
  );
}
