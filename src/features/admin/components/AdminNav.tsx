import { NavLink } from 'react-router';
import { cn } from '@/shared/lib/cn';
import { ADMIN_NAV_LABEL, NAV_AI_USAGE, NAV_ORDERS, NAV_OVERVIEW } from '../lib/copy';

const LINKS = [
  { to: '/admin', label: NAV_OVERVIEW, end: true },
  // Not `end`: Orders stays current on `/admin/orders/:orderId`.
  { to: '/admin/orders', label: NAV_ORDERS, end: false },
  { to: '/admin/ai-usage', label: NAV_AI_USAGE, end: false },
] as const;

/**
 * The admin sub-navigation (research R15): Overview, Orders and AI usage. The current page's link
 * carries `aria-current="page"` and the spruce-tint selected style; links are 44 px tall and wrap
 * on narrow screens.
 */
export function AdminNav() {
  return (
    <nav aria-label={ADMIN_NAV_LABEL}>
      <ul className="flex flex-wrap gap-1 border-b border-line pb-2">
        {LINKS.map((link) => (
          <li key={link.to}>
            <NavLink
              to={link.to}
              end={link.end}
              className={({ isActive }) =>
                cn(
                  'inline-flex min-h-11 min-w-11 items-center rounded-control px-3 text-sm font-semibold',
                  isActive ? 'bg-spruce-tint text-spruce' : 'text-ink hover:bg-bone',
                )
              }
            >
              {link.label}
            </NavLink>
          </li>
        ))}
      </ul>
    </nav>
  );
}
