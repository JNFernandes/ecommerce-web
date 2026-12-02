import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { expectNoA11yViolations } from '@/shared/test/axe';
import { renderWithRouter } from '@/shared/test/render';
import { CartNotices } from './CartNotices';

const notices = [
  {
    id: 'notice-1',
    kind: 'quantityLowered' as const,
    productId: 'SKU-001',
    text: 'Only 3 of Wireless Mouse left, so we lowered your quantity from 8.',
  },
  {
    id: 'notice-2',
    kind: 'priceChanged' as const,
    productId: 'SKU-004',
    text: 'The price of 27-inch Monitor changed from €229.00 to €199.00.',
  },
];

describe('CartNotices', () => {
  it('should_render_nothing_without_notices', () => {
    const { container } = render(<CartNotices notices={[]} onDismiss={vi.fn()} />);
    expect(container).toBeEmptyDOMElement();
  });

  it('should_show_each_notice_with_its_own_dismiss_button', async () => {
    const onDismiss = vi.fn();
    const { container } = render(<CartNotices notices={notices} onDismiss={onDismiss} />);
    const list = screen.getByRole('list', { name: 'Changes to your cart' });
    expect(list.children).toHaveLength(2);
    expect(screen.getByText(notices[0]?.text ?? '')).toBeInTheDocument();
    const dismiss = screen.getAllByRole('button', { name: 'Dismiss' });
    expect(dismiss).toHaveLength(2);
    await userEvent.click(dismiss[1] as HTMLElement);
    expect(onDismiss).toHaveBeenCalledWith('notice-2');
    await expectNoA11yViolations(container);
  });

  it('should_dismiss_with_the_keyboard', async () => {
    const onDismiss = vi.fn();
    render(<CartNotices notices={notices.slice(0, 1)} onDismiss={onDismiss} />);
    await userEvent.tab();
    expect(screen.getByRole('button', { name: 'Dismiss' })).toHaveFocus();
    await userEvent.keyboard('{Enter}');
    expect(onDismiss).toHaveBeenCalledWith('notice-1');
  });

  it('should_warn_about_an_unconfirmed_order_with_a_link_to_orders', async () => {
    const onDismissUnconfirmedOrder = vi.fn();
    const { container } = renderWithRouter(
      <CartNotices
        notices={[]}
        onDismiss={vi.fn()}
        unconfirmedOrder
        onDismissUnconfirmedOrder={onDismissUnconfirmedOrder}
      />,
    );
    expect(
      screen.getByText(
        "We couldn't confirm whether your last order was placed. Check Orders before trying again so you don't order twice.",
      ),
    ).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Check Orders' })).toHaveAttribute('href', '/orders');
    await userEvent.click(screen.getByRole('button', { name: 'Dismiss' }));
    expect(onDismissUnconfirmedOrder).toHaveBeenCalledTimes(1);
    await expectNoA11yViolations(container);
  });
});
