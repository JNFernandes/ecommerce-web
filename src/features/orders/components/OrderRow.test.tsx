import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createMemoryRouter, RouterProvider, useLocation } from 'react-router';
import { describe, expect, it } from 'vitest';
import { formatAmount } from '@/shared/lib/money';
import { formatDate } from '@/shared/lib/time';
import { expectNoA11yViolations } from '@/shared/test/axe';
import {
  cancelledSummary,
  orderIds,
  pendingSummary,
  confirmedSummary,
  type OrderSummaryFixture,
} from '@/shared/test/handlers/orders';
import type { OrdersTab } from '../lib/tabs';
import { OrderRow } from './OrderRow';

function LocationState() {
  const location = useLocation();
  return <p>State: {JSON.stringify(location.state)}</p>;
}

function renderRow(order: OrderSummaryFixture, fromTab: OrdersTab = 'all') {
  const router = createMemoryRouter(
    [
      {
        path: '/orders',
        element: (
          <ul>
            <OrderRow order={order} fromTab={fromTab} />
          </ul>
        ),
      },
      { path: '/orders/:orderId', element: <LocationState /> },
    ],
    { initialEntries: ['/orders'] },
  );
  return { ...render(<RouterProvider router={router} />), router };
}

describe('OrderRow', () => {
  it('should_be_one_link_named_with_the_whole_row', async () => {
    const { container } = renderRow(pendingSummary);
    const link = screen.getByRole('link', {
      name: `Order AAAAAAAA, Pending, placed ${formatDate(pendingSummary.placedAt)}, 2 items, total ${formatAmount(39.98)}`,
    });
    expect(link).toHaveAttribute('href', `/orders/${orderIds.pending}`);
    expect(screen.getAllByRole('link')).toHaveLength(1);
    expect(link).toHaveTextContent('Order AAAAAAAA');
    expect(link).toHaveTextContent(`Placed ${formatDate(pendingSummary.placedAt)}`);
    expect(link).toHaveTextContent(`Total ${formatAmount(39.98)}`);
    expect(link).toHaveClass('min-h-11');
    expect(container.querySelector('time')).toHaveAttribute('datetime', pendingSummary.placedAt);
    await expectNoA11yViolations(container);
  });

  it('should_say_1_item_in_the_singular', () => {
    renderRow(confirmedSummary);
    expect(screen.getByRole('link')).toHaveTextContent('1 item');
    expect(screen.getByRole('link')).not.toHaveTextContent('1 items');
  });

  it('should_count_units_across_lines', () => {
    renderRow(cancelledSummary);
    expect(screen.getByRole('link')).toHaveTextContent('3 items');
  });

  it('should_say_not_available_yet_when_the_placement_is_not_filled_in', async () => {
    const { container } = renderRow({
      ...pendingSummary,
      placedAt: null,
      totalAmount: null,
      items: null,
    });
    const link = screen.getByRole('link', {
      name: 'Order AAAAAAAA, Pending, not available yet',
    });
    expect(link).toHaveTextContent('Not available yet');
    expect(link).not.toHaveTextContent('Total');
    expect(container.querySelector('time')).toBeNull();
    await expectNoA11yViolations(container);
  });

  it('should_show_an_unknown_status_with_the_neutral_badge', () => {
    renderRow({ ...confirmedSummary, status: 'ON_HOLD' });
    expect(screen.getByRole('link', { name: /^Order BBBBBBBB, Unknown,/ })).toHaveTextContent(
      'Unknown',
    );
  });

  it('should_pass_the_tab_it_was_opened_from_in_the_navigation_state', async () => {
    renderRow(pendingSummary, 'cancelled');
    await userEvent.click(screen.getByRole('link'));
    expect(await screen.findByText('State: {"fromTab":"cancelled"}')).toBeInTheDocument();
  });

  it('should_encode_the_order_id_in_the_link', () => {
    renderRow({ ...pendingSummary, orderId: 'a/b?c' });
    expect(screen.getByRole('link')).toHaveAttribute('href', '/orders/a%2Fb%3Fc');
  });
});
