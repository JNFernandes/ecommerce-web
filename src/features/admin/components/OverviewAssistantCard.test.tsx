import { act, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { expectNoA11yViolations } from '@/shared/test/axe';
import { noUsageMeasures, usageTotalsFixture } from '@/shared/test/handlers/admin';
import { renderWithRouter } from '@/shared/test/render';
import type { OverviewUsage } from '../hooks/useAdminOverview';
import { OverviewAssistantCard } from './OverviewAssistantCard';

function usage(overrides: Partial<OverviewUsage> = {}): OverviewUsage {
  return {
    state: 'success',
    totals: usageTotalsFixture,
    failure: null,
    retry: vi.fn(),
    ...overrides,
  };
}

const tiles = () =>
  screen
    .getAllByRole('term')
    .map((term) => `${term.textContent}: ${term.nextElementSibling?.textContent ?? ''}`);

afterEach(() => {
  vi.useRealTimers();
});

describe('OverviewAssistantCard', () => {
  it('should_show_today_calls_and_the_cost_exactly_as_returned', async () => {
    const { container } = renderWithRouter(<OverviewAssistantCard usage={usage()} />);
    expect(screen.getByRole('heading', { level: 2, name: 'Assistant' })).toBeInTheDocument();
    expect(tiles()).toEqual(['Calls: 45', 'Estimated cost: US$ 0.275142']);
    expect(screen.getAllByText('today (UTC)')).toHaveLength(2);
    expect(screen.getByRole('link', { name: 'View AI usage' })).toHaveAttribute(
      'href',
      '/admin/ai-usage',
    );
    await expectNoA11yViolations(container);
  });

  it('should_show_zero_calls_as_a_value', () => {
    renderWithRouter(<OverviewAssistantCard usage={usage({ totals: noUsageMeasures })} />);
    expect(tiles()).toEqual(['Calls: 0', 'Estimated cost: US$ 0.000000']);
  });

  it('should_show_the_skeleton_only_after_300_ms', () => {
    vi.useFakeTimers();
    renderWithRouter(<OverviewAssistantCard usage={usage({ state: 'loading', totals: null })} />);
    expect(screen.queryByText('Loading usage')).not.toBeInTheDocument();
    act(() => {
      vi.advanceTimersByTime(300);
    });
    expect(screen.getByText('Loading usage')).toBeInTheDocument();
  });

  it('should_show_the_failure_with_retry', async () => {
    const retry = vi.fn();
    const { container } = renderWithRouter(
      <OverviewAssistantCard
        usage={usage({ state: 'error', totals: null, failure: { kind: 'offline' }, retry })}
      />,
    );
    expect(
      screen.getByText("We couldn't reach the shop. Check your connection and try again."),
    ).toBeInTheDocument();
    await userEvent.setup().click(screen.getByRole('button', { name: 'Try again' }));
    expect(retry).toHaveBeenCalledOnce();
    await expectNoA11yViolations(container);
  });

  it('should_show_no_access_when_forbidden', async () => {
    const { container } = renderWithRouter(
      <OverviewAssistantCard
        usage={usage({ state: 'forbidden', totals: null, failure: { kind: 'forbidden' } })}
      />,
    );
    expect(
      screen.getByRole('heading', { level: 2, name: 'You do not have access' }),
    ).toBeInTheDocument();
    expect(screen.queryByRole('term')).not.toBeInTheDocument();
    await expectNoA11yViolations(container);
  });
});
