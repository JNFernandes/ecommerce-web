import { EmptyState } from '@/shared/ui/EmptyState';

/** `/orders`: placeholder until the orders story lands (contracts/ui.md). */
export function OrdersPage() {
  return (
    <section className="flex flex-col gap-6">
      <title>Your orders</title>
      <h1 tabIndex={-1} className="text-2xl font-semibold text-ink">
        Your orders
      </h1>
      <EmptyState
        title="No orders yet"
        description="Orders you place will show up here with their live status."
      />
    </section>
  );
}
