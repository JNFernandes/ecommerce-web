import { Link } from 'react-router';
import { cn } from '@/shared/lib/cn';
import { ChevronLeftIcon, ChevronRightIcon } from './icons';

export interface PaginationProps {
  /** The current page, 1-based. */
  readonly page: number;
  readonly pageCount: number;
  /** The address of a page, e.g. the current view with `?page=N`. */
  readonly hrefFor: (page: number) => string;
  /** The navigation landmark's name. */
  readonly label?: string;
}

type Slot = number | 'gap';

/**
 * The page numbers to show: the first, the last, the current page and its two neighbours. A gap
 * of one page shows that page; a longer gap collapses to an ellipsis.
 */
function slotsFor(page: number, pageCount: number): Slot[] {
  const shown = [1, page - 1, page, page + 1, pageCount]
    .filter((n) => n >= 1 && n <= pageCount)
    .filter((n, index, all) => all.indexOf(n) === index)
    .sort((a, b) => a - b);
  const slots: Slot[] = [];
  let previous = 0;
  for (const n of shown) {
    if (n - previous === 2) slots.push(n - 1);
    else if (n - previous > 2) slots.push('gap');
    slots.push(n);
    previous = n;
  }
  return slots;
}

const linkBase =
  'inline-flex min-h-11 min-w-11 items-center justify-center gap-1 rounded-control px-3 text-sm font-semibold';

/**
 * Page links for a paged list: Previous and Next with visible words (omitted on the first and last
 * page), the current page marked with `aria-current="page"`, long ranges collapsed around it.
 * Renders nothing for a single page.
 */
export function Pagination({ page, pageCount, hrefFor, label = 'Pages' }: PaginationProps) {
  if (pageCount <= 1) return null;
  return (
    <nav aria-label={label}>
      <ul className="flex flex-wrap items-center gap-1">
        {page > 1 ? (
          <li>
            <Link
              to={hrefFor(page - 1)}
              className={cn(linkBase, 'text-spruce hover:bg-spruce-tint')}
            >
              <ChevronLeftIcon className="size-5" />
              Previous
            </Link>
          </li>
        ) : null}
        {slotsFor(page, pageCount).map((slot, index) =>
          slot === 'gap' ? (
            <li key={`gap-${String(index)}`} aria-hidden="true" className="px-2 text-ink-soft">
              …
            </li>
          ) : (
            <li key={slot}>
              <Link
                to={hrefFor(slot)}
                aria-label={`Page ${String(slot)}`}
                aria-current={slot === page ? 'page' : undefined}
                className={cn(
                  linkBase,
                  slot === page
                    ? 'bg-spruce text-paper'
                    : 'border border-line text-ink hover:bg-bone',
                )}
              >
                {slot}
              </Link>
            </li>
          ),
        )}
        {page < pageCount ? (
          <li>
            <Link
              to={hrefFor(page + 1)}
              className={cn(linkBase, 'text-spruce hover:bg-spruce-tint')}
            >
              Next
              <ChevronRightIcon className="size-5" />
            </Link>
          </li>
        ) : null}
      </ul>
    </nav>
  );
}
