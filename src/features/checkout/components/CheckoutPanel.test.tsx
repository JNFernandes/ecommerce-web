import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { setSessionNavigator } from '@/shared/api/unauthorized';
import type { BlockedReason, CheckoutInput, RecheckResult } from '@/shared/lib/cart';
import { clearCart, useCartStore } from '@/shared/store/cart';
import { useUiStore } from '@/shared/store/ui';
import { expectNoA11yViolations } from '@/shared/test/axe';
import {
  ORDERS_REQUEST_ID,
  placeOrderHandlers,
  type RecordingHandler,
} from '@/shared/test/handlers/orders';
import { renderWithRouter } from '@/shared/test/render';
import { server } from '@/shared/test/server';
import { resetSession, startTestSession, testAdminProfile } from '@/shared/test/session';
import { CheckoutPanel } from './CheckoutPanel';

const eur = (amount: number) => ({ amount, currency: 'EUR' });
const mouse = {
  productId: 'SKU-001',
  name: 'Wireless Mouse',
  available: 10,
  unitPrice: eur(24.99),
};

function readyCart(overrides: Partial<CheckoutInput> = {}): CheckoutInput {
  const input: CheckoutInput = {
    items: [{ productId: 'SKU-001', name: 'Wireless Mouse', quantity: 2, unitPrice: eur(24.99) }],
    estimate: eur(49.98),
    readiness: { kind: 'ready' },
    recheck: vi.fn(() => Promise.resolve<RecheckResult>({ kind: 'unchanged', input })),
    ...overrides,
  };
  return input;
}

function serve(handler: RecordingHandler): RecordingHandler {
  server.use(handler.handler);
  return handler;
}

const placeButton = () => screen.getByRole('button', { name: /^(Place order|Placing order…)$/ });

beforeEach(() => {
  setSessionNavigator(() => Promise.resolve());
  startTestSession();
  useCartStore.getState().add(mouse, 2);
});

afterEach(() => {
  resetSession();
  clearCart();
  useUiStore.getState().clearCheckoutNotice();
});

