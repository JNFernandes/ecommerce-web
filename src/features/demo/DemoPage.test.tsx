import { screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { expectNoA11yViolations } from '@/shared/test/axe';
import { renderWithRouter } from '@/shared/test/render';
import { resetSession, startTestSession, testAdminProfile } from '@/shared/test/session';
import { DemoPage } from './DemoPage';

afterEach(() => {
  resetSession();
});

/** What the guide shows, as text, so signed-out and signed-in renders can be compared. */
function guideText(): string {
  return (
    screen.getByRole('heading', { level: 1, name: 'Demo guide' }).parentElement?.textContent ?? ''
  );
}

describe('DemoPage', () => {
  it('should_render_the_guide_with_accounts_and_eight_steps_in_order', async () => {
    const { container } = renderWithRouter(<DemoPage />, '/demo');
    expect(screen.getByRole('heading', { level: 1, name: 'Demo guide' })).toHaveAttribute(
      'tabindex',
      '-1',
    );
    expect(
      screen.getByText(
        'Follow these eight steps to see the whole app in about five minutes. Start the platform first (see the README).',
      ),
    ).toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 2, name: 'Example accounts' })).toBeInTheDocument();
    const accounts = screen.getByText(/alice@example\.com/).closest('dl');
    if (!accounts) throw new Error('missing accounts list');
    expect(
      within(accounts)
        .getAllByRole('term')
        .map((term) => term.textContent),
    ).toEqual(['Customer', 'Administrator']);
    expect(within(accounts).getByText(/alice@example\.com/)).toBeInTheDocument();
    expect(within(accounts).getByText(/admin@example\.com/)).toBeInTheDocument();
    expect(
      screen.getByText(
        'Passwords are in the ecommerce-infra README. Sign-in is never filled in for you.',
      ),
    ).toBeInTheDocument();

    const steps = within(screen.getByRole('list', { name: 'Steps' })).getAllByRole('listitem');
    expect(steps).toHaveLength(8);
    expect(
      steps.map((step) => within(step).getByRole('heading', { level: 2 }).textContent),
    ).toEqual([
      '1. Sign in',
      '2. Browse the shop',
      '3. Add a product to your cart',
      '4. Place the order',
      '5. Watch the order confirm',
      '6. Ask the assistant a question',
      '7. Request a cancellation and approve it',
      '8. Open the AI usage as an administrator',
    ]);
    expect(screen.getAllByRole('button', { name: 'Copy prompt' })).toHaveLength(2);
    await waitFor(() => {
      expect(document.title).toBe('Demo guide | Parcel');
    });
    await expectNoA11yViolations(container);
  });

  it('should_show_the_same_guide_signed_out_and_signed_in_as_any_role', () => {
    const signedOut = renderWithRouter(<DemoPage />, '/demo');
    const text = guideText();
    signedOut.unmount();

    startTestSession();
    const customer = renderWithRouter(<DemoPage />, '/demo');
    expect(guideText()).toBe(text);
    customer.unmount();

    resetSession();
    startTestSession(testAdminProfile);
    renderWithRouter(<DemoPage />, '/demo');
    expect(guideText()).toBe(text);
  });

  it('should_never_show_a_password', () => {
    renderWithRouter(<DemoPage />, '/demo');
    expect(document.body.textContent).not.toMatch(/fake password|Passw0rd|a-long-password/i);
  });
});
