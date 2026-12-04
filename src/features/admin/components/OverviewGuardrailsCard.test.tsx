import { act, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { expectNoA11yViolations } from '@/shared/test/axe';
import { usageTotalsFixture } from '@/shared/test/handlers/admin';
import { renderWithRouter } from '@/shared/test/render';
import type { OverviewUsage } from '../hooks/useAdminOverview';
import { OverviewGuardrailsCard } from './OverviewGuardrailsCard';

function usage(overrides: Partial<OverviewUsage> = {}): OverviewUsage {
  return {
    state: 'success',
    totals: { ...usageTotalsFixture, guardrailBlocks: 2 },
    failure: null,
    retry: vi.fn(),
    ...overrides,
  };
}

const tile = () => {
  const term = screen.getByRole('term');
  return `${term.textContent}: ${term.nextElementSibling?.textContent ?? ''}`;
};

afterEach(() => {
  vi.useRealTimers();
});

describe('OverviewGuardrailsCard', () => {
  it('should_show_today_guardrail_blocks', async () => {
    const { container } = renderWithRouter(<OverviewGuardrailsCard usage={usage()} />);
    expect(screen.getByRole('heading', { level: 2, name: 'Guardrails' })).toBeInTheDocument();
    expect(tile()).toBe('Guardrail blocks: 2');
    expect(screen.getByText('today (UTC)')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'View AI usage' })).toHaveAttribute(
      'href',
      '/admin/ai-usage',
    );
    await expectNoA11yViolations(container);
  });

  it('should_mark_missing_blocks_as_not_available', () => {
    renderWithRouter(<OverviewGuardrailsCard usage={usage({ totals: usageTotalsFixture })} />);
    expect(tile()).toBe('Guardrail blocks: —not available');
  });

  it('should_show_the_skeleton_only_after_300_ms', () => {
    vi.useFakeTimers();
    renderWithRouter(<OverviewGuardrailsCard usage={usage({ state: 'loading', totals: null })} />);
    expect(screen.queryByText('Loading usage')).not.toBeInTheDocument();
    act(() => {
      vi.advanceTimersByTime(300);
    });
    expect(screen.getByText('Loading usage')).toBeInTheDocument();
  });

  it('should_show_the_failure_with_retry', async () => {
    const retry = vi.fn();
    const { container } = renderWithRouter(
      <OverviewGuardrailsCard
        usage={usage({
          state: 'error',
          totals: null,
          failure: { kind: 'failed', requestId: 'req-fake-1' },
          retry,
        })}
      />,
    );
    expect(
      screen.getByText('Something went wrong loading this page. Try again.'),
    ).toBeInTheDocument();
    expect(screen.getByText('req-fake-1')).toBeInTheDocument();
    await userEvent.setup().click(screen.getByRole('button', { name: 'Try again' }));
    expect(retry).toHaveBeenCalledOnce();
    await expectNoA11yViolations(container);
  });

  it('should_show_no_access_when_forbidden', async () => {
    const { container } = renderWithRouter(
      <OverviewGuardrailsCard
        usage={usage({ state: 'forbidden', totals: null, failure: { kind: 'forbidden' } })}
      />,
    );
    expect(
      screen.getByRole('heading', { level: 2, name: 'You do not have access' }),
    ).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'View AI usage' })).not.toBeInTheDocument();
    await expectNoA11yViolations(container);
  });
});
