import { Outlet } from 'react-router';
import { AdminNav } from './components/AdminNav';

/**
 * The frame of every admin page (contracts/ui.md "Shared frame"): the sub-navigation, then the
 * page. It has no heading of its own: each page owns its `h1`, which takes route focus.
 */
export function AdminLayout() {
  return (
    <div className="flex flex-col gap-6">
      <AdminNav />
      <Outlet />
    </div>
  );
}
