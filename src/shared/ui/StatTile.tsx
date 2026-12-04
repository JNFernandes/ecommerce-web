import { Link } from 'react-router';
import { cn } from '@/shared/lib/cn';

export interface StatTileProps {
  /** What the number is, e.g. "Calls". */
  readonly label: string;
  /** The formatted value; `null` shows a dash read "not available". */
  readonly value: string | null;
  /** A short qualifier under the value, e.g. "today (UTC)". */
  readonly hint?: string;
  /** Makes a link under the value (44 px tall) to the details. */
  readonly href?: string;
  /** The link's words; "View details" by default. */
  readonly linkLabel?: string;
  readonly className?: string;
}

/**
 * One labelled figure (specs/007-admin-area research R12): a `<dt>` label and `<dd>` value inside
 * a `<dl>` the caller supplies, with tabular figures, an optional hint and an optional link. A
 * missing value is a dash, `aria-hidden`, read as "not available".
 */
export function StatTile({
  label,
  value,
  hint,
  href,
  linkLabel = 'View details',
  className,
}: StatTileProps) {
  return (
    <div
      className={cn(
        'flex min-w-0 flex-col gap-1 rounded-panel border border-line bg-paper p-4',
        className,
      )}
    >
      <dt className="text-sm text-ink-soft">{label}</dt>
      <dd className="text-2xl font-semibold break-words text-ink tabular-nums">
        {value === null ? (
          <>
            <span aria-hidden="true">—</span>
            <span className="sr-only">not available</span>
          </>
        ) : (
          value
        )}
      </dd>
      {hint ? <dd className="text-sm text-ink-soft">{hint}</dd> : null}
      {href ? (
        <dd>
          <Link
            to={href}
            className="inline-flex min-h-11 min-w-11 items-center text-sm font-semibold text-spruce underline-offset-2 hover:underline"
          >
            {linkLabel}
          </Link>
        </dd>
      ) : null}
    </div>
  );
}
