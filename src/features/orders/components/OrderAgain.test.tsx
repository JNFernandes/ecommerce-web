import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { OrderDetail } from '@/shared/api/services/orders';
import { clearCart } from '@/shared/store/cart';
import { expectNoA11yViolations } from '@/shared/test/axe';
import {
  inventoryHandlers,
  inventoryPending,
  withProductGone,
} from '@/shared/test/handlers/inventory';
import { cancelledDetail, confirmedDetail, pendingDetail } from '@/shared/test/handlers/orders';
import { renderWithRouter } from '@/shared/test/render';
import { server } from '@/shared/test/server';
import { OrderAgain } from './OrderAgain';

const render = (order: OrderDetail) => renderWithRouter(<OrderAgain order={order} />);

beforeEach(() => {
  clearCart();
  server.use(...inventoryHandlers);
});

afterEach(() => {
  clearCart();
});

describe('OrderAgain', () => {
  it('should_report_what_was_added_and_what_was_skipped', async () => {
    const { container } = render(cancelledDetail);
    await userEvent.click(screen.getByRole('button', { name: 'Order again' }));
    const result = await screen.findByRole('status');
    expect(result).toHaveTextContent('Added 1 item to your cart');
    expect(within(result).getByRole('link', { name: 'Go to your cart' })).toHaveAttribute(
      'href',
      '/cart',
    );
    expect(result).toHaveTextContent("Couldn't add: Webcam HD");
    await expectNoA11yViolations(container);
  });

  it('should_count_the_units_added', async () => {
    const order = {
      ...confirmedDetail,
      items: [{ productId: 'SKU-003', quantity: 3, unitPrice: 19.99, subtotal: 59.97 }],
    };
    render(order);
    await userEvent.click(screen.getByRole('button', { name: 'Order again' }));
    expect(await screen.findByRole('status')).toHaveTextContent('Added 3 items to your cart');
    expect(screen.getByRole('status')).not.toHaveTextContent("Couldn't add");
  });

  it('should_say_when_none_of_the_products_can_be_ordered', async () => {
    server.use(withProductGone('SKU-003'));
    const { container } = render(confirmedDetail);
    await userEvent.click(screen.getByRole('button', { name: 'Order again' }));
    const result = await screen.findByRole('status');
    expect(result).toHaveTextContent('None of these products can be ordered right now');
    expect(result).toHaveTextContent("Couldn't add: Product SKU-003");
    expect(within(result).queryByRole('link')).not.toBeInTheDocument();
    await expectNoA11yViolations(container);
  });

  it('should_be_busy_while_running', async () => {
    server.use(inventoryPending('product'));
    render(confirmedDetail);
    const button = screen.getByRole('button', { name: 'Order again' });
    await userEvent.click(button);
    await waitFor(() => {
      expect(button).toHaveAttribute('aria-busy', 'true');
    });
    expect(button).toBeDisabled();
  });

  it.each([
    ['a pending order', pendingDetail],
    ['an unknown status', { ...confirmedDetail, status: 'ON_HOLD' }],
    ['an order without items', { ...confirmedDetail, items: null }],
    ['an order with no items', { ...confirmedDetail, items: [] }],
  ])('should_not_be_offered_for_%s', (_label, order) => {
    const { container } = render(order);
    expect(container).toBeEmptyDOMElement();
  });
});
