import { Outlet } from 'react-router';
import { SIGN_IN_PATH } from '@/shared/api/unauthorized';
import { useSession } from '@/shared/store/session';
import { useUiStore } from '@/shared/store/ui';
import { AppHeader, type NavItem } from '@/shared/ui/AppHeader';
import { PageShell } from '@/shared/ui/PageShell';
import { ToastRegion } from '@/shared/ui/Toast';
import { BRAND } from './brand';

const NAV: readonly NavItem[] = [{ to: '/', label: 'Home' }];

/** Layout of every page: header, main content and the toast region. */
export function AppLayout() {
  const { profile } = useSession();
  const assistantOpen = useUiStore((s) => s.assistantOpen);
  const setAssistantOpen = useUiStore((s) => s.setAssistantOpen);
  const toasts = useUiStore((s) => s.toasts);
  const dismissToast = useUiStore((s) => s.dismissToast);

  return (
    <PageShell
      header={
        <AppHeader
          brand={BRAND}
          nav={NAV}
          notificationsHref="/notifications"
          unreadNotifications={0}
          cartHref="/cart"
          cartCount={0}
          assistantOpen={assistantOpen}
          onAssistantClick={() => {
            setAssistantOpen(!assistantOpen);
          }}
          user={profile ? { label: 'Your account', initials: 'Me', href: '/account' } : null}
          signInHref={SIGN_IN_PATH}
        />
      }
    >
      <Outlet />
      <ToastRegion toasts={toasts} onDismiss={dismissToast} />
    </PageShell>
  );
}
