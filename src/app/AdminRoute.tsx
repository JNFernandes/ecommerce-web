import { lazy, Suspense } from 'react';
import { PageSkeleton } from './PageSkeleton';

/**
 * Loaded by React only when rendered. A route-level `lazy` is fetched as soon as the path
 * matches, before `RequireRole` runs, and someone without the role must never load the admin
 * chunk (research R9).
 */
const AdminPage = lazy(async () => ({ default: (await import('@/features/admin')).AdminPage }));

/** The `/admin` route element: the admin page in its own chunk, with the page skeleton meanwhile. */
export function AdminRoute() {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <AdminPage />
    </Suspense>
  );
}
