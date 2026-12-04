import { act, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { CheckoutInput } from '@/shared/lib/cart';
import { formatMoney } from '@/shared/lib/money';
import { clearCart, useCartStore } from '@/shared/store/cart';
import { useUiStore } from '@/shared/store/ui';
import { expectNoA11yViolations } from '@/shared/test/axe';
import {
  inventoryHandlers,
  inventoryPending,
  withProductGone,
  withStock,
  withStockFailure,
} from '@/shared/test/handlers/inventory';
import { renderWithRouter } from '@/shared/test/render';
import { server } from '@/shared/test/server';
import { CartPage } from './CartPage';

const mouse = {
  productId: 'SKU-001',
  name: 'Wireless Mouse',
  available: 10,
  unitPrice: { amount: 24.99, currency: 'EUR' },
};
const hub = {
  productId: 'SKU-003',
  name: 'USB-C Hub',
  available: 100,
  unitPrice: { amount: 19.99, currency: 'EUR' },
};
const monitor = {
  productId: 'SKU-004',
  name: '27-inch Monitor',
  available: 5,
  unitPrice: { amount: 229, currency: 'EUR' },
};

beforeEach(() => {
  server.use(...inventoryHandlers);
});

afterEach(() => {
  vi.useRealTimers();
  clearCart();
  useUiStore.getState().clearCheckoutNotice();
});

function fill(...items: (typeof mouse)[]): void {
  for (const item of items) useCartStore.getState().add(item, 2);
}

/** The page's own polite live region (info notices are `status` alerts too). */
function liveRegion(): HTMLElement {
  const region = screen.getAllByRole('status').find((el) => el.classList.contains('sr-only'));
  if (!region) throw new Error('expected the page live region');
  return region;
}

async function checked(): Promise<void> {
  await waitFor(() => {
    expect(screen.queryByText('Checking availability…')).not.toBeInTheDocument();
  });
}

describe('CartPage', () => {
  it('should_show_the_title_and_heading', async () => {
    renderWithRouter(<CartPage />);
    expect(await screen.findByRole('heading', { level: 1, name: 'Your cart' })).toHaveAttribute(
      'tabindex',
      '-1',
    );
    expect(document.title).toBe('Cart | Parcel');
  });

  it('should_show_the_empty_state_with_a_way_back_to_the_shop', async () => {
    const { container } = renderWithRouter(<CartPage />);
    expect(
      await screen.findByRole('heading', { level: 2, name: 'Your cart is empty' }),
    ).toBeInTheDocument();
    expect(screen.getByText('Find something you like in the shop.')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Go to the shop' })).toHaveAttribute('href', '/');
    expect(screen.queryByRole('list')).not.toBeInTheDocument();
    await expectNoA11yViolations(container);
  });

  it('should_render_every_line_at_once_from_the_store', async () => {
    fill(mouse, monitor);
    const { container } = renderWithRouter(<CartPage />);
    const list = await screen.findByRole('list', { name: 'Items in your cart' });
    const articles = within(list).getAllByRole('article');
    expect(articles.map((a) => a.getAttribute('aria-labelledby') !== null)).toEqual([true, true]);
    expect(screen.getByRole('article', { name: 'Wireless Mouse' })).toBeInTheDocument();
    expect(screen.getByRole('article', { name: '27-inch Monitor' })).toBeInTheDocument();
    expect(screen.getByRole('spinbutton', { name: 'Quantity of Wireless Mouse' })).toHaveValue(2);
    await expectNoA11yViolations(container);
  });

  it('should_announce_a_quantity_change_in_one_polite_live_region', async () => {
    fill(mouse);
    renderWithRouter(<CartPage />);
    const increase = await screen.findByRole('button', { name: /increase quantity of wireless/i });
    expect(screen.getAllByRole('status')).toHaveLength(1);
    expect(liveRegion()).toHaveAttribute('aria-live', 'polite');
    await userEvent.click(increase);
    expect(liveRegion()).toHaveTextContent('Quantity of Wireless Mouse set to 3.');
    expect(useCartStore.getState().lines[0]?.quantity).toBe(3);
  });

  it('should_move_focus_to_the_next_remove_button_after_a_removal', async () => {
    fill(mouse, hub, monitor);
    renderWithRouter(<CartPage />);
    await userEvent.click(await screen.findByRole('button', { name: 'Remove USB-C Hub' }));
    expect(screen.queryByRole('article', { name: 'USB-C Hub' })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Remove 27-inch Monitor' })).toHaveFocus();
    expect(liveRegion()).toHaveTextContent('USB-C Hub removed.');
  });

  it('should_move_focus_to_the_previous_remove_button_after_removing_the_last_line', async () => {
    fill(mouse, monitor);
    renderWithRouter(<CartPage />);
    await userEvent.click(await screen.findByRole('button', { name: 'Remove 27-inch Monitor' }));
    expect(screen.getByRole('button', { name: 'Remove Wireless Mouse' })).toHaveFocus();
  });

  it('should_focus_the_empty_state_after_the_only_line_is_removed', async () => {
    fill(mouse);
    const { container } = renderWithRouter(<CartPage />);
    await userEvent.click(await screen.findByRole('button', { name: 'Remove Wireless Mouse' }));
    const heading = screen.getByRole('heading', { level: 2, name: 'Your cart is empty' });
    await waitFor(() => {
      expect(heading).toHaveFocus();
    });
    expect(liveRegion()).toHaveTextContent('Wireless Mouse removed. Your cart is empty.');
    expect(useCartStore.getState().lines).toEqual([]);
    await expectNoA11yViolations(container);
  });

  it('should_render_the_checkout_slot_with_the_checkout_input', async () => {
    fill(mouse);
    const renderCheckout = vi.fn((input: CheckoutInput) => (
      <p>Checkout for {input.items.length} item</p>
    ));
    renderWithRouter(<CartPage renderCheckout={renderCheckout} />);
    expect(await screen.findByText('Checkout for 1 item')).toBeInTheDocument();
    expect(renderCheckout).toHaveBeenCalledWith(
      expect.objectContaining({
        items: [
          {
            productId: 'SKU-001',
            name: 'Wireless Mouse',
            quantity: 2,
            unitPrice: { amount: 24.99, currency: 'EUR' },
          },
        ],
        estimate: { amount: 49.98, currency: 'EUR' },
        readiness: { kind: 'checking' },
      }),
    );
    await waitFor(() => {
      expect(renderCheckout).toHaveBeenLastCalledWith(
        expect.objectContaining({ readiness: { kind: 'ready' } }),
      );
    });
  });

  it('should_render_no_checkout_slot_when_omitted', async () => {
    fill(mouse);
    const { container } = renderWithRouter(<CartPage />);
    const list = await screen.findByRole('list', { name: 'Items in your cart' });
    expect(list.parentElement?.children).toHaveLength(1);
    expect(container.textContent).not.toContain('Checkout');
  });

  it('should_show_the_order_summary_with_the_estimated_subtotal', async () => {
    fill(mouse, monitor);
    const { container } = renderWithRouter(<CartPage />);
    const summary = await screen.findByRole('region', { name: 'Order summary' });
    expect(within(summary).getByText('2 × Wireless Mouse')).toBeInTheDocument();
    expect(within(summary).getByText('Estimated subtotal')).toBeInTheDocument();
    expect(
      within(summary).getByText(formatMoney({ amount: 507.98, currency: 'EUR' })),
    ).toBeInTheDocument();
    await checked();
    await expectNoA11yViolations(container);
  });

  it('should_warn_about_an_unconfirmed_order_until_dismissed', async () => {
    fill(mouse);
    useUiStore.getState().setCheckoutNotice({ kind: 'unconfirmed' });
    const user = userEvent.setup();
    renderWithRouter(<CartPage />);
    const warning = await screen.findByText(/We couldn't confirm whether your last order/);
    expect(screen.getByRole('link', { name: 'Check Orders' })).toHaveAttribute('href', '/orders');
    const alert = warning.closest('[role="status"]');
    await user.click(within(alert as HTMLElement).getByRole('button', { name: 'Dismiss' }));
    expect(
      screen.queryByText(/We couldn't confirm whether your last order/),
    ).not.toBeInTheDocument();
    expect(useUiStore.getState().checkoutNotice).toBeNull();
  });

  describe('stock revalidation', () => {
    it('should_link_only_n_left_to_the_stepper_for_a_low_line', async () => {
      fill(monitor);
      const { container } = renderWithRouter(<CartPage />);
      const input = await screen.findByRole('spinbutton', { name: 'Quantity of 27-inch Monitor' });
      await waitFor(() => {
        expect(input).toHaveAccessibleDescription('Only 5 left');
      });
      await expectNoA11yViolations(container);
    });

    it('should_lower_the_quantity_and_show_a_dismissible_notice_announced_once', async () => {
      useCartStore.getState().add(mouse, 8);
      server.use(withStock('SKU-001', 3));
      const { container } = renderWithRouter(<CartPage />);
      const text = 'Only 3 of Wireless Mouse left, so we lowered your quantity from 8.';
      const notices = await screen.findByRole('list', { name: 'Changes to your cart' });
      expect(within(notices).getByText(text)).toBeInTheDocument();
      expect(liveRegion()).toHaveTextContent(text);
      expect(screen.getByRole('spinbutton', { name: 'Quantity of Wireless Mouse' })).toHaveValue(3);
      expect(
        screen.getByRole('spinbutton', { name: 'Quantity of Wireless Mouse' }),
      ).toHaveAccessibleDescription('Only 3 left');
      await expectNoA11yViolations(container);
      await userEvent.click(screen.getByRole('button', { name: 'Dismiss' }));
      expect(screen.queryByRole('list', { name: 'Changes to your cart' })).not.toBeInTheDocument();
    });

    it('should_show_an_unavailable_line_with_only_remove', async () => {
      fill(mouse, monitor);
      server.use(withProductGone('SKU-004'));
      const { container } = renderWithRouter(<CartPage />);
      const line = screen.getByRole('article', { name: '27-inch Monitor' });
      expect(await within(line).findByText('No longer available')).toBeInTheDocument();
      expect(within(line).queryByRole('spinbutton')).not.toBeInTheDocument();
      expect(within(line).getByRole('button', { name: 'Remove 27-inch Monitor' })).toBeEnabled();
      await expectNoA11yViolations(container);
    });

    it('should_show_a_sold_out_line_as_no_longer_available', async () => {
      fill(monitor);
      server.use(withStock('SKU-004', 0));
      renderWithRouter(<CartPage />);
      expect(await screen.findByText('No longer available')).toBeInTheDocument();
    });

    it('should_show_availability_unknown_and_one_alert_with_retry', async () => {
      fill(mouse, monitor);
      server.use(
        withStockFailure('SKU-001', 500, { 'X-Request-Id': 'req-fake-1' }),
        withStockFailure('SKU-004', 500),
      );
      const { container } = renderWithRouter(<CartPage />);
      const alert = await screen.findByRole('alert');
      expect(screen.getAllByRole('alert')).toHaveLength(1);
      expect(alert).toHaveTextContent("We couldn't check availability. Try again.");
      expect(alert).toHaveTextContent('Reference: req-fake-1');
      expect(screen.getAllByText('Availability unknown')).toHaveLength(2);
      await expectNoA11yViolations(container);

      server.use(withStock('SKU-001', 10), withStock('SKU-004', 5));
      await userEvent.click(within(alert).getByRole('button', { name: 'Try again' }));
      await waitFor(() => {
        expect(screen.queryByRole('alert')).not.toBeInTheDocument();
      });
      expect(screen.queryByText('Availability unknown')).not.toBeInTheDocument();
    });

    it('should_show_checking_availability_only_after_300_ms', async () => {
      vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
      fill(mouse);
      server.use(inventoryPending('product'));
      const { container } = renderWithRouter(<CartPage />);
      await act(async () => {
        await Promise.resolve();
      });
      act(() => {
        vi.advanceTimersByTime(299);
      });
      expect(screen.getByRole('article', { name: 'Wireless Mouse' })).toBeInTheDocument();
      expect(screen.queryByText('Checking availability…')).not.toBeInTheDocument();
      act(() => {
        vi.advanceTimersByTime(1);
      });
      expect(screen.getByText('Checking availability…')).toBeInTheDocument();
      vi.useRealTimers();
      await expectNoA11yViolations(container);
    });

    it('should_never_show_checking_availability_for_a_fast_answer', async () => {
      fill(mouse);
      renderWithRouter(<CartPage />);
      await checked();
      expect(screen.queryByText('Checking availability…')).not.toBeInTheDocument();
    });
  });
});
