import { Navigate, Outlet, useSearchParams } from 'react-router';
import { useSession } from '@/shared/store/session';

export interface GuestOnlyProps {
  /** Turns the raw `returnTo` into a safe, known path (the app's `resolveReturnPath`). */
  readonly resolveReturnPath: (candidate: string | null) => string;
}

/**
 * Layout route for sign-in and register (research R9): someone already signed in goes straight to
 * where they were heading (`returnTo` if safe and known, else `/`), replacing the entry.
 */
export function GuestOnly({ resolveReturnPath }: GuestOnlyProps) {
  const { status } = useSession();
  const [params] = useSearchParams();
  if (status === 'active') {
    return <Navigate replace to={resolveReturnPath(params.get('returnTo'))} />;
  }
  return <Outlet />;
}
