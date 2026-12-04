import { useState } from 'react';
import { Link, NavLink } from 'react-router';
import { cn } from '@/shared/lib/cn';
import { BADGE_MAX, badgeLabel } from '@/shared/lib/notifications';
import { AvatarMenu } from './AvatarMenu';
import { BellIcon, CartIcon, SparkIcon } from './icons';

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
  /** New notifications; `null` while unknown (loading, no customer, error): no badge. */
  readonly unreadNotifications: number | null;
  /** Polite announcement of arrivals ("1 new notification"), set by the badge on a rise only. */
  readonly notificationsAnnouncement?: string;
  /** Where the "Ask assistant" link goes (the assistant page). */
  readonly assistantHref: string;
}

/** The header's cart link: shown signed in and signed out. */
export interface HeaderCart {
  readonly href: string;
  /** Units in the cart. */
  readonly count: number;
}

export interface AppHeaderProps {
  /** Wordmark text; links home. */
  readonly brand: string;
  readonly nav: readonly NavItem[];
  /** Accessible name of the navigation landmark; unique when several headers are shown. */
  readonly navLabel?: string;
  readonly signInHref: string;
  /** The cart link and its unit count, shown to everyone. */
  readonly cart: HeaderCart;
  /** The signed-in account, or `null` when signed out: only wordmark, nav and "Sign in". */
  readonly account: HeaderAccount | null;
}

const iconButton =
  'relative inline-flex size-11 items-center justify-center rounded-control text-ink hover:bg-bone';

/** The cart badge shows numbers up to 99. */
const CART_MAX = 99;

function CountBadge({ count, max }: { readonly count: number | null; readonly max: number }) {
  if (count === null || count <= 0) return null;
  return (
    <span
      aria-hidden="true"
      className="absolute top-1 right-1 inline-flex min-w-5 items-center justify-center rounded-full bg-spruce px-1 text-xs font-semibold text-paper"
    >
      {count > max ? `${String(max)}+` : count}
    </span>
  );
}

function countLabel(noun: string, count: number, suffix: string): string {
  return count > 0 ? `${noun}, ${count} ${suffix}` : noun;
}

function cartLabel(count: number): string {
  return countLabel('Cart', count, count === 1 ? 'item' : 'items');
}

/**
 * A visually hidden polite status that stays silent on the first render and then announces the
 * cart count each time it changes ("Cart, 3 items", or "Cart is empty" at 0).
 */
function CartAnnouncement({ count }: { readonly count: number }) {
  const [announced, setAnnounced] = useState({ count, message: '' });
  if (announced.count !== count) {
    // Adjusting state while rendering: React re-renders at once, before anything is committed.
    setAnnounced({ count, message: count > 0 ? cartLabel(count) : 'Cart is empty' });
  }
  return (
    <span role="status" className="sr-only">
      {announced.message}
    </span>
  );
}

function CartLink({ cart }: { readonly cart: HeaderCart }) {
  return (
    <Link to={cart.href} className={iconButton} aria-label={cartLabel(cart.count)}>
      <CartIcon />
      <CountBadge count={cart.count} max={CART_MAX} />
    </Link>
  );
}

/**
 * The app header: wordmark, primary navigation (the current page carries `aria-current`) and the
 * cart link with its count, for everyone. Signed in, it adds notifications with a new-count badge
 * ("9+" above 9) and a polite announcement of arrivals,
 * the "Ask assistant" link (`aria-current="page"` on the assistant page) and the avatar menu; signed out, a "Sign in" link. Counts are part of each
 * control's accessible name, so the badge is never the only signal, and cart count changes are
 * announced politely.
 */
export function AppHeader({
  brand,
  nav,
  navLabel = 'Main',
  signInHref,
  cart,
  account,
}: AppHeaderProps) {
  return (
    <header className="border-b border-line bg-paper">
      <div className="mx-auto flex max-w-page flex-wrap items-center gap-x-6 gap-y-2 px-6 py-2">
        <Link
          to="/"
          className="inline-flex min-h-11 items-center rounded-control text-xl font-bold tracking-tight text-ink"
        >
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
                aria-label={badgeLabel(account.unreadNotifications)}
              >
                <BellIcon />
                <CountBadge count={account.unreadNotifications} max={BADGE_MAX} />
              </Link>
              <span role="status" className="sr-only">
                {account.notificationsAnnouncement ?? ''}
              </span>
              <NavLink
                to={account.assistantHref}
                className={({ isActive }) =>
                  cn(
                    'inline-flex min-h-11 min-w-11 items-center justify-center gap-2 rounded-control px-3 text-sm font-semibold',
                    isActive ? 'bg-spruce-tint text-spruce' : 'text-ink hover:bg-bone',
                  )
                }
              >
                <SparkIcon className="shrink-0" />
                {/* The word is visible from `sm`; below it stays the link's accessible name. */}
                <span className="sr-only sm:not-sr-only">Ask assistant</span>
              </NavLink>
              <CartLink cart={cart} />
              <div className="ml-1">
                <AvatarMenu
                  initials={account.initials}
                  name={account.name}
                  items={[{ label: 'Sign out', onSelect: account.onSignOut }]}
                />
              </div>
            </>
          ) : (
            <>
              <CartLink cart={cart} />
              <Link
                to={signInHref}
                className="inline-flex min-h-11 items-center rounded-control px-3 text-sm font-semibold text-spruce hover:bg-spruce-tint"
              >
                Sign in
              </Link>
            </>
          )}
        </div>
        <CartAnnouncement count={cart.count} />
      </div>
    </header>
  );
}
