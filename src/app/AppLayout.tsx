import { Outlet, useNavigation } from 'react-router';
import { useSignOut } from '@/features/auth';
import { SIGN_IN_PATH } from '@/shared/api/unauthorized';
import { initialsOf } from '@/shared/lib/initials';
import { hasRole, useSession, type SessionProfile } from '@/shared/store/session';
import { useUiStore } from '@/shared/store/ui';
import { AppHeader, type NavItem } from '@/shared/ui/AppHeader';
import { Dialog } from '@/shared/ui/Dialog';
import { PageShell } from '@/shared/ui/PageShell';
import { ToastRegion } from '@/shared/ui/Toast';
import { BRAND } from './brand';
import { PageSkeleton } from './PageSkeleton';
import { useRouteFocus } from './useRouteFocus';

const HOME: NavItem = { to: '/', label: 'Home' };
const ORDERS: NavItem = { to: '/orders', label: 'Orders' };
const ADMIN: NavItem = { to: '/admin', label: 'Admin' };

/**
 * Primary navigation for who is signed in: Home always, Orders when signed in, Admin for
 * administrators only (a UI convenience: services enforce roles).
 */
function navFor(profile: SessionProfile | null): readonly NavItem[] {
  if (!profile) return [HOME];
  return hasRole(profile, 'ADMIN') ? [HOME, ORDERS, ADMIN] : [HOME, ORDERS];
}

/**
 * Layout of every page: header, main content, the assistant placeholder and the toast region. While the next page's chunk
 * loads, the page skeleton replaces the content (after 300 ms); after each navigation, focus moves
 * to the new page's heading.
 */
export function AppLayout() {
  useRouteFocus();
  const loading = useNavigation().state === 'loading';
  const { profile } = useSession();
  const { signOut } = useSignOut();
  const assistantOpen = useUiStore((s) => s.assistantOpen);
  const setAssistantOpen = useUiStore((s) => s.setAssistantOpen);
  const toasts = useUiStore((s) => s.toasts);
  const dismissToast = useUiStore((s) => s.dismissToast);

  const account = profile
    ? {
        name: profile.name,
        initials: initialsOf(profile.name),
        onSignOut: signOut,
        notificationsHref: '/notifications',
        unreadNotifications: 0,
        cartHref: '/cart',
        cartCount: 0,
        assistantOpen,
        onAssistantClick: () => {
          setAssistantOpen(!assistantOpen);
        },
      }
    : null;

  return (
    <PageShell
      header={
        <AppHeader
          brand={BRAND}
          nav={navFor(profile)}
          signInHref={SIGN_IN_PATH}
          account={account}
        />
      }
    >
      {loading ? <PageSkeleton /> : <Outlet />}
      <Dialog
        open={account !== null && assistantOpen}
        onClose={() => {
          setAssistantOpen(false);
        }}
        title="The assistant isn't available yet"
        description="It will be added in a later version of the app."
      />
      <ToastRegion toasts={toasts} onDismiss={dismissToast} />
    </PageShell>
  );
}
