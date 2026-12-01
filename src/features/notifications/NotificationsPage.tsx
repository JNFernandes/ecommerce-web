import { EmptyState } from '@/shared/ui/EmptyState';

/** `/notifications`: placeholder until the notifications story lands (contracts/ui.md). */
export function NotificationsPage() {
  return (
    <section className="flex flex-col gap-6">
      <title>Notifications</title>
      <h1 tabIndex={-1} className="text-2xl font-semibold text-ink">
        Notifications
      </h1>
      <EmptyState
        title="No notifications yet"
        description="Updates about your orders will show up here."
      />
    </section>
  );
}
