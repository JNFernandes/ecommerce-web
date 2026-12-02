import { cn } from '@/shared/lib/cn';

export interface UpdatingIndicatorProps {
  readonly className?: string;
}

/**
 * Shows that a screen is checking for changes: the visible word "Updating" with a dot that
 * pulses only when motion is allowed. Not a live region: the screen's status region announces the
 * changes themselves.
 */
export function UpdatingIndicator({ className }: UpdatingIndicatorProps) {
  return (
    <span className={cn('inline-flex items-center gap-2 text-sm text-ink-soft', className)}>
      <span aria-hidden="true" className="relative inline-flex size-2">
        <span className="absolute inline-flex size-full rounded-full bg-spruce opacity-60 motion-safe:animate-ping" />
        <span className="relative inline-flex size-2 rounded-full bg-spruce" />
      </span>
      Updating
    </span>
  );
}
