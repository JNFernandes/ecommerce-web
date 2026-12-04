import { screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import type { OrderSummary } from '@/shared/api/services/orders';
import { formatAmount } from '@/shared/lib/money';
import { formatDate } from '@/shared/lib/time';
import { expectNoA11yViolations } from '@/shared/test/axe';
import { adminAllStatusRows, adminRow } from '@/shared/test/handlers/admin';
import { renderWithRouter } from '@/shared/test/render';
import { AdminOrdersTable } from './AdminOrdersTable';

function renderTable(rows: readonly OrderSummary[], focusOrderId: string | null = null) {
  return renderWithRouter(<AdminOrdersTable rows={rows} focusOrderId={focusOrderId} />);
}

const bodyRows = () => within(screen.getByRole('table')).getAllByRole('row').slice(1);

describe('AdminOrdersTable', () => {
  it('should_render_a_captioned_table_in_a_named_scroll_region', async () => {
    const { container } = renderTable(adminAllStatusRows);
    const region = screen.getByRole('region', { name: 'All orders table' });
    const table = within(region).getByRole('table', { name: 'All orders' });
    expect(
      within(table)
        .getAllByRole('columnheader')
        .map((th) => [th.textContent, th.getAttribute('scope')]),
    ).toEqual([
      ['Status', 'col'],
      ['Order', 'col'],
      ['Customer', 'col'],
      ['Placed', 'col'],
      ['Items', 'col'],
      ['Total', 'col'],
    ]);
    expect(bodyRows()).toHaveLength(3);
    await expectNoA11yViolations(container);
  });

  it('should_show_each_row_as_returned', () => {
    const row = adminRow(6, { totalAmount: 1234.5, items: [{ quantity: 2 }, { quantity: 3 }] });
    renderTable([row]);
    const [first] = bodyRows();
    if (!first) throw new Error('no row');
    const cells = within(first).getAllByRole('cell');
    expect(cells[0]).toHaveTextContent('Cancelled');
    expect(cells[2]).toHaveTextContent('C3000000');
    expect(within(cells[2] as HTMLElement).getByText(row.customerId)).toHaveClass('sr-only');
    expect(cells[3]).toHaveTextContent(formatDate(row.placedAt));
    expect(cells[4]).toHaveTextContent('5');
    expect(cells[5]).toHaveTextContent(formatAmount(1234.5));
    expect(cells[5]).toHaveClass('text-right', 'tabular-nums');
  });

  it('should_link_each_order_to_its_admin_page_with_the_short_and_full_id', () => {
    const row = adminRow(2);
    renderTable([row]);
    const link = screen.getByRole('link', { name: row.orderId });
    expect(link).toHaveAttribute('href', `/admin/orders/${row.orderId}`);
    expect(within(link).getByText('00000002')).toHaveAttribute('aria-hidden', 'true');
  });

  it('should_show_an_unknown_status_as_unknown', () => {
    renderTable([adminRow(1, { status: 'ON_HOLD' })]);
    expect(screen.getByText('Unknown')).toBeInTheDocument();
  });

  it('should_mark_missing_values_as_not_available', async () => {
    const { container } = renderTable([
      adminRow(1, { placedAt: null, items: null, totalAmount: null }),
    ]);
    expect(screen.getAllByText('not available')).toHaveLength(3);
    expect(screen.getAllByText('—')).toHaveLength(3);
    await expectNoA11yViolations(container);
  });

  it('should_focus_the_first_new_rows_link', () => {
    const rows = [adminRow(1), adminRow(2), adminRow(3)];
    renderTable(rows, adminRow(2).orderId);
    expect(screen.getByRole('link', { name: adminRow(2).orderId })).toHaveFocus();
  });

  it('should_have_no_button', () => {
    renderTable(adminAllStatusRows);
    expect(screen.queryByRole('button')).not.toBeInTheDocument();
  });
});
