import type { ComponentProps, ReactNode } from 'react';
import { cn } from '@/shared/lib/cn';
import { controlClasses, Field } from './Field';

export interface TextFieldProps extends Omit<ComponentProps<'input'>, 'children'> {
  readonly label: ReactNode;
  readonly hint?: ReactNode;
  /** Validation message shown next to the field (on blur or submit, never per keystroke). */
  readonly error?: ReactNode;
}

/**
 * A labelled text input with an optional hint and an error (icon + text) linked through
 * `aria-describedby`. Accepts a `ref`, so React Hook Form's `register` works directly.
 */
export function TextField({ label, hint, error, id, className, ...input }: TextFieldProps) {
  return (
    <Field label={label} hint={hint} error={error} id={id} className={className}>
      {({ controlId, describedBy, invalid }) => (
        <input
          id={controlId}
          aria-describedby={describedBy}
          aria-invalid={invalid || undefined}
          className={cn(controlClasses)}
          {...input}
        />
      )}
    </Field>
  );
}
