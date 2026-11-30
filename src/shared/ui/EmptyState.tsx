import type { ReactNode } from 'react';
import { cn } from '@/shared/lib/cn';

export interface EmptyStateProps {
  /** What the screen is for, e.g. "No orders yet". */
  readonly title: string;
  /** What to do next. */
  readonly description: ReactNode;
  /** The next action, usually a button or a link. */
  readonly action?: ReactNode;
  readonly headingLevel?: 2 | 3;
  readonly className?: string;
}

/** The empty state of a screen: what it is for and the next action (principle VII). */
export function EmptyState({
  title,
  description,
  action,
  headingLevel = 2,
  className,
}: EmptyStateProps) {
  const Heading = headingLevel === 2 ? 'h2' : 'h3';
  return (
    <section
      className={cn(
        'flex flex-col items-start gap-3 rounded-panel border border-line bg-paper p-6',
        className,
      )}
    >
      <Heading className="text-lg font-semibold text-ink">{title}</Heading>
      <div className="max-w-prose text-base text-ink-soft">{description}</div>
      {action ? <div className="mt-1">{action}</div> : null}
    </section>
  );
}
