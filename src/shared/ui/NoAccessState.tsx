import type { ReactNode } from 'react';
import { Link } from 'react-router';
import { cn } from '@/shared/lib/cn';
import { buttonBase, BUTTON_VARIANTS } from './buttonStyles';
import { LockIcon } from './icons';

export interface NoAccessStateProps {
  /** Defaults to "You do not have access". */
  readonly title?: string;
  /** Why, and who can help. */
  readonly description: ReactNode;
  /** Where "Go to the home page" leads; defaults to `/`. */
  readonly homeHref?: string;
  /** `1` when this state is the whole page (its heading then takes route focus). */
  readonly headingLevel?: 1 | 2;
  readonly className?: string;
}

/**
 * Shown when the person is signed in but may not see a page (a missing role, a `403`). Neutral in
 * tone: lock icon, title and words, never an error colour, because the person did nothing wrong.
 */
export function NoAccessState({
  title = 'You do not have access',
  description,
  homeHref = '/',
  headingLevel = 2,
  className,
}: NoAccessStateProps) {
  const Heading = headingLevel === 1 ? 'h1' : 'h2';
  return (
    <section
      className={cn(
        'flex max-w-prose flex-col items-start gap-4 rounded-panel border border-line bg-paper p-6',
        className,
      )}
    >
      <LockIcon className="size-6 text-ink-soft" />
      <Heading
        tabIndex={headingLevel === 1 ? -1 : undefined}
        className={cn('font-semibold text-ink', headingLevel === 1 ? 'text-2xl' : 'text-lg')}
      >
        {title}
      </Heading>
      <div className="text-base text-ink-soft">{description}</div>
      <Link to={homeHref} className={`${buttonBase} ${BUTTON_VARIANTS.neutral}`}>
        Go to the home page
      </Link>
    </section>
  );
}
