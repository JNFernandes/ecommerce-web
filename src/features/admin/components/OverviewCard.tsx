import { useId, type ReactNode } from 'react';
import { Link } from 'react-router';
import { NoAccessState } from '@/shared/ui/NoAccessState';
import { LoadingRegion, Skeleton } from '@/shared/ui/Skeleton';
import { NO_ACCESS_DESCRIPTION, NO_ACCESS_TITLE } from '../lib/copy';
import type { AdminFailure, AdminView } from '../lib/failure';
import { AdminFailureState } from './AdminFailureState';

export interface OverviewCardProps {
  readonly heading: string;
  readonly state: AdminView | 'empty';
  readonly failure: AdminFailure | null;
  readonly onRetry: () => void;
  /** Announced while loading (after 300 ms). */
  readonly loadingLabel: string;
  /** Where the card leads, and the link's words. */
  readonly link: { readonly to: string; readonly label: string };
  /** The `empty` state's words (only the orders card has one). */
  readonly empty?: ReactNode;
  /** The `success` content. */
  readonly children: ReactNode;
}

const LINK_CLASSES =
  'inline-flex min-h-11 min-w-11 items-center self-start text-sm font-semibold text-spruce underline-offset-2 hover:underline';

/**
 * One Overview card (contracts/ui.md "Overview"): an `h2`, its own loading, empty, error and
 * no-access states, and a link to the full page. A failure here never affects the other cards.
 */
export function OverviewCard({
  heading,
  state,
  failure,
  onRetry,
  loadingLabel,
  link,
  empty,
  children,
}: OverviewCardProps) {
  const headingId = useId();
  let body: ReactNode;
  switch (state) {
    case 'loading':
      body = (
        <LoadingRegion label={loadingLabel}>
          <Skeleton className="h-24 w-full rounded-panel" />
        </LoadingRegion>
      );
      break;
    case 'error':
      body = failure ? (
        <AdminFailureState failure={failure} onRetry={onRetry} headingLevel={3} />
      ) : null;
      break;
    case 'forbidden':
      body = (
        <NoAccessState
          headingLevel={2}
          title={NO_ACCESS_TITLE}
          description={NO_ACCESS_DESCRIPTION}
        />
      );
      break;
    case 'empty':
      body = <p className="text-base text-ink-soft">{empty}</p>;
      break;
    case 'success':
      body = children;
      break;
  }
  return (
    <section
      aria-labelledby={headingId}
      className="flex min-w-0 flex-col gap-4 rounded-panel border border-line bg-paper p-4"
    >
      <h2 id={headingId} className="text-lg font-semibold text-ink">
        {heading}
      </h2>
      {body}
      {state === 'forbidden' ? null : (
        <Link to={link.to} className={LINK_CLASSES}>
          {link.label}
        </Link>
      )}
    </section>
  );
}
