import type { ReactNode } from 'react';
import { Link, useNavigate } from 'react-router';
import { cn } from '@/shared/lib/cn';
import { useCanGoBack } from '@/shared/lib/useCanGoBack';
import { Button } from './Button';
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
  /**
   * Actions under the description (e.g. `<NoAccessActions />`). When given, they replace the
   * default "Go to the home page" link.
   */
  readonly actions?: ReactNode;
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
  actions,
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
      {actions ?? (
        <Link to={homeHref} className={`${buttonBase} ${BUTTON_VARIANTS.neutral}`}>
          Go to the home page
        </Link>
      )}
    </section>
  );
}

/**
 * The page-level way out of a no-access state (specs/008 contracts/ui.md): "Go to the shop"
 * (primary) and, only when the tab has an earlier page, "Go back".
 */
export function NoAccessActions() {
  const navigate = useNavigate();
  const canGoBack = useCanGoBack();
  return (
    <div className="flex flex-wrap gap-3">
      <Link to="/" className={`${buttonBase} ${BUTTON_VARIANTS.primary}`}>
        Go to the shop
      </Link>
      {canGoBack ? (
        <Button
          variant="neutral"
          onClick={() => {
            void navigate(-1);
          }}
        >
          Go back
        </Button>
      ) : null}
    </div>
  );
}
