import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import type { UsageSummary } from '@/shared/api/services/aiUsage';
import { expectNoA11yViolations } from '@/shared/test/axe';
import { usageByDay, usageByModelFixture } from '@/shared/test/handlers/admin';
import { UsageChart } from './UsageChart';
import { UsageGroupsTable } from './UsageGroupsTable';

function renderWithTable(summary: UsageSummary) {
  return render(
    <>
      <UsageChart summary={summary} tableId="usage-groups" />
      <UsageGroupsTable summary={summary} tableId="usage-groups" />
    </>,
  );
}

describe('UsageChart', () => {
  it('should_chart_calls_per_day_and_point_to_the_table', async () => {
    const { container } = renderWithTable(usageByDay(7));
    const figure = screen.getByRole('figure', { name: 'Calls per day' });
    expect(figure).toHaveAttribute('aria-details', 'usage-groups');
    expect(
      screen.getByText(
        'Each bar is the number of assistant calls in that group. The same numbers are in the table below.',
      ),
    ).toBeInTheDocument();
    expect(container.querySelector('[data-chart]')).toHaveAttribute('aria-hidden', 'true');
    expect(container.querySelector('[data-chart]')).toHaveTextContent(/^DayCalls/);
    await expectNoA11yViolations(container);
  });

  it('should_name_the_axes_by_grouping', () => {
    const { container } = renderWithTable(usageByModelFixture);
    expect(screen.getByRole('figure', { name: 'Calls per model' })).toBeInTheDocument();
    expect(container.querySelector('[data-chart]')).toHaveTextContent(/^ModelCalls/);
    expect(container.querySelector('[data-chart]')).toHaveTextContent('No model answered');
  });

  it('should_chart_only_calls_never_the_cost', () => {
    const { container } = renderWithTable(usageByModelFixture);
    const chart = container.querySelector('[data-chart]');
    expect(chart).toHaveTextContent('42');
    expect(chart).not.toHaveTextContent('US$');
  });

  it('should_have_every_charted_number_in_the_table', () => {
    const summary = usageByDay(7);
    const { container } = renderWithTable(summary);
    const table = container.querySelector('table');
    for (const group of summary.groups) {
      const calls = String(group.calls);
      expect(container.querySelector('[data-chart]')).toHaveTextContent(calls);
      expect(
        Array.from(
          table?.querySelectorAll('tbody tr') ?? [],
          (row) => row.children[1]?.textContent,
        ),
      ).toContain(calls);
    }
  });
});
