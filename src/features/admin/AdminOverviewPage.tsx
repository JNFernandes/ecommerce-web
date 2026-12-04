import { PageTitle } from '@/shared/ui/PageTitle';
import { OverviewAssistantCard } from './components/OverviewAssistantCard';
import { OverviewGuardrailsCard } from './components/OverviewGuardrailsCard';
import { OverviewOrdersCard } from './components/OverviewOrdersCard';
import { useAdminOverview } from './hooks/useAdminOverview';
import { OVERVIEW_HEADING, OVERVIEW_TITLE } from './lib/copy';

/**
 * `/admin`: the Overview (contracts/ui.md, research R13). Three cards (orders by status on the
 * newest page, today's assistant calls and cost, today's guardrail blocks), each with its own
 * states, so one failing never hides the others. One column below `md`. Read-only.
 */
export function AdminOverviewPage() {
  const { orders, usage } = useAdminOverview();
  return (
    <section className="flex min-w-0 flex-col gap-6">
      <PageTitle page={OVERVIEW_TITLE} />
      <h1 tabIndex={-1} className="text-2xl font-semibold text-ink">
        {OVERVIEW_HEADING}
      </h1>
      <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
        <OverviewOrdersCard orders={orders} />
        <OverviewAssistantCard usage={usage} />
        <OverviewGuardrailsCard usage={usage} />
      </div>
    </section>
  );
}
