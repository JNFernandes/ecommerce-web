import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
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
    cartHref: '/cart',
    cartCount: 1,
    assistantOpen: false,
    onAssistantClick: vi.fn(),
    ...overrides,
  };
}

function header(overrides: Partial<AppHeaderProps> = {}) {
  const props: AppHeaderProps = {
    brand: 'Shop',
    nav: [
      { to: '/', label: 'Home' },
      { to: '/orders', label: 'Orders' },
    ],
    signInHref: '/sign-in',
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
    expect(screen.getByRole('link', { name: 'Home' })).not.toHaveAttribute('aria-current');
    expect(screen.getByRole('link', { name: 'Notifications, 3 unread' })).toHaveAttribute(
      'href',
      '/notifications',
    );
    expect(screen.getByRole('button', { name: 'Assistant' })).toHaveAttribute(
      'aria-expanded',
      'false',
    );
    expect(screen.getByRole('link', { name: 'Cart, 1 item' })).toHaveAttribute('href', '/cart');
    const avatar = screen.getByRole('button', {
      name: 'Account menu for Ada Lovelace, initials AL',
    });
    expect(avatar).toHaveTextContent('AL');
    expect(screen.queryByRole('link', { name: 'Sign in' })).not.toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Shop' })).toHaveAttribute('href', '/');
    await expectNoA11yViolations(container);
  });

  it('should_name_zero_counts_without_a_number', () => {
    const { ui } = header({ account: account({ unreadNotifications: 0, cartCount: 0 }) });
    renderWithRouter(ui);
    expect(screen.getByRole('link', { name: 'Notifications' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Cart' })).toBeInTheDocument();
  });

  it('should_toggle_the_assistant', async () => {
    const signedIn = account({ assistantOpen: true });
    const { ui } = header({ account: signedIn });
    renderWithRouter(ui);
    const button = screen.getByRole('button', { name: 'Assistant' });
    expect(button).toHaveAttribute('aria-expanded', 'true');
    await userEvent.click(button);
    expect(signedIn.onAssistantClick).toHaveBeenCalledTimes(1);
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

  it('should_show_only_the_wordmark_nav_and_sign_in_when_signed_out', async () => {
    const { ui } = header({ account: null, nav: [{ to: '/', label: 'Home' }] });
    const { container } = renderWithRouter(ui);
    expect(screen.getByRole('link', { name: 'Shop' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Home' })).toHaveAttribute('aria-current', 'page');
    expect(screen.getByRole('link', { name: 'Sign in' })).toHaveAttribute('href', '/sign-in');
    expect(screen.queryByRole('link', { name: /Notifications/ })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Assistant' })).not.toBeInTheDocument();
    expect(screen.queryByRole('link', { name: /Cart/ })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Account menu/ })).not.toBeInTheDocument();
    await expectNoA11yViolations(container);
  });

  it('should_cap_large_counts_and_pluralise', () => {
    const { ui } = header({ account: account({ unreadNotifications: 150, cartCount: 2 }) });
    renderWithRouter(ui);
    expect(screen.getByText('99+')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Cart, 2 items' })).toBeInTheDocument();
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
});
