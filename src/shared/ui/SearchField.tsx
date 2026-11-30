import type { ComponentProps, ReactNode } from 'react';
import { cn } from '@/shared/lib/cn';
import { controlClasses, Field } from './Field';
import { SearchIcon } from './icons';

export interface SearchFieldProps extends Omit<ComponentProps<'input'>, 'children' | 'type'> {
  readonly label: ReactNode;
  readonly hint?: ReactNode;
  /** Visually hide the label (it stays available to assistive technology), e.g. in a toolbar. */
  readonly hideLabel?: boolean;
}

/** A search input (`type="search"`) with a decorative magnifier and a label. */
export function SearchField({ label, hint, hideLabel, id, className, ...input }: SearchFieldProps) {
  return (
    <Field label={label} hint={hint} hideLabel={hideLabel} id={id} className={className}>
      {({ controlId, describedBy }) => (
        <div className="relative">
          <SearchIcon className="pointer-events-none absolute top-1/2 left-3 size-5 -translate-y-1/2 text-ink-soft" />
          <input
            id={controlId}
            type="search"
            aria-describedby={describedBy}
            className={cn(controlClasses, 'pl-10')}
            {...input}
          />
        </div>
      )}
    </Field>
  );
}
