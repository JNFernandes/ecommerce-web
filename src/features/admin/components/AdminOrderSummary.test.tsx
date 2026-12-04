import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import type { OrderDetail } from '@/shared/api/services/orders';
import { formatAmount } from '@/shared/lib/money';
import { formatDateTime } from '@/shared/lib/time';
import { expectNoA11yViolations } from '@/shared/test/axe';
import { cancelledDetail, confirmedDetail, pendingDetail } from '@/shared/test/handlers/orders';
import { AdminOrderSummary } from './AdminOrderSummary';

/** The summary as `term: value` pairs. */
function entries(): string[] {
  return screen
    .getAllByRole('term')
    .map((term) => `${term.textContent}: ${term.nextElementSibling?.textContent ?? ''}`);
}

describe('AdminOrderSummary', () => {
  it('should_list_a_confirmed_orders_facts', async () => {
    const { container } = render(<AdminOrderSummary order={confirmedDetail} />);
    expect(entries()).toEqual([
      'Status: Confirmed',
      `Customer: CUSTOMER${confirmedDetail.customerId}`,
      `Placed: ${formatDateTime(confirmedDetail.placedAt)}`,
      `Confirmed: ${formatDateTime(confirmedDetail.confirmedAt)}`,
      `Total: ${formatAmount(19.99)}`,
    ]);
    await expectNoA11yViolations(container);
  });

  it('should_show_the_cancelled_time_and_the_reason_as_text', () => {
    render(<AdminOrderSummary order={cancelledDetail} />);
    expect(entries()).toContain(`Cancelled: ${formatDateTime(cancelledDetail.cancelledAt)}`);
    expect(entries()).toContain('Cancellation reason: payment failed: card declined');
    expect(screen.getAllByRole('term').map((term) => term.textContent)).not.toContain('Confirmed');
  });

  it('should_show_neither_time_for_a_pending_order', () => {
    render(<AdminOrderSummary order={pendingDetail} />);
    const terms = screen.getAllByRole('term').map((term) => term.textContent);
    expect(terms).toEqual(['Status', 'Customer', 'Placed', 'Total']);
  });

  it('should_mark_missing_values_as_not_available', async () => {
    const order: OrderDetail = { ...pendingDetail, placedAt: null, totalAmount: null };
    const { container } = render(<AdminOrderSummary order={order} />);
    expect(screen.getAllByText('not available')).toHaveLength(2);
    await expectNoA11yViolations(container);
  });

  it('should_render_markup_in_the_reason_as_text', () => {
    render(<AdminOrderSummary order={{ ...cancelledDetail, cancellationReason: '<b>fake</b>' }} />);
    expect(screen.getByText('<b>fake</b>')).toBeInTheDocument();
  });

  it('should_have_no_button', () => {
    render(<AdminOrderSummary order={pendingDetail} />);
    expect(screen.queryByRole('button')).not.toBeInTheDocument();
  });
});
