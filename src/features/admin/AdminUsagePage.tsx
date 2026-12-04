import { USAGE_GROUPINGS } from '@/shared/api/services/aiUsage';
import { EmptyState } from '@/shared/ui/EmptyState';
import { NoAccessActions, NoAccessState } from '@/shared/ui/NoAccessState';
import { PageTitle } from '@/shared/ui/PageTitle';
import { LoadingRegion, Skeleton } from '@/shared/ui/Skeleton';
import { tabIdOf } from '@/shared/ui/tabIds';
import { Tabs } from '@/shared/ui/Tabs';
import { UpdatingIndicator } from '@/shared/ui/UpdatingIndicator';
import { AdminFailureState } from './components/AdminFailureState';
import { UsageChart } from './components/UsageChart';
import { UsageGroupsTable } from './components/UsageGroupsTable';
import { UsageRangeForm } from './components/UsageRangeForm';
import { UsageTiles } from './components/UsageTiles';
import { useUsageQuery } from './hooks/useUsageQuery';
import { useUsageSummary, type UseUsageSummaryResult } from './hooks/useUsageSummary';
import {
  GROUP_BY_LABEL,
  GROUPING_WORDS,
  LOADING_USAGE,
  NO_ACCESS_DESCRIPTION,
  NO_ACCESS_PAGE,
  NO_ACCESS_TITLE,
  USAGE_EMPTY_TITLE,
  USAGE_HEADING,
  USAGE_INTRO,
  USAGE_TITLE,
  usageEmptyDescription,
} from './lib/copy';
import { formatUtcDay } from './lib/usageFormat';

const PANEL_ID = 'admin-usage-panel';
const TABLE_ID = 'admin-usage-groups';

const GROUPING_TABS = USAGE_GROUPINGS.map((grouping) => ({
  id: grouping,
  label: GROUPING_WORDS[grouping],
}));

/**
 * `/admin/ai-usage` (contracts/ui.md "AI usage"): how much the assistant is used and what it costs
 * over a range of UTC days (the last 7 by default), as tiles from the totals, a chart of calls and
 * a table per group. Range and grouping live in the URL; while a change loads, the previous result
 * stays with "Updating". Read-only.
 */
export function AdminUsagePage() {
  const { query, selectGrouping, apply } = useUsageQuery();
  const usage = useUsageSummary(query);

  if (usage.state === 'forbidden') {
    return (
      <>
        <PageTitle page={NO_ACCESS_PAGE} />
        <NoAccessState
          headingLevel={1}
          title={NO_ACCESS_TITLE}
          description={NO_ACCESS_DESCRIPTION}
          actions={<NoAccessActions />}
        />
      </>
    );
  }

  return (
    <section className="flex min-w-0 flex-col gap-6">
      <PageTitle page={USAGE_TITLE} />
      <div className="flex flex-col gap-2">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h1 tabIndex={-1} className="text-2xl font-semibold text-ink">
            {USAGE_HEADING}
          </h1>
          {usage.isUpdating ? <UpdatingIndicator /> : null}
        </div>
        <p className="max-w-prose text-base text-ink-soft">{USAGE_INTRO}</p>
      </div>
      <p role="status" data-live="admin-usage" className="sr-only">
        {usage.announcement}
      </p>
      <UsageRangeForm
        applied={query}
        onApply={apply}
        refused={usage.failure?.kind === 'rangeRefused'}
      />
      <Tabs
        label={GROUP_BY_LABEL}
        tabs={GROUPING_TABS}
        selected={query.groupBy}
        onSelect={(id) => {
          selectGrouping(USAGE_GROUPINGS.find((grouping) => grouping === id) ?? 'day');
        }}
        panelId={PANEL_ID}
      />
      <div
        role="tabpanel"
        id={PANEL_ID}
        aria-labelledby={tabIdOf(PANEL_ID, query.groupBy)}
        aria-busy={usage.isUpdating}
        className="flex min-w-0 flex-col gap-6"
      >
        <Results usage={usage} />
      </div>
    </section>
  );
}

function Results({ usage }: { readonly usage: UseUsageSummaryResult }) {
  switch (usage.state) {
    case 'loading':
      return (
        <LoadingRegion label={LOADING_USAGE}>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {Array.from({ length: 9 }, (_, tile) => (
              <Skeleton key={tile} className="h-24 w-full rounded-panel" />
            ))}
          </div>
          <Skeleton className="h-48 w-full rounded-panel" />
        </LoadingRegion>
      );
    case 'error':
      // A refused range is explained under the form; the results region shows nothing new.
      return usage.failure && usage.failure.kind !== 'rangeRefused' ? (
        <AdminFailureState failure={usage.failure} onRetry={usage.retry} />
      ) : null;
    case 'empty':
      return usage.summary ? (
        <EmptyState
          title={USAGE_EMPTY_TITLE}
          description={usageEmptyDescription(
            formatUtcDay(usage.summary.from),
            formatUtcDay(usage.summary.to),
          )}
        />
      ) : null;
    case 'forbidden':
      return null;
    case 'success':
      return usage.summary ? (
        <>
          <UsageTiles totals={usage.summary.totals} />
          <UsageChart summary={usage.summary} tableId={TABLE_ID} />
          <UsageGroupsTable summary={usage.summary} tableId={TABLE_ID} />
        </>
      ) : null;
  }
}
