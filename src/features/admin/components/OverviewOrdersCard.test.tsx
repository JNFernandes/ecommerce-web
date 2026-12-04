import { act, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { expectNoA11yViolations } from '@/shared/test/axe';
import { renderWithRouter } from '@/shared/test/render';
import type { OverviewOrders } from '../hooks/useAdminOverview';
import { OverviewOrdersCard } from './OverviewOrdersCard';

const COUNTS = {
  pending: 4,
  confirmed: 12,
  cancelled: 3,
  other: 1,
  sampleSize: 20,
  totalCount: 132,
};

function orders(overrides: Partial<OverviewOrders> = {}): OverviewOrders {
  return { state: 'success', counts: COUNTS, failure: null, retry: vi.fn(), ...overrides };
}

/** Each pair of the `dl` as `term: value`. */
const pairs = () =>
  screen
    .getAllByRole('term')
    .map((term) => `${term.textContent}: ${term.nextElementSibling?.textContent ?? ''}`);

afterEach(() => {
  vi.useRealTimers();
});

describe('OverviewOrdersCard', () => {
  it('should_count_the_newest_orders_by_status_and_link_to_all_orders', async () => {
    const { container } = renderWithRouter(<OverviewOrdersCard orders={orders()} />);
    const card = screen.getByRole('region', { name: 'Orders' });
    expect(within(card).getByRole('heading', { level: 2, name: 'Orders' })).toBeInTheDocument();
    expect(pairs()).toEqual(['Pending: 4', 'Confirmed: 12', 'Cancelled: 3', 'Other: 1']);
    expect(screen.getByText('On the newest 20 orders · 132 orders in total')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'View all orders' })).toHaveAttribute(
      'href',
      '/admin/orders',
    );
    await expectNoA11yViolations(container);
  });

  it('should_show_the_skeleton_only_after_300_ms', () => {
    vi.useFakeTimers();
    renderWithRouter(<OverviewOrdersCard orders={orders({ state: 'loading', counts: null })} />);
    expect(screen.queryByText('Loading orders')).not.toBeInTheDocument();
    act(() => {
      vi.advanceTimersByTime(300);
    });
    expect(screen.getByText('Loading orders')).toBeInTheDocument();
  });

  it('should_say_there_are_no_orders_yet', async () => {
    const { container } = renderWithRouter(
      <OverviewOrdersCard orders={orders({ state: 'empty', counts: null })} />,
    );
    expect(
      screen.getByText('No orders yet. Orders placed by customers will appear here.'),
    ).toBeInTheDocument();
    expect(screen.queryByRole('term')).not.toBeInTheDocument();
    await expectNoA11yViolations(container);
  });

  it('should_show_the_failure_with_retry', async () => {
    const retry = vi.fn();
    const { container } = renderWithRouter(
      <OverviewOrdersCard
        orders={orders({ state: 'error', counts: null, failure: { kind: 'unavailable' }, retry })}
      />,
    );
    expect(
      screen.getByText('The admin data is unavailable right now. Try again shortly.'),
    ).toBeInTheDocument();
    await userEvent.setup().click(screen.getByRole('button', { name: 'Try again' }));
    expect(retry).toHaveBeenCalledOnce();
    await expectNoA11yViolations(container);
  });

  it('should_show_no_access_inside_the_card_when_forbidden', async () => {
    const { container } = renderWithRouter(
      <OverviewOrdersCard
        orders={orders({ state: 'forbidden', counts: null, failure: { kind: 'forbidden' } })}
      />,
    );
    expect(
      screen.getByRole('heading', { level: 2, name: 'You do not have access' }),
    ).toBeInTheDocument();
    expect(screen.queryByRole('term')).not.toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'View all orders' })).not.toBeInTheDocument();
    await expectNoA11yViolations(container);
  });
});
