import { render, screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { formatAmount } from '@/shared/lib/money';
import { expectNoA11yViolations } from '@/shared/test/axe';
import { cancelledDetail } from '@/shared/test/handlers/orders';
import { AdminOrderItemsTable } from './AdminOrderItemsTable';

const rowTexts = () =>
  within(screen.getByRole('table'))
    .getAllByRole('row')
    .map((row) => Array.from(row.querySelectorAll('th, td'), (cell) => cell.textContent));

describe('AdminOrderItemsTable', () => {
  it('should_list_the_items_and_the_returned_total', async () => {
    const { container } = render(
      <AdminOrderItemsTable items={cancelledDetail.items} totalAmount={328} />,
    );
    const region = screen.getByRole('region', { name: 'Order items table' });
    expect(within(region).getByRole('table', { name: 'Items' })).toBeInTheDocument();
    expect(rowTexts()).toEqual([
      ['Product', 'Quantity', 'Unit price', 'Subtotal'],
      ['SKU-004SKU-004', '1', formatAmount(229), formatAmount(229)],
      ['SKU-005SKU-005', '2', formatAmount(49.5), formatAmount(99)],
      ['Total', formatAmount(328)],
    ]);
    await expectNoA11yViolations(container);
  });

  it('should_show_the_total_as_returned_without_summing', () => {
    render(<AdminOrderItemsTable items={cancelledDetail.items} totalAmount={1} />);
    expect(rowTexts().at(-1)).toEqual(['Total', formatAmount(1)]);
  });

  it('should_say_when_the_items_are_not_available', async () => {
    const { container } = render(<AdminOrderItemsTable items={null} totalAmount={null} />);
    expect(screen.getByRole('cell', { name: 'Items are not available' })).toBeInTheDocument();
    expect(screen.getByText('not available')).toBeInTheDocument();
    await expectNoA11yViolations(container);
  });
});
