import type { JSX } from 'react';
import { cn } from '@/shared/lib/cn';
import { CheckIcon, CrossIcon, InfoIcon } from './icons';

interface StatusStyle {
  readonly word: string;
  readonly classes: string;
  readonly icon: JSX.Element;
}

const PendingDot = () => (
  <span aria-hidden="true" className="relative inline-flex size-2.5">
    <span className="absolute inline-flex size-full rounded-full bg-amber-text opacity-60 motion-safe:animate-ping" />
    <span className="relative inline-flex size-2.5 rounded-full bg-amber-text" />
  </span>
);

const STYLES: Record<string, StatusStyle> = {
  PENDING: { word: 'Pending', classes: 'bg-amber-tint text-amber-text', icon: <PendingDot /> },
  CONFIRMED: {
    word: 'Confirmed',
    classes: 'bg-spruce-tint text-spruce',
    icon: <CheckIcon className="size-4" />,
  },
  CANCELLED: {
    word: 'Cancelled',
    classes: 'bg-brick-tint text-brick-text',
    icon: <CrossIcon className="size-4" />,
  },
};

const UNKNOWN: StatusStyle = {
  word: 'Unknown',
  classes: 'bg-bone text-ink-soft border border-line',
  icon: <InfoIcon className="size-4" />,
};

export interface StatusBadgeProps {
  /** An order status from the API. Unknown values render a neutral badge, never a crash. */
  readonly status: string;
  readonly className?: string;
}

/**
 * Order status as colour + icon + word (principle VI): pending (amber, a dot that pulses only
 * when motion is allowed), confirmed (spruce, check) and cancelled (brick, cross).
 */
export function StatusBadge({ status, className }: StatusBadgeProps) {
  const style = Object.hasOwn(STYLES, status) ? (STYLES[status] ?? UNKNOWN) : UNKNOWN;
  return (
    <span
      className={cn(
        'inline-flex min-h-7 items-center gap-1.5 rounded-full px-2.5 text-sm font-semibold',
        style.classes,
        className,
      )}
    >
      {style.icon}
      {style.word}
    </span>
  );
}
