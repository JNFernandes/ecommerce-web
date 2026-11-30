import { useEffect, useState, type ReactNode } from 'react';
import { cn } from '@/shared/lib/cn';

export interface SkeletonProps {
  /** Shape and size, e.g. `h-5 w-40`. */
  readonly className?: string;
}

/** One placeholder block shaped like the content it stands for. Decorative. */
export function Skeleton({ className }: SkeletonProps) {
  return (
    <span
      aria-hidden="true"
      className={cn('block rounded-control bg-line motion-safe:animate-pulse', className)}
    />
  );
}

export interface LoadingRegionProps {
  /** Announced to assistive technology, e.g. "Loading your orders". */
  readonly label: string;
  /** Skeletons shaped like the content. */
  readonly children: ReactNode;
  /** Nothing renders before this delay, so fast responses never flash (principle VII). */
  readonly delayMs?: number;
}

/**
 * The loading state of a screen or region: after `delayMs` (300 ms by default) it shows its
 * skeletons and politely announces `label`. Never a lone spinner.
 */
export function LoadingRegion({ label, children, delayMs = 300 }: LoadingRegionProps) {
  const [visible, setVisible] = useState(delayMs <= 0);
  useEffect(() => {
    if (delayMs <= 0) return undefined;
    const timer = setTimeout(() => {
      setVisible(true);
    }, delayMs);
    return () => {
      clearTimeout(timer);
    };
  }, [delayMs]);
  if (!visible) return null;
  return (
    <div role="status" aria-live="polite" className="flex flex-col gap-3">
      <span className="sr-only">{label}</span>
      {children}
    </div>
  );
}
