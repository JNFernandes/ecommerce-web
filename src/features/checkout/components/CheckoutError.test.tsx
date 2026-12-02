import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { expectNoA11yViolations } from '@/shared/test/axe';
import { renderWithRouter } from '@/shared/test/render';
import type { CheckoutFailureKind } from '../lib/checkoutFailure';
import { CheckoutError } from './CheckoutError';

const COPY: Record<CheckoutFailureKind, string> = {
  rejected:
    "We couldn't place this order because some items in your cart weren't accepted. Check the quantities and try again.",
  notAllowed: "This account can't place orders. Sign in with a customer account to order.",
  accountNotReady: 'Your account is still being set up. Please try again in a minute.',
  busy: 'Too many requests right now. Your order was not placed. Please try again in a moment.',
  unavailable:
    'Ordering is temporarily unavailable. Your order was not placed. Please try again shortly.',
  server: 'Something went wrong on our side. Your order was not placed. Please try again.',
  unconfirmed:
    "We couldn't confirm whether your order was placed. Check Orders before trying again so you don't order twice.",
};

describe('CheckoutError', () => {
  it.each(Object.entries(COPY) as [CheckoutFailureKind, string][])(
    'should_explain_a_%s_failure_in_plain_words',
    async (kind, copy) => {
      const { container } = renderWithRouter(
        <CheckoutError failure={{ kind }} onAcknowledge={vi.fn()} />,
      );
      expect(screen.getByRole('alert')).toHaveTextContent(copy);
      expect(screen.queryByText(/Reference/)).not.toBeInTheDocument();
      await expectNoA11yViolations(container);
    },
  );

  it('should_show_the_reference_when_present', () => {
    renderWithRouter(
      <CheckoutError
        failure={{ kind: 'server', requestId: 'req-fake-1' }}
        onAcknowledge={vi.fn()}
      />,
    );
    expect(screen.getByRole('alert')).toHaveTextContent('Reference: req-fake-1');
  });

  it('should_offer_orders_and_the_acknowledgement_only_when_unconfirmed', async () => {
    const onAcknowledge = vi.fn();
    const { container } = renderWithRouter(
      <CheckoutError failure={{ kind: 'unconfirmed' }} onAcknowledge={onAcknowledge} />,
    );
    expect(screen.getByRole('link', { name: 'Check Orders' })).toHaveAttribute('href', '/orders');
    await userEvent.click(screen.getByRole('button', { name: "I've checked Orders" }));
    expect(onAcknowledge).toHaveBeenCalledTimes(1);
    await expectNoA11yViolations(container);
  });

  it('should_offer_no_acknowledgement_for_a_failure_that_was_not_placed', () => {
    renderWithRouter(<CheckoutError failure={{ kind: 'server' }} onAcknowledge={vi.fn()} />);
    expect(screen.queryByRole('button')).not.toBeInTheDocument();
    expect(screen.queryByRole('link')).not.toBeInTheDocument();
  });
});
