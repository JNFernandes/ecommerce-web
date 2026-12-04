import type { ReactNode } from 'react';
import { cn } from '@/shared/lib/cn';

export interface TableScrollProps {
  /** The region's name, e.g. "All orders table". */
  readonly label: string;
  /** One `<table>`. */
  readonly children: ReactNode;
  readonly className?: string;
}

/**
 * A table wider than the viewport scrolls inside this region, never the page (principle VII,
 * specs/007-admin-area research R12). The region is named and focusable, so keyboard users can
 * scroll it with the arrow keys; focus shows the global spruce outline. It is positioned, so
 * visually hidden (absolutely positioned) text in far columns stays inside it.
 */
export function TableScroll({ label, children, className }: TableScrollProps) {
  return (
    <div
      role="region"
      aria-label={label}
      // eslint-disable-next-line jsx-a11y/no-noninteractive-tabindex -- a scrollable region must take keyboard focus so it can be scrolled without a pointer (WCAG 2.1.1, axe scrollable-region-focusable)
      tabIndex={0}
      className={cn(
        'relative max-w-full overflow-x-auto rounded-panel border border-line',
        className,
      )}
    >
      {children}
    </div>
  );
}
