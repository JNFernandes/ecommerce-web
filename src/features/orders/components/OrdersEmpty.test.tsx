import { screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { expectNoA11yViolations } from '@/shared/test/axe';
import { renderWithRouter } from '@/shared/test/render';
import { OrdersEmpty } from './OrdersEmpty';

describe('OrdersEmpty', () => {
  it('should_invite_to_the_shop_when_there_are_no_orders_at_all', async () => {
    const { container } = renderWithRouter(<OrdersEmpty tab="all" />);
    expect(screen.getByRole('heading', { level: 2, name: 'No orders yet' })).toBeInTheDocument();
    expect(
      screen.getByText('Orders you place will show up here with their live status.'),
    ).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Go to the shop' })).toHaveAttribute('href', '/');
    expect(screen.queryByRole('link', { name: 'Show all orders' })).not.toBeInTheDocument();
    await expectNoA11yViolations(container);
  });

  it.each([
    ['active', 'No active orders'],
    ['confirmed', 'No confirmed orders'],
    ['cancelled', 'No cancelled orders'],
  ] as const)('should_offer_all_orders_and_the_shop_on_the_%s_tab', async (tab, title) => {
    const { container } = renderWithRouter(<OrdersEmpty tab={tab} />);
    expect(screen.getByRole('heading', { level: 2, name: title })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Show all orders' })).toHaveAttribute(
      'href',
      '/orders',
    );
    expect(screen.getByRole('link', { name: 'Go to the shop' })).toHaveAttribute('href', '/');
    await expectNoA11yViolations(container);
  });
});
