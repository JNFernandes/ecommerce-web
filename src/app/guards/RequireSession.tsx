import { Navigate, Outlet, useLocation } from 'react-router';
import { signInUrl } from '@/shared/api/unauthorized';
import { useSession } from '@/shared/store/session';

/**
 * Layout route for pages that need a session (research R9). Signed out → sign-in, carrying the
 * full current path (query and hash included) as `returnTo`; `replace`, so Back does not loop into
 * the guard. While a session is ending the current page stays until `endSession` has navigated.
 */
export function RequireSession() {
  const { status } = useSession();
  const { pathname, search, hash } = useLocation();
  if (status === 'signedOut') {
    return <Navigate replace to={signInUrl(`${pathname}${search}${hash}`)} />;
  }
  return <Outlet />;
}
