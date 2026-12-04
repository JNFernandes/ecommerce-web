import type { ReactNode } from 'react';
import { cn } from '@/shared/lib/cn';

export interface PageShellProps {
  /** Usually the `AppHeader`. */
  readonly header?: ReactNode;
  readonly children: ReactNode;
  readonly className?: string;
}

/**
 * The page frame: a skip link, the header and the `main` landmark, at most 1240 px wide with
 * 24 px gutters. The skip link moves focus to `main`; once focused it is a 44 px tall target
 * (`not-sr-only` resets padding, so the size is set on focus).
 */
export function PageShell({ header, children, className }: PageShellProps) {
  return (
    <div className="flex min-h-dvh flex-col">
      <a
        href="#main-content"
        className="sr-only z-50 rounded-control bg-paper font-semibold text-spruce focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:inline-flex focus:min-h-11 focus:items-center focus:px-4"
      >
        Skip to content
      </a>
      {header}
      <main
        id="main-content"
        tabIndex={-1}
        className={cn('mx-auto w-full max-w-page flex-1 px-6 py-8', className)}
      >
        {children}
      </main>
    </div>
  );
}
