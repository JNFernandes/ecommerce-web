import type { JSX } from 'react';
import { cn } from '@/shared/lib/cn';
import type { StockState } from '@/shared/lib/stock';
import { AlertIcon, CheckIcon, CrossIcon, InfoIcon } from './icons';

interface StockStyle {
  readonly word: string;
  readonly classes: string;
  readonly icon: JSX.Element;
}

function styleOf(state: StockState): StockStyle {
  switch (state.kind) {
    case 'inStock':
      return {
        word: 'In stock',
        classes: 'bg-spruce-tint text-spruce',
        icon: <CheckIcon className="size-4" />,
      };
    case 'low':
      return {
        word: `Only ${String(state.count)} left`,
        classes: 'bg-amber-tint text-amber-text',
        icon: <AlertIcon className="size-4" />,
      };
    case 'soldOut':
      return {
        word: 'Sold out',
        classes: 'bg-bone text-ink-soft border border-line',
        icon: <CrossIcon className="size-4" />,
      };
    case 'gone':
      return {
        word: 'No longer available',
        classes: 'bg-bone text-ink-soft border border-line',
        icon: <CrossIcon className="size-4" />,
      };
    case 'unknown':
      return {
        word: 'Availability unknown',
        classes: 'bg-bone text-ink-soft border border-line',
        icon: <InfoIcon className="size-4" />,
      };
  }
}

export interface StockBadgeProps {
  readonly state: StockState;
  readonly className?: string;
}

/**
 * A product's availability as colour + icon + word (principle VI): in stock (spruce, check), low
 * (amber, alert, "Only N left"), sold out and no longer available (neutral, cross), and unknown
 * (neutral, info). Same size
 * as `StatusBadge`.
 */
export function StockBadge({ state, className }: StockBadgeProps) {
  const style = styleOf(state);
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
