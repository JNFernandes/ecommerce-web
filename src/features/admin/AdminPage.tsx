import { EmptyState } from '@/shared/ui/EmptyState';

/** `/admin`: placeholder for administrators until the admin stories land (contracts/ui.md). */
export function AdminPage() {
  return (
    <section className="flex flex-col gap-6">
      <title>Admin</title>
      <h1 tabIndex={-1} className="text-2xl font-semibold text-ink">
        Admin
      </h1>
      <EmptyState
        title="The admin area is on its way"
        description="Tools for managing the shop will appear here."
      />
    </section>
  );
}
