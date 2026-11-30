import type { ReactNode } from 'react';
import { cn } from '@/shared/lib/cn';
import { Button } from './Button';
import { AlertIcon } from './icons';

export interface ErrorStateProps {
  /** Plain words on what went wrong, e.g. "We couldn't load your orders". No apologies. */
  readonly title: string;
  /** How to fix it or what to try. Never a raw code. */
  readonly description: ReactNode;
  /** Offers a retry when sensible. */
  readonly onRetry?: () => void;
  readonly retryLabel?: string;
  /** Request id from the failed call, shown so people can quote it. */
  readonly requestId?: string | undefined;
  readonly headingLevel?: 2 | 3;
  readonly className?: string;
}

/** The error state of a screen or region (principle VII), with retry and request id. */
export function ErrorState({
  title,
  description,
  onRetry,
  retryLabel = 'Try again',
  requestId,
  headingLevel = 2,
  className,
}: ErrorStateProps) {
  const Heading = headingLevel === 2 ? 'h2' : 'h3';
  return (
    <section
      className={cn(
        'flex flex-col items-start gap-3 rounded-panel border border-brick bg-paper p-6',
        className,
      )}
    >
      <Heading className="flex items-center gap-2 text-lg font-semibold text-brick-text">
        <AlertIcon className="size-5 shrink-0" />
        {title}
      </Heading>
      <div className="max-w-prose text-base text-ink">{description}</div>
      {requestId ? (
        <p className="text-sm text-ink-soft">
          Reference: <code className="font-sans select-all">{requestId}</code>
        </p>
      ) : null}
      {onRetry ? (
        <Button variant="outline" onClick={onRetry}>
          {retryLabel}
        </Button>
      ) : null}
    </section>
  );
}
