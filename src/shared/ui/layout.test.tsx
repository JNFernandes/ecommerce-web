import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { expectNoA11yViolations } from '@/shared/test/axe';
import { renderWithRouter } from '@/shared/test/render';
import { AppHeader, type AppHeaderProps } from './AppHeader';
import { PageShell } from './PageShell';

type Account = NonNullable<AppHeaderProps['account']>;

function account(overrides: Partial<Account> = {}): Account {
  return {
    name: 'Ada Lovelace',
    initials: 'AL',
    onSignOut: vi.fn(),
    notificationsHref: '/notifications',
    unreadNotifications: 3,
    assistantHref: '/assistant',
    ...overrides,
  };
}

function header(overrides: Partial<AppHeaderProps> = {}) {
  const props: AppHeaderProps = {
    brand: 'Parcel',
    nav: [
      { to: '/', label: 'Shop' },
      { to: '/orders', label: 'Orders' },
    ],
    signInHref: '/sign-in',
    cart: { href: '/cart', count: 1 },
    account: account(),
    ...overrides,
  };
  return { props, ui: <AppHeader {...props} /> };
}

describe('AppHeader', () => {
  it('should_show_the_signed_in_controls_and_mark_the_current_page', async () => {
    const { ui } = header();
    const { container } = renderWithRouter(ui, '/orders');
    expect(screen.getByRole('link', { name: 'Orders' })).toHaveAttribute('aria-current', 'page');
    const nav = screen.getByRole('navigation', { name: 'Main' });
    expect(within(nav).getByRole('link', { name: 'Shop' })).not.toHaveAttribute('aria-current');
    expect(screen.getByRole('link', { name: 'Notifications, 3 unread' })).toHaveAttribute(
      'href',
      '/notifications',
    );
    const assistant = screen.getByRole('link', { name: 'Ask assistant' });
    expect(assistant).toHaveAttribute('href', '/assistant');
    expect(assistant).not.toHaveAttribute('aria-current');
    expect(screen.getByRole('link', { name: 'Cart, 1 item' })).toHaveAttribute('href', '/cart');
    const avatar = screen.getByRole('button', {
      name: 'Account menu for Ada Lovelace, initials AL',
    });
    expect(avatar).toHaveTextContent('AL');
    expect(screen.queryByRole('link', { name: 'Sign in' })).not.toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Parcel' })).toHaveAttribute('href', '/');
    expect(within(nav).getByRole('link', { name: 'Shop' })).toHaveAttribute('href', '/');
    await expectNoA11yViolations(container);
  });

  it('should_name_zero_counts_without_a_number', () => {
    const { ui } = header({
      account: account({ unreadNotifications: 0 }),
      cart: { href: '/cart', count: 0 },
    });
    renderWithRouter(ui);
    expect(screen.getByRole('link', { name: 'Notifications' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Cart' })).toBeInTheDocument();
  });

  it('should_mark_the_ask_assistant_link_current_on_the_assistant_page', async () => {
    const { ui } = header();
    const { container } = renderWithRouter(ui, '/assistant');
    const link = screen.getByRole('link', { name: 'Ask assistant' });
    expect(link).toHaveAttribute('aria-current', 'page');
    expect(link).toHaveClass('min-h-11', 'min-w-11');
    expect(within(link).getByText('Ask assistant')).toHaveClass('sr-only', 'sm:not-sr-only');
    await expectNoA11yViolations(container);
  });

  it('should_sign_out_from_the_avatar_menu', async () => {
    const signedIn = account();
    const { ui } = header({ account: signedIn });
    const { container } = renderWithRouter(ui);
    await userEvent.click(
      screen.getByRole('button', { name: 'Account menu for Ada Lovelace, initials AL' }),
    );
    await expectNoA11yViolations(container);
    await userEvent.click(screen.getByRole('menuitem', { name: 'Sign out' }));
    expect(signedIn.onSignOut).toHaveBeenCalledTimes(1);
  });

  it('should_show_only_the_wordmark_nav_cart_and_sign_in_when_signed_out', async () => {
    const { ui } = header({ account: null, nav: [{ to: '/', label: 'Shop' }] });
    const { container } = renderWithRouter(ui);
    const nav = screen.getByRole('navigation', { name: 'Main' });
    expect(within(nav).getByRole('link', { name: 'Shop' })).toHaveAttribute('aria-current', 'page');
    expect(screen.getByRole('link', { name: 'Sign in' })).toHaveAttribute('href', '/sign-in');
    expect(screen.queryByRole('link', { name: /Notifications/ })).not.toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Ask assistant' })).not.toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Cart, 1 item' })).toHaveAttribute('href', '/cart');
    expect(screen.queryByRole('button', { name: /Account menu/ })).not.toBeInTheDocument();
    await expectNoA11yViolations(container);
  });

  it('should_cap_the_cart_at_99_and_pluralise', () => {
    const { ui } = header({
      account: account({ unreadNotifications: 0 }),
      cart: { href: '/cart', count: 150 },
    });
    renderWithRouter(ui);
    expect(screen.getByText('99+')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Cart, 150 items' })).toBeInTheDocument();
  });
});

describe('AppHeader notifications', () => {
  it.each([null, 0])('should_show_no_badge_for_%j', (count) => {
    const { ui } = header({
      account: account({ unreadNotifications: count }),
      cart: { href: '/cart', count: 0 },
    });
    renderWithRouter(ui);
    const bell = screen.getByRole('link', { name: 'Notifications' });
    expect(bell).toHaveAttribute('href', '/notifications');
    expect(bell.querySelector('[aria-hidden="true"]:not(svg)')).toBeNull();
  });

  it('should_show_the_count_with_the_count_in_the_name', async () => {
    const { ui } = header({ account: account({ unreadNotifications: 3 }) });
    const { container } = renderWithRouter(ui);
    const bell = screen.getByRole('link', { name: 'Notifications, 3 unread' });
    const badge = within(bell).getByText('3');
    expect(badge).toHaveAttribute('aria-hidden', 'true');
    await expectNoA11yViolations(container);
  });

  it('should_show_9_plus_when_more_than_9_notifications_are_new', () => {
    const { ui } = header({ account: account({ unreadNotifications: 10 }) });
    renderWithRouter(ui);
    const bell = screen.getByRole('link', { name: 'Notifications, more than 9 unread' });
    expect(within(bell).getByText('9+')).toBeInTheDocument();
  });

  it('should_announce_arrivals_politely_in_a_hidden_status', () => {
    const { ui } = header({
      account: account({ unreadNotifications: 4, notificationsAnnouncement: '1 new notification' }),
    });
    renderWithRouter(ui);
    const message = screen.getByText('1 new notification');
    expect(message).toHaveAttribute('role', 'status');
    expect(message).toHaveClass('sr-only');
  });

  it('should_keep_every_other_control_working_without_a_count', () => {
    const signedIn = account({ unreadNotifications: null });
    const { ui } = header({ account: signedIn });
    renderWithRouter(ui);
    expect(screen.getByRole('link', { name: 'Cart, 1 item' })).toBeVisible();
    expect(screen.getByRole('link', { name: 'Ask assistant' })).toBeVisible();
    expect(
      screen.getByRole('button', { name: 'Account menu for Ada Lovelace, initials AL' }),
    ).toBeVisible();
  });
});

describe('AppHeader cart', () => {
  function CartHeader({ count, signedIn }: { count: number; signedIn: boolean }) {
    return header({ cart: { href: '/cart', count }, account: signedIn ? account() : null }).ui;
  }

  it.each([
    [0, 'Cart'],
    [1, 'Cart, 1 item'],
    [3, 'Cart, 3 items'],
  ])('should_name_the_cart_link_for_%s_units_signed_in_and_out', (count, name) => {
    const signedOut = renderWithRouter(<CartHeader count={count} signedIn={false} />);
    expect(screen.getByRole('link', { name })).toHaveAttribute('href', '/cart');
    signedOut.unmount();
    renderWithRouter(<CartHeader count={count} signedIn />);
    expect(screen.getByRole('link', { name })).toHaveAttribute('href', '/cart');
  });

  it('should_place_the_cart_before_sign_in_and_before_the_avatar_menu', () => {
    const signedOut = renderWithRouter(<CartHeader count={1} signedIn={false} />);
    const cart = screen.getByRole('link', { name: 'Cart, 1 item' });
    const signIn = screen.getByRole('link', { name: 'Sign in' });
    expect(cart.compareDocumentPosition(signIn) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    signedOut.unmount();
    renderWithRouter(<CartHeader count={1} signedIn />);
    const avatar = screen.getByRole('button', { name: /Account menu/ });
    expect(
      screen.getByRole('link', { name: 'Cart, 1 item' }).compareDocumentPosition(avatar) &
        Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
  });

  it('should_stay_silent_on_first_render_and_announce_count_changes', async () => {
    const view = renderWithRouter(<CartHeader count={2} signedIn={false} />);
    const banner = screen.getByRole('banner');
    const status = within(banner).getByRole('status');
    expect(status).toHaveTextContent('');
    expect(status).toHaveClass('sr-only');
    await expectNoA11yViolations(view.container);

    view.unmount();
    // A component that changes the count while staying mounted.
    function Counter() {
      const [count, setCount] = useState(2);
      return (
        <>
          <CartHeader count={count} signedIn={false} />
          <button
            type="button"
            onClick={() => {
              setCount(3);
            }}
          >
            Three
          </button>
          <button
            type="button"
            onClick={() => {
              setCount(0);
            }}
          >
            None
          </button>
        </>
      );
    }
    const counter = renderWithRouter(<Counter />);
    const live = within(screen.getByRole('banner')).getByRole('status');
    expect(live).toHaveTextContent('');
    await userEvent.click(screen.getByRole('button', { name: 'Three' }));
    expect(live).toHaveTextContent('Cart, 3 items');
    await userEvent.click(screen.getByRole('button', { name: 'None' }));
    expect(live).toHaveTextContent('Cart is empty');
    await expectNoA11yViolations(counter.container);
  });
});

describe('PageShell', () => {
  it('should_render_landmarks_and_a_skip_link_to_main', async () => {
    const { ui } = header();
    const { container } = renderWithRouter(
      <PageShell header={ui}>
        <h1>Home</h1>
      </PageShell>,
    );
    expect(screen.getByRole('banner')).toBeInTheDocument();
    const main = screen.getByRole('main');
    expect(main).toHaveAttribute('id', 'main-content');
    expect(main.className).toContain('max-w-page');
    expect(main.className).toContain('px-6');
    expect(screen.getByRole('link', { name: 'Skip to content' })).toHaveAttribute(
      'href',
      '#main-content',
    );
    await expectNoA11yViolations(container);
  });

  it('should_make_the_skip_link_the_first_tab_stop_and_target_a_focusable_main', async () => {
    const user = userEvent.setup();
    const { ui } = header();
    renderWithRouter(
      <PageShell header={ui}>
        <h1>Home</h1>
      </PageShell>,
    );
    await user.tab();
    const skip = screen.getByRole('link', { name: 'Skip to content' });
    expect(skip).toHaveFocus();
    // jsdom does not move focus on a fragment link, so the target is checked to be focusable;
    // e2e/navigation.spec.ts presses Enter in a real browser.
    const main = screen.getByRole('main');
    expect(skip.getAttribute('href')).toBe(`#${main.id}`);
    expect(main).toHaveAttribute('tabindex', '-1');
    main.focus();
    expect(main).toHaveFocus();
  });
});
