import type { JSX } from 'react';
import { cn } from '@/shared/lib/cn';
import { formatDateTime, formatTime, isToday } from '@/shared/lib/time';
import { CheckIcon, CrossIcon, SquareIcon } from './icons';

export type RailState = 'done' | 'failed' | 'terminal' | 'pending';

export interface RailStep {
  readonly id: string;
  /** ISO 8601 time of the step, or `null` while it has not happened. */
  readonly at: string | null;
  readonly title: string;
  /** The service that reported the step, in plain words (e.g. "Payments"). */
  readonly source: string;
  readonly state: RailState;
}

const PendingMarker = () => (
  <span aria-hidden="true" className="relative inline-flex size-3">
    <span className="absolute inline-flex size-full rounded-full bg-amber-text opacity-60 motion-safe:animate-ping" />
    <span className="relative inline-flex size-3 rounded-full bg-amber-text" />
  </span>
);

const MARKERS: Record<RailState, { label: string; ring: string; icon: JSX.Element }> = {
  done: {
    label: 'Done',
    ring: 'border-spruce bg-spruce-tint text-spruce',
    icon: <CheckIcon className="size-4" />,
  },
  failed: {
    label: 'Failed',
    ring: 'border-brick bg-brick-tint text-brick-text',
    icon: <CrossIcon className="size-4" />,
  },
  terminal: {
    label: 'Final',
    ring: 'border-ink bg-paper text-ink',
    icon: <SquareIcon className="size-4" />,
  },
  pending: {
    label: 'Waiting',
    ring: 'border-amber-text bg-amber-tint text-amber-text',
    icon: <PendingMarker />,
  },
};

export interface OrderRailProps {
  readonly steps: readonly RailStep[];
  readonly label: string;
  readonly className?: string;
}

/**
 * The vertical timeline of an order: time (`HH:MM` today, date and time on other days), marker,
 * title and source service per step. Each marker pairs an icon with a word (screen readers get
 * the word), never colour alone.
 */
export function OrderRail({ steps, label, className }: OrderRailProps) {
  return (
    <ol aria-label={label} className={cn('flex flex-col', className)}>
      {steps.map((step, index) => {
        const marker = MARKERS[step.state];
        const isLast = index === steps.length - 1;
        return (
          <li key={step.id} className="grid grid-cols-[6.5rem_2rem_1fr] gap-x-3">
            <span className="pt-1 text-right text-sm text-ink-soft">
              {step.at ? (
                <time dateTime={step.at}>
                  {isToday(step.at) ? formatTime(step.at) : formatDateTime(step.at)}
                </time>
              ) : (
                '—'
              )}
            </span>
            <span className="flex flex-col items-center">
              <span
                className={cn(
                  'inline-flex size-8 shrink-0 items-center justify-center rounded-full border-2',
                  marker.ring,
                )}
              >
                {marker.icon}
              </span>
              {isLast ? null : <span aria-hidden="true" className="w-0.5 flex-1 bg-line-strong" />}
            </span>
            <span className={cn('flex flex-col pt-1', isLast ? 'pb-0' : 'pb-6')}>
              <span className="font-semibold text-ink">
                {step.title}
                <span className="sr-only">, {marker.label}</span>
              </span>
              <span className="text-sm text-ink-soft">{step.source}</span>
            </span>
          </li>
        );
      })}
    </ol>
  );
}
