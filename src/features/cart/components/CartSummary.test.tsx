import { render, screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { formatMoney } from '@/shared/lib/money';
import { expectNoA11yViolations } from '@/shared/test/axe';
import { CartSummary } from './CartSummary';

const eur = (amount: number) => ({ amount, currency: 'EUR' });
const items = [
  { productId: 'SKU-001', name: 'Wireless Mouse', quantity: 2, unitPrice: eur(24.99) },
  { productId: 'SKU-004', name: '27-inch Monitor', quantity: 1, unitPrice: eur(229) },
];
const NOTE =
  'Estimate based on current prices. The order total is confirmed when your order is placed.';
const MIXED = "We can't estimate a total for items in different currencies.";

describe('CartSummary', () => {
  it('should_list_the_items_and_the_estimated_subtotal_with_its_note', async () => {
    const { container } = render(
      <CartSummary items={items} estimate={eur(278.98)} mixedCurrency={false} />,
    );
    const list = screen.getByRole('list', { name: 'Items to order' });
    expect(
      within(list)
        .getAllByRole('listitem')
        .map((li) => li.textContent),
    ).toEqual(['2 × Wireless Mouse', '1 × 27-inch Monitor']);
    expect(screen.getByText('Estimated subtotal')).toBeInTheDocument();
    expect(screen.getByText(formatMoney(eur(278.98)))).toBeInTheDocument();
    expect(screen.getByText(NOTE)).toBeInTheDocument();
    expect(screen.queryByText(MIXED)).not.toBeInTheDocument();
    await expectNoA11yViolations(container);
  });

  it('should_explain_that_mixed_currencies_have_no_estimate', async () => {
    const { container } = render(<CartSummary items={items} estimate={null} mixedCurrency />);
    expect(screen.getByText(MIXED)).toBeInTheDocument();
    expect(screen.queryByText('Estimated subtotal')).not.toBeInTheDocument();
    await expectNoA11yViolations(container);
  });

  it('should_show_neither_list_nor_estimate_without_orderable_items', () => {
    render(<CartSummary items={[]} estimate={null} mixedCurrency={false} />);
    expect(screen.queryByRole('list')).not.toBeInTheDocument();
    expect(screen.queryByText('Estimated subtotal')).not.toBeInTheDocument();
  });
});
