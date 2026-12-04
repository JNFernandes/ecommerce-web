import { render, screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import type { UsageSummary } from '@/shared/api/services/aiUsage';
import { expectNoA11yViolations } from '@/shared/test/axe';
import {
  FAKE_MODEL_ID,
  usageByDay,
  usageByKindFixture,
  usageByModelFixture,
} from '@/shared/test/handlers/admin';
import { formatUtcDay } from '../lib/usageFormat';
import { UsageGroupsTable } from './UsageGroupsTable';

function renderTable(summary: UsageSummary) {
  return render(<UsageGroupsTable summary={summary} tableId="usage-groups" />);
}

const headers = () => screen.getAllByRole('columnheader').map((th) => th.textContent);
const rowHeaders = () => screen.getAllByRole('rowheader').map((th) => th.textContent);

describe('UsageGroupsTable', () => {
  it('should_list_the_day_groups_in_the_service_order', async () => {
    const summary = usageByDay(7);
    const { container } = renderTable(summary);
    const region = screen.getByRole('region', { name: 'Usage by day table' });
    const table = within(region).getByRole('table', { name: 'Usage by day' });
    expect(table).toHaveAttribute('id', 'usage-groups');
    expect(headers()).toEqual([
      'Day',
      'Calls',
      'Input tokens',
      'Output tokens',
      'Estimated cost',
      'p50',
      'p95',
      'Error rate',
      'Fallback rate',
      'Guardrail blocks',
    ]);
    expect(rowHeaders()).toEqual(summary.groups.map((group) => formatUtcDay(group.key ?? '')));
    await expectNoA11yViolations(container);
  });

  it('should_never_re_sort_the_groups', () => {
    const summary = usageByDay(7);
    renderTable({ ...summary, groups: [...summary.groups].reverse() });
    expect(rowHeaders()[0]).toBe(formatUtcDay('2026-12-04'));
  });

  it('should_show_each_measure_and_the_cost_as_returned', () => {
    renderTable(usageByModelFixture);
    const [first] = within(screen.getByRole('table')).getAllByRole('row').slice(1);
    if (!first) throw new Error('no row');
    expect(Array.from(first.querySelectorAll('th, td'), (cell) => cell.textContent)).toEqual([
      FAKE_MODEL_ID,
      '42',
      '51,234',
      '8,120',
      'US$ 0.275142',
      '910 ms',
      '2,480 ms',
      '2.4%',
      '0.0%',
    ]);
  });

  it.each([
    ['model', usageByModelFixture],
    ['kind', usageByKindFixture],
  ] as const)('should_omit_guardrail_blocks_when_grouped_by_%s', (grouping, summary) => {
    renderTable(summary);
    expect(headers()).not.toContain('Guardrail blocks');
    expect(screen.getByRole('table', { name: `Usage by ${grouping}` })).toBeInTheDocument();
  });

  it('should_label_a_null_model_key_as_no_model_answered', async () => {
    const { container } = renderTable(usageByModelFixture);
    expect(rowHeaders()).toEqual([FAKE_MODEL_ID, 'No model answered']);
    expect(screen.getAllByText('not available').length).toBeGreaterThan(0);
    await expectNoA11yViolations(container);
  });

  it('should_name_the_kinds_and_show_an_unknown_kind_as_text', () => {
    renderTable(usageByKindFixture);
    expect(rowHeaders()).toEqual(['Chat', 'Triage', 'summarize-fake']);
  });

  it('should_show_the_keys_of_an_unknown_grouping_as_text', () => {
    renderTable({ ...usageByModelFixture, groupBy: 'region' });
    expect(headers()[0]).toBe('Group');
    expect(rowHeaders()).toEqual([FAKE_MODEL_ID, '—']);
  });

  it('should_let_long_model_ids_wrap', () => {
    renderTable(usageByModelFixture);
    expect(screen.getAllByRole('rowheader')[0]).toHaveClass('wrap-anywhere');
  });
});
