import { render, screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { formatAmount } from '@/shared/lib/money';
import { expectNoA11yViolations } from '@/shared/test/axe';
import { cancelledDetail } from '@/shared/test/handlers/orders';
import { OrderItems } from './OrderItems';

const labelOf = (productId: string) =>
  productId === 'SKU-004' ? '27-inch Monitor' : `Product ${productId}`;

describe('OrderItems', () => {
  it('should_show_each_item_exactly_as_returned_with_the_api_total', async () => {
    const { container } = render(
      <OrderItems items={cancelledDetail.items} totalAmount={328} labelOf={labelOf} />,
    );
    const rows = within(screen.getByRole('list')).getAllByRole('listitem');
    expect(rows).toHaveLength(2);
    expect(rows[0]).toHaveTextContent('27-inch Monitor');
    expect(rows[0]).toHaveTextContent('Qty 1');
    expect(rows[0]).toHaveTextContent(`Unit price ${formatAmount(229)}`);
    expect(rows[0]).toHaveTextContent(`Subtotal ${formatAmount(229)}`);
    expect(rows[1]).toHaveTextContent('Product SKU-005');
    expect(rows[1]).toHaveTextContent('Qty 2');
    expect(rows[1]).toHaveTextContent(`Subtotal ${formatAmount(99)}`);
    expect(screen.getByText(`Total ${formatAmount(328)}`)).toBeInTheDocument();
    await expectNoA11yViolations(container);
  });

  it('should_never_add_up_the_subtotals_itself', () => {
    render(<OrderItems items={cancelledDetail.items} totalAmount={300.5} labelOf={labelOf} />);
    expect(screen.getByText(`Total ${formatAmount(300.5)}`)).toBeInTheDocument();
    expect(screen.queryByText(`Total ${formatAmount(328)}`)).not.toBeInTheDocument();
  });

  it('should_say_the_details_will_appear_shortly_when_items_are_missing', async () => {
    const { container } = render(<OrderItems items={null} totalAmount={null} labelOf={labelOf} />);
    expect(screen.getByRole('status')).toHaveTextContent('Order details will appear shortly');
    expect(screen.queryByRole('list')).not.toBeInTheDocument();
    expect(screen.queryByText(/^Total/)).not.toBeInTheDocument();
    await expectNoA11yViolations(container);
  });

  it('should_keep_the_name_line_one_row_high_so_names_arriving_do_not_shift_the_layout', () => {
    render(<OrderItems items={cancelledDetail.items} totalAmount={328} labelOf={labelOf} />);
    expect(screen.getByText('27-inch Monitor')).toHaveClass('truncate', 'h-6');
  });
});
