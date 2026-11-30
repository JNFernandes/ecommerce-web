import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { expectNoA11yViolations } from '@/shared/test/axe';
import { renderWithRouter } from '@/shared/test/render';
import { AppHeader, type AppHeaderProps } from './AppHeader';
import { PageShell } from './PageShell';

function header(overrides: Partial<AppHeaderProps> = {}) {
  const props: AppHeaderProps = {
    brand: 'Shop',
    nav: [
      { to: '/', label: 'Home' },
      { to: '/orders', label: 'Orders' },
    ],
    notificationsHref: '/notifications',
    unreadNotifications: 3,
    cartHref: '/cart',
    cartCount: 1,
    assistantOpen: false,
    onAssistantClick: vi.fn(),
    user: { label: 'Your account', initials: 'AB', href: '/account' },
    signInHref: '/sign-in',
    ...overrides,
  };
  return { props, ui: <AppHeader {...props} /> };
}

describe('AppHeader', () => {
  it('should_mark_the_current_page_and_name_counts_in_words', async () => {
    const { ui } = header();
    const { container } = renderWithRouter(ui, '/orders');
    expect(screen.getByRole('link', { name: 'Orders' })).toHaveAttribute('aria-current', 'page');
    expect(screen.getByRole('link', { name: 'Home' })).not.toHaveAttribute('aria-current');
    expect(screen.getByRole('link', { name: 'Notifications, 3 unread' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Cart, 1 item' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'AB, Your account' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Shop' })).toHaveAttribute('href', '/');
    await expectNoA11yViolations(container);
  });

  it('should_toggle_the_assistant', async () => {
    const { ui, props } = header({ assistantOpen: true });
    renderWithRouter(ui);
    const button = screen.getByRole('button', { name: 'Assistant' });
    expect(button).toHaveAttribute('aria-expanded', 'true');
    await userEvent.click(button);
    expect(props.onAssistantClick).toHaveBeenCalledTimes(1);
  });

  it('should_offer_sign_in_and_hide_zero_badges_when_signed_out', () => {
    const { ui } = header({ user: null, unreadNotifications: 0, cartCount: 0 });
    renderWithRouter(ui);
    expect(screen.getByRole('link', { name: 'Sign in' })).toHaveAttribute('href', '/sign-in');
    expect(screen.getByRole('link', { name: 'Notifications' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Cart' })).toBeInTheDocument();
  });

  it('should_cap_large_counts_and_pluralise', () => {
    const { ui } = header({ unreadNotifications: 150, cartCount: 2 });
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
