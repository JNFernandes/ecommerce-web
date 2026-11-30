import { useId, type ComponentProps, type ReactNode } from 'react';
import { cn } from '@/shared/lib/cn';

export interface CheckboxProps extends Omit<ComponentProps<'input'>, 'type' | 'children'> {
  readonly label: ReactNode;
  readonly hint?: ReactNode;
}

/** A native checkbox whose label makes the whole row a 44 px tall target. */
export function Checkbox({ label, hint, id, className, ...input }: CheckboxProps) {
  const generated = useId();
  const controlId = id ?? generated;
  const hintId = hint ? `${controlId}-hint` : undefined;
  return (
    <div className={cn('flex flex-col', className)}>
      <label
        htmlFor={controlId}
        className="inline-flex min-h-11 cursor-pointer items-center gap-3 text-base text-ink has-disabled:cursor-not-allowed has-disabled:text-ink-soft"
      >
        <input
          id={controlId}
          type="checkbox"
          aria-describedby={hintId}
          className="size-5 shrink-0 accent-spruce"
          {...input}
        />
        {label}
      </label>
      {hint ? (
        <p id={hintId} className="pl-8 text-sm text-ink-soft">
          {hint}
        </p>
      ) : null}
    </div>
  );
}
