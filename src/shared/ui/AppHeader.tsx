import { Link, NavLink } from 'react-router';
import { cn } from '@/shared/lib/cn';
import { AvatarMenu } from './AvatarMenu';
import { BellIcon, CartIcon, ChatIcon } from './icons';

export interface NavItem {
  readonly to: string;
  readonly label: string;
}

/** The signed-in person and the controls only they see (contracts/ui.md). */
export interface HeaderAccount {
  /** Display name; names the avatar menu. */
  readonly name: string;
  readonly initials: string;
  readonly onSignOut: () => void;
  readonly notificationsHref: string;
  readonly unreadNotifications: number;
  readonly cartHref: string;
  readonly cartCount: number;
  readonly assistantOpen: boolean;
  readonly onAssistantClick: () => void;
}

export interface AppHeaderProps {
  /** Wordmark text; links home. */
  readonly brand: string;
  readonly nav: readonly NavItem[];
  /** Accessible name of the navigation landmark; unique when several headers are shown. */
  readonly navLabel?: string;
  readonly signInHref: string;
  /** The signed-in account, or `null` when signed out: only wordmark, nav and "Sign in". */
  readonly account: HeaderAccount | null;
}

const iconButton =
  'relative inline-flex size-11 items-center justify-center rounded-control text-ink hover:bg-bone';

function CountBadge({ count }: { readonly count: number }) {
  if (count <= 0) return null;
  return (
    <span
      aria-hidden="true"
      className="absolute top-1 right-1 inline-flex min-w-5 items-center justify-center rounded-full bg-spruce px-1 text-xs font-semibold text-paper"
    >
      {count > 99 ? '99+' : count}
    </span>
  );
}

function countLabel(noun: string, count: number, suffix: string): string {
  return count > 0 ? `${noun}, ${count} ${suffix}` : noun;
}

/**
 * The app header: wordmark and primary navigation (the current page carries `aria-current`).
 * Signed in, it adds notifications with an unread badge, the assistant toggle, the cart count and
 * the avatar menu; signed out, only a "Sign in" link. Counts are part of each control's accessible
 * name, so the badge is never the only signal.
 */
export function AppHeader({ brand, nav, navLabel = 'Main', signInHref, account }: AppHeaderProps) {
  return (
    <header className="border-b border-line bg-paper">
      <div className="mx-auto flex max-w-page flex-wrap items-center gap-x-6 gap-y-2 px-6 py-2">
        <Link to="/" className="rounded-control text-xl font-bold tracking-tight text-ink">
          {brand}
        </Link>
        <nav aria-label={navLabel} className="order-last w-full sm:order-none sm:w-auto sm:flex-1">
          <ul className="flex flex-wrap gap-1">
            {nav.map((item) => (
              <li key={item.to}>
                <NavLink
                  to={item.to}
                  end={item.to === '/'}
                  className={({ isActive }) =>
                    cn(
                      'inline-flex min-h-11 items-center rounded-control px-3 text-sm font-semibold',
                      isActive ? 'bg-spruce-tint text-spruce' : 'text-ink hover:bg-bone',
                    )
                  }
                >
                  {item.label}
                </NavLink>
              </li>
            ))}
          </ul>
        </nav>
        <div className="ml-auto flex items-center gap-1">
          {account ? (
            <>
              <Link
                to={account.notificationsHref}
                className={iconButton}
                aria-label={countLabel('Notifications', account.unreadNotifications, 'unread')}
              >
                <BellIcon />
                <CountBadge count={account.unreadNotifications} />
              </Link>
              <button
                type="button"
                className={cn(iconButton, account.assistantOpen && 'bg-spruce-tint text-spruce')}
                aria-label="Assistant"
                aria-expanded={account.assistantOpen}
                onClick={account.onAssistantClick}
              >
                <ChatIcon />
              </button>
              <Link
                to={account.cartHref}
                className={iconButton}
                aria-label={countLabel(
                  'Cart',
                  account.cartCount,
                  account.cartCount === 1 ? 'item' : 'items',
                )}
              >
                <CartIcon />
                <CountBadge count={account.cartCount} />
              </Link>
              <div className="ml-1">
                <AvatarMenu
                  initials={account.initials}
                  name={account.name}
                  items={[{ label: 'Sign out', onSelect: account.onSignOut }]}
                />
              </div>
            </>
          ) : (
            <Link
              to={signInHref}
              className="inline-flex min-h-11 items-center rounded-control px-3 text-sm font-semibold text-spruce hover:bg-spruce-tint"
            >
              Sign in
            </Link>
          )}
        </div>
      </div>
    </header>
  );
}
