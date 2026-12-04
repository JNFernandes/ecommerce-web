import { lazy, Suspense } from 'react';
import { PageSkeleton } from './PageSkeleton';

/**
 * Loaded by React only when rendered. A route-level `lazy` is fetched as soon as the path
 * matches, before `RequireRole` runs, and someone without the role must never load the admin
 * chunk (research R9 of US-01, R2 of US-07).
 */
const AdminLayout = lazy(async () => ({
  default: (await import('@/features/admin')).AdminLayout,
}));

/**
 * The `/admin` route element: the admin frame (sub-navigation + the child page's outlet) in its
 * own chunk, with the page skeleton meanwhile.
 */
export function AdminRoute() {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <AdminLayout />
    </Suspense>
  );
}
