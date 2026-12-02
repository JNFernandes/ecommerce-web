import { useId } from 'react';
import { cn } from '@/shared/lib/cn';
import { clampQuantity } from '@/shared/lib/quantity';
import { MinusIcon, PlusIcon } from './icons';

export interface QuantityStepperProps {
  readonly label: string;
  readonly value: number;
  readonly onChange: (value: number) => void;
  readonly min?: number;
  readonly max?: number;
  readonly disabled?: boolean;
  /** Ids of elements that describe the value (e.g. an "Only 3 left" badge), for `aria-describedby`. */
  readonly describedBy?: string | undefined;
  readonly className?: string;
}

const stepButton =
  'inline-flex size-11 items-center justify-center text-ink hover:bg-bone disabled:cursor-not-allowed disabled:text-line-strong disabled:hover:bg-transparent';

/**
 * A number input with decrease and increase buttons. Always reports a whole number within
 * `[min, max]`; the buttons disable at the bounds.
 */
export function QuantityStepper({
  label,
  value,
  onChange,
  min = 1,
  max = 99,
  disabled = false,
  describedBy,
  className,
}: QuantityStepperProps) {
  const id = useId();
  const set = (next: number) => {
    onChange(clampQuantity(next, min, max));
  };
  return (
    <div className={cn('flex flex-col gap-1', className)}>
      <label htmlFor={id} className="text-sm font-semibold text-ink">
        {label}
      </label>
      <div className="inline-flex w-fit items-center overflow-hidden rounded-control border border-ink-soft bg-paper">
        <button
          type="button"
          className={stepButton}
          onClick={() => {
            set(value - 1);
          }}
          disabled={disabled || value <= min}
          aria-label={`Decrease ${label.toLowerCase()}`}
          aria-controls={id}
        >
          <MinusIcon className="size-4" />
        </button>
        <input
          id={id}
          type="number"
          inputMode="numeric"
          min={min}
          max={max}
          step={1}
          value={value}
          disabled={disabled}
          aria-describedby={describedBy}
          onChange={(event) => {
            set(event.currentTarget.valueAsNumber);
          }}
          className="h-11 w-14 [appearance:textfield] border-x border-line bg-paper text-center text-base text-ink [&::-webkit-inner-spin-button]:appearance-none"
        />
        <button
          type="button"
          className={stepButton}
          onClick={() => {
            set(value + 1);
          }}
          disabled={disabled || value >= max}
          aria-label={`Increase ${label.toLowerCase()}`}
          aria-controls={id}
        >
          <PlusIcon className="size-4" />
        </button>
      </div>
    </div>
  );
}
