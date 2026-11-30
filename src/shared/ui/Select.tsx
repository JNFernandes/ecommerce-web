import type { ComponentProps, ReactNode } from 'react';
import { cn } from '@/shared/lib/cn';
import { controlClasses, Field } from './Field';

export interface SelectProps extends ComponentProps<'select'> {
  readonly label: ReactNode;
  readonly hint?: ReactNode;
  readonly error?: ReactNode;
}

/** A labelled native `select` with hint and error; pass `<option>` elements as children. */
export function Select({ label, hint, error, id, className, children, ...select }: SelectProps) {
  return (
    <Field label={label} hint={hint} error={error} id={id} className={className}>
      {({ controlId, describedBy, invalid }) => (
        <select
          id={controlId}
          aria-describedby={describedBy}
          aria-invalid={invalid || undefined}
          className={cn(controlClasses, 'pr-8')}
          {...select}
        >
          {children}
        </select>
      )}
    </Field>
  );
}