describe('CheckoutPanel', () => {
  it('should_explain_what_happens_next_and_offer_place_order', async () => {
    const { container } = renderWithRouter(<CheckoutPanel cart={readyCart()} />);
    expect(screen.getByRole('heading', { name: 'What happens next' })).toBeInTheDocument();
    expect(
      screen.getByText(
        'Payment and stock are confirmed after you place the order. This usually takes a few seconds. There is no payment step here.',
      ),
    ).toBeInTheDocument();
    expect(placeButton()).toHaveTextContent('Place order');
    expect(placeButton()).toBeEnabled();
    expect(placeButton()).not.toHaveAttribute('aria-describedby');
    expect(placeButton()).toHaveAttribute('aria-busy', 'false');
    await expectNoA11yViolations(container);
  });

  it('should_show_the_busy_state_while_placing', async () => {
    serve(placeOrderHandlers.never());
    const user = userEvent.setup();
    const { container } = renderWithRouter(<CheckoutPanel cart={readyCart()} />);
    await user.click(placeButton());
    await waitFor(() => {
      expect(placeButton()).toHaveTextContent('Placing order…');
    });
    expect(placeButton()).toHaveAttribute('aria-busy', 'true');
    expect(placeButton()).toBeDisabled();
    await expectNoA11yViolations(container);
  });

  it('should_send_one_request_for_a_double_click', async () => {
    const placed = serve(placeOrderHandlers.never());
    const user = userEvent.setup();
    renderWithRouter(<CheckoutPanel cart={readyCart()} />);
    await user.dblClick(placeButton());
    await waitFor(() => {
      expect(placed.requests).toHaveLength(1);
    });
  });

  it('should_send_one_request_for_a_repeated_enter', async () => {
    const placed = serve(placeOrderHandlers.never());
    const user = userEvent.setup();
    renderWithRouter(<CheckoutPanel cart={readyCart()} />);
    placeButton().focus();
    await user.keyboard('{Enter}{Enter}{Enter}');
    await waitFor(() => {
      expect(placed.requests).toHaveLength(1);
    });
  });

  it.each<[BlockedReason, string]>([
    ['unavailable', 'Remove the items that are no longer available to place your order.'],
    ['unknown', 'We need to check availability before you can order. Try again.'],
    ['priceMissing', 'Some items have no price right now. Remove them to place your order.'],
    ['mixedCurrency', "Items in different currencies can't be ordered together."],
  ])('should_disable_place_order_and_explain_%s', async (reason, copy) => {
    const { container } = renderWithRouter(
      <CheckoutPanel cart={readyCart({ readiness: { kind: 'blocked', reasons: [reason] } })} />,
    );
    expect(placeButton()).toBeDisabled();
    expect(placeButton()).toHaveAccessibleDescription(copy);
    await expectNoA11yViolations(container);
  });

  it('should_disable_place_order_for_an_administrator', async () => {
    resetSession();
    startTestSession(testAdminProfile);
    const { container } = renderWithRouter(<CheckoutPanel cart={readyCart()} />);
    expect(placeButton()).toBeDisabled();
    expect(placeButton()).toHaveAccessibleDescription(
      "This account can't place orders. Sign in with a customer account to order.",
    );
    await expectNoA11yViolations(container);
  });

  it('should_disable_place_order_without_a_sentence_while_checking', () => {
    renderWithRouter(<CheckoutPanel cart={readyCart({ readiness: { kind: 'checking' } })} />);
    expect(placeButton()).toBeDisabled();
    expect(placeButton()).not.toHaveAttribute('aria-describedby');
  });

  it('should_say_the_cart_changed_when_the_recheck_finds_a_change', async () => {
    const placed = serve(placeOrderHandlers.created());
    const user = userEvent.setup();
    renderWithRouter(
      <CheckoutPanel
        cart={readyCart({
          recheck: vi.fn(() => Promise.resolve<RecheckResult>({ kind: 'changed' })),
        })}
      />,
    );
    await user.click(placeButton());
    expect(
      await screen.findByText('Your cart changed. Check it and place your order again.'),
    ).toBeInTheDocument();
    expect(placed.requests).toHaveLength(0);
    expect(placeButton()).toBeEnabled();
  });

  describe('failures', () => {
    it.each<[keyof typeof placeOrderHandlers, string]>([
      [
        'badRequest',
        "We couldn't place this order because some items in your cart weren't accepted. Check the quantities and try again.",
      ],
      ['customerNotFound', 'Your account is still being set up. Please try again in a minute.'],
      [
        'rateLimited',
        'Too many requests right now. Your order was not placed. Please try again in a moment.',
      ],
      [
        'unavailable',
        'Ordering is temporarily unavailable. Your order was not placed. Please try again shortly.',
      ],
      ['server', 'Something went wrong on our side. Your order was not placed. Please try again.'],
    ])('should_keep_the_cart_and_explain_a_%s', async (scenario, copy) => {
      const placed = serve(placeOrderHandlers[scenario]());
      const before = useCartStore.getState().lines;
      const user = userEvent.setup();
      const { container } = renderWithRouter(<CheckoutPanel cart={readyCart()} />);
      await user.click(placeButton());
      const alert = await screen.findByRole('alert');
      expect(alert).toHaveTextContent(copy);
      expect(container.textContent).not.toMatch(/\b(400|404|413|429|500|503)\b/);
      expect(container.textContent).not.toMatch(/Bad Request|Customer not found|Internal server/);
      expect(useCartStore.getState().lines).toBe(before);
      expect(placeButton()).toBeEnabled();
      expect(placeButton()).toHaveFocus();
      expect(placed.requests).toHaveLength(1);
      await expectNoA11yViolations(container);
    });

    it('should_show_the_reference_of_a_failure', async () => {
      serve(placeOrderHandlers.server());
      const user = userEvent.setup();
      renderWithRouter(<CheckoutPanel cart={readyCart()} />);
      await user.click(placeButton());
      expect(await screen.findByRole('alert')).toHaveTextContent(`Reference: ${ORDERS_REQUEST_ID}`);
    });

    it('should_keep_place_order_disabled_when_the_account_is_not_allowed', async () => {
      serve(placeOrderHandlers.forbidden());
      const user = userEvent.setup();
      const { container } = renderWithRouter(<CheckoutPanel cart={readyCart()} />);
      await user.click(placeButton());
      expect(await screen.findByRole('alert')).toHaveTextContent(
        "This account can't place orders. Sign in with a customer account to order.",
      );
      expect(placeButton()).toBeDisabled();
      await expectNoA11yViolations(container);
    });

    it('should_enable_place_order_again_only_after_checking_orders_when_unconfirmed', async () => {
      const placed = serve(placeOrderHandlers.networkError());
      const user = userEvent.setup();
      const { container } = renderWithRouter(<CheckoutPanel cart={readyCart()} />);
      await user.click(placeButton());
      const alert = await screen.findByRole('alert');
      expect(alert).toHaveTextContent(
        "We couldn't confirm whether your order was placed. Check Orders before trying again so you don't order twice.",
      );
      expect(screen.getByRole('link', { name: 'Check Orders' })).toHaveAttribute('href', '/orders');
      expect(placeButton()).toBeDisabled();
      expect(useCartStore.getState().lines).toHaveLength(1);
      await expectNoA11yViolations(container);

      await user.click(screen.getByRole('button', { name: "I've checked Orders" }));
      expect(placeButton()).toBeEnabled();
      expect(screen.queryByRole('alert')).not.toBeInTheDocument();
      expect(placed.requests).toHaveLength(1);
    });

    it('should_return_focus_to_place_order_when_it_was_lost', async () => {
      serve(placeOrderHandlers.server());
      renderWithRouter(<CheckoutPanel cart={readyCart()} />);
      placeButton().click();
      (document.activeElement as HTMLElement | null)?.blur();
      await screen.findByRole('alert');
      await waitFor(() => {
        expect(placeButton()).toHaveFocus();
      });
    });
  });
});
