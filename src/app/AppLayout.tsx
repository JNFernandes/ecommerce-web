import { Outlet, useLocation, useNavigation } from 'react-router';
import { useSignOut } from '@/features/auth';
import { useNotificationBadge } from '@/features/notifications';
import { SIGN_IN_PATH } from '@/shared/api/unauthorized';
import { BRAND } from '@/shared/lib/brand';
import { initialsOf } from '@/shared/lib/initials';
import { useOnlineStatus } from '@/shared/lib/useOnlineStatus';
import { useCartCount } from '@/shared/store/cart';
import { hasRole, useSession, type SessionProfile } from '@/shared/store/session';
import { useUiStore } from '@/shared/store/ui';
import { AppHeader, type NavItem } from '@/shared/ui/AppHeader';
import { OfflineBanner } from '@/shared/ui/OfflineBanner';
import { PageShell } from '@/shared/ui/PageShell';
import { ToastRegion } from '@/shared/ui/Toast';
import { PageSkeleton } from './PageSkeleton';
import { useRouteFocus } from './useRouteFocus';

const SHOP: NavItem = { to: '/', label: 'Shop' };
const ORDERS: NavItem = { to: '/orders', label: 'Orders' };
const ADMIN: NavItem = { to: '/admin', label: 'Admin' };

/**
 * Primary navigation for who is signed in: Shop always, Orders when signed in, Admin for
 * administrators only (a UI convenience: services enforce roles).
 */
function navFor(profile: SessionProfile | null): readonly NavItem[] {
  if (!profile) return [SHOP];
  return hasRole(profile, 'ADMIN') ? [SHOP, ORDERS, ADMIN] : [SHOP, ORDERS];
}

/**
 * Layout of every page: header (with the in-memory cart's count and, signed in, the "Ask
 * assistant" link), the offline banner under it, main content and the toast region. While the next page's chunk
 * loads, the page skeleton replaces the content (after 300 ms); after each navigation, focus moves
 * to the new page's heading.
 */
export function AppLayout() {
  useRouteFocus();
  const navigation = useNavigation();
  const { pathname } = useLocation();
  // Only a different page shows the skeleton: search-param updates keep the page mounted (R14).
  const loading = navigation.state === 'loading' && navigation.location.pathname !== pathname;
  const { profile } = useSession();
  const { signOut } = useSignOut();
  const toasts = useUiStore((s) => s.toasts);
  const dismissToast = useUiStore((s) => s.dismissToast);
  const cartCount = useCartCount();
  const badge = useNotificationBadge();
  const online = useOnlineStatus();

  const account = profile
    ? {
        name: profile.name,
        initials: initialsOf(profile.name),
        onSignOut: signOut,
        notificationsHref: '/notifications',
        unreadNotifications: badge.count,
        notificationsAnnouncement: badge.announcement,
        assistantHref: '/assistant',
      }
    : null;

  return (
    <PageShell
      header={
        <>
          <AppHeader
            brand={BRAND}
            nav={navFor(profile)}
            signInHref={SIGN_IN_PATH}
            cart={{ href: '/cart', count: cartCount }}
            account={account}
          />
          <OfflineBanner offline={!online} />
        </>
      }
    >
      {loading ? <PageSkeleton /> : <Outlet />}
      <ToastRegion toasts={toasts} onDismiss={dismissToast} />
    </PageShell>
  );
}
