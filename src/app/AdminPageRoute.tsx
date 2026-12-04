import { lazy, Suspense } from 'react';
import { PageSkeleton } from './PageSkeleton';

/**
 * One `React.lazy` per admin page, all from `@/features/admin/pages` (one chunk). Never use a
 * route-level `lazy` for an admin route: it is fetched as soon as the path matches, before
 * `RequireRole` renders, so a customer would load the admin chunk (research R2).
 */
const PAGES = {
  overview: lazy(async () => ({
    default: (await import('@/features/admin/pages')).AdminOverviewPage,
  })),
  orders: lazy(async () => ({ default: (await import('@/features/admin/pages')).AdminOrdersPage })),
  order: lazy(async () => ({ default: (await import('@/features/admin/pages')).AdminOrderPage })),
  usage: lazy(async () => ({ default: (await import('@/features/admin/pages')).AdminUsagePage })),
} as const;

export interface AdminPageRouteProps {
  readonly page: keyof typeof PAGES;
}

/** The element of an admin child route: its page, with the page skeleton while it loads. */
export function AdminPageRoute({ page }: AdminPageRouteProps) {
  const Page = PAGES[page];
  return (
    <Suspense fallback={<PageSkeleton />}>
      <Page />
    </Suspense>
  );
}
