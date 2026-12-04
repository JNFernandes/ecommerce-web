import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { expectNoA11yViolations } from '@/shared/test/axe';
import { noUsageMeasures, usageTotalsFixture } from '@/shared/test/handlers/admin';
import { UsageTiles } from './UsageTiles';

/** Each tile as `label: value`. */
const tiles = () =>
  screen
    .getAllByRole('term')
    .map((term) => `${term.textContent}: ${term.nextElementSibling?.textContent ?? ''}`);

describe('UsageTiles', () => {
  it('should_show_nine_tiles_from_the_totals_in_order', async () => {
    const { container } = render(<UsageTiles totals={usageTotalsFixture} />);
    expect(tiles()).toEqual([
      'Calls: 45',
      'Input tokens: 51,234',
      'Output tokens: 8,120',
      'Estimated cost: US$ 0.275142',
      'Median latency (p50): 910 ms',
      '95th percentile latency (p95): 2,480 ms',
      'Error rate: 2.2%',
      'Fallback rate: 6.7%',
      'Guardrail blocks: —not available',
    ]);
    await expectNoA11yViolations(container);
  });

  it('should_show_the_cost_exactly_as_returned', () => {
    render(<UsageTiles totals={{ ...usageTotalsFixture, estimatedCostUsd: '12.000000' }} />);
    expect(screen.getByText('US$ 12.000000')).toBeInTheDocument();
  });

  it('should_mark_null_measures_as_not_available', async () => {
    const { container } = render(<UsageTiles totals={noUsageMeasures} />);
    expect(screen.getAllByText('not available')).toHaveLength(5);
    expect(screen.getByText('US$ 0.000000')).toBeInTheDocument();
    await expectNoA11yViolations(container);
  });

  it('should_stack_in_one_column_on_narrow_screens', () => {
    const { container } = render(<UsageTiles totals={usageTotalsFixture} />);
    expect(container.querySelector('dl')).toHaveClass('grid-cols-1');
  });
});
