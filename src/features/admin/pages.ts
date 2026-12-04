/**
 * Lazy admin pages: one chunk, loaded only for administrators. Imported only through `React.lazy`
 * in `src/app/AdminPageRoute.tsx` (never a route-level `lazy`, research R2).
 */
export { AdminOverviewPage } from './AdminOverviewPage';
export { AdminOrdersPage } from './AdminOrdersPage';
export { AdminOrderPage } from './AdminOrderPage';
export { AdminUsagePage } from './AdminUsagePage';
