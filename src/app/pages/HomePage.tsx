import { EmptyState } from '@/shared/ui/EmptyState';
import { BRAND } from '../brand';

/** Home placeholder until the catalog story lands. */
export function HomePage() {
  return (
    <section className="flex flex-col gap-6">
      <title>{BRAND}</title>
      <h1 tabIndex={-1} className="text-2xl font-semibold text-ink">
        Welcome
      </h1>
      <EmptyState
        title="The catalog is on its way"
        description="Products will appear here once the catalog is ready."
      />
    </section>
  );
}
