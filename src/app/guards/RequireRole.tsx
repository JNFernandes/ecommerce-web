import { Outlet } from 'react-router';
import { hasRole, useSession, type Role } from '@/shared/store/session';
import { NoAccessState } from '@/shared/ui/NoAccessState';

export interface RequireRoleProps {
  readonly role: Role;
}

/**
 * Layout route nested in `RequireSession` (research R9). Without `role` it renders the no-access
 * page in place of the outlet, so the guarded page (and its lazy chunk) never loads and makes no
 * requests. A UI convenience only: services enforce roles.
 */
export function RequireRole({ role }: RequireRoleProps) {
  const { profile } = useSession();
  if (hasRole(profile, role)) return <Outlet />;
  return (
    <>
      <title>You do not have access</title>
      <NoAccessState
        headingLevel={1}
        description="This page is for administrators. If you think you should have access, ask an administrator."
      />
    </>
  );
}
