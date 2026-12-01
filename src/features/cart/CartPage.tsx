import { EmptyState } from '@/shared/ui/EmptyState';

/** `/cart`: placeholder until the cart story lands (contracts/ui.md). */
export function CartPage() {
  return (
    <section className="flex flex-col gap-6">
      <title>Your cart</title>
      <h1 tabIndex={-1} className="text-2xl font-semibold text-ink">
        Your cart
      </h1>
      <EmptyState title="Your cart is empty" description="Products you add will show up here." />
    </section>
  );
}
