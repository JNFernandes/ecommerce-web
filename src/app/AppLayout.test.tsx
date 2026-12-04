import { QueryClientProvider } from '@tanstack/react-query';
import { act, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { createBrowserRouter, createMemoryRouter, RouterProvider } from 'react-router';
import { RouterProvider as DomRouterProvider } from 'react-router/dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { apiRequest } from '@/shared/api/client';
import { setSessionNavigator } from '@/shared/api/unauthorized';
import { clearCart, useCartStore } from '@/shared/store/cart';
import { useUiStore } from '@/shared/store/ui';
import { expectNoA11yViolations } from '@/shared/test/axe';
import { identityHandlers, identityUrls } from '@/shared/test/handlers/identity';
import { inventoryHandlers } from '@/shared/test/handlers/inventory';
import {
  feedHandler,
  manyNotifications,
  type FeedHandler,
} from '@/shared/test/handlers/notifications';
import { server } from '@/shared/test/server';
import { resetSession, startTestSession, testAdminProfile } from '@/shared/test/session';
import { createQueryClient } from './queryClient';
import { AppLayout } from './AppLayout';
import { buildRoutes } from './routes';
import { wireSession } from './sessionWiring';

function renderShell(path = '/') {
  const router = createMemoryRouter(buildRoutes(), { initialEntries: [path] });
  return render(
    <QueryClientProvider client={createQueryClient()}>
      <RouterProvider router={router} />
    </QueryClientProvider>,
  );
}

function navLinks(): string[] {
  const nav = screen.getByRole('navigation', { name: 'Main' });
  return [...nav.querySelectorAll('a')].map((link) => link.textContent);
}

/**
 * The app as `App.tsx` wires it: a browser router (so `window.location` is the app's location),
 * router navigation for session ends, and the session wiring (query cache, cart owner).
 */
function renderApp(path: string) {
  window.history.replaceState(null, '', path);
  const router = createBrowserRouter(buildRoutes());
  const queryClient = createQueryClient();
  setSessionNavigator((to) => router.navigate(to, { flushSync: true }));
  stopListening = wireSession(queryClient);
  render(
    <QueryClientProvider client={queryClient}>
      <DomRouterProvider router={router} />
    </QueryClientProvider>,
  );
  return { router, queryClient };
}

const SESSION_ENDED = 'Your session ended. Sign in to continue.';
const CART_ITEM = {
  productId: 'SKU-001',
  name: 'Wireless Mouse',
  available: 10,
  unitPrice: { amount: 24.99, currency: 'EUR' },
};
let stopListening: () => void = () => undefined;

let notifications: FeedHandler;

beforeEach(() => {
  server.use(...inventoryHandlers);
  // Signed-in pages read the notifications head for the header badge (US-05).
  notifications = feedHandler([]);
  server.use(notifications.handler);
});

afterEach(() => {
  stopListening();
  stopListening = () => undefined;
  resetSession();
  clearCart();
  useUiStore.setState({ toasts: [], signInNotice: null });
  window.history.replaceState(null, '', '/');
  vi.useRealTimers();
});

describe('AppLayout', () => {
  it('should_show_a_customer_their_initials_and_orders_but_no_admin', async () => {
    startTestSession();
    const { container } = renderShell();
    const avatar = await screen.findByRole('button', {
      name: 'Account menu for Ada Lovelace, initials AL',
    });
    expect(avatar).toHaveTextContent('AL');
    expect(screen.getByRole('link', { name: 'Parcel' })).toHaveAttribute('href', '/');
    expect(navLinks()).toEqual(['Shop', 'Orders']);
    expect(screen.queryByRole('link', { name: 'Admin' })).not.toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Notifications' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Cart' })).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Sign in' })).not.toBeInTheDocument();
    await expectNoA11yViolations(container);
  });

  it('should_show_no_admin_link_to_a_customer_even_on_an_admin_address', async () => {
    startTestSession();
    renderShell('/admin/ai-usage');
    expect(
      await screen.findByRole('heading', { level: 1, name: 'You do not have access' }),
    ).toBeInTheDocument();
    expect(navLinks()).toEqual(['Shop', 'Orders']);
    expect(screen.queryByRole('link', { name: 'Admin' })).not.toBeInTheDocument();
  });

  it('should_show_an_administrator_without_a_customer_id_the_admin_link', async () => {
    startTestSession(testAdminProfile);
    renderShell();
    expect(
      await screen.findByRole('button', { name: 'Account menu for Grace Hopper, initials GH' }),
    ).toHaveTextContent('GH');
    expect(navLinks()).toEqual(['Shop', 'Orders', 'Admin']);
  });

  it('should_show_the_page_skeleton_only_after_300_ms_of_loading', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    let release: () => void = () => undefined;
    const held = new Promise<void>((resolve) => {
      release = resolve;
    });
    const router = createMemoryRouter(
      [
        {
          path: '/',
          Component: AppLayout,
          children: [
            { index: true, element: <h1 tabIndex={-1}>Start</h1> },
            {
              path: 'slow',
              lazy: async () => {
                await held;
                return { element: <h1 tabIndex={-1}>Slow page</h1> };
              },
            },
          ],
        },
      ],
      { initialEntries: ['/'] },
    );
    render(
      <QueryClientProvider client={createQueryClient()}>
        <RouterProvider router={router} />
      </QueryClientProvider>,
    );
    await act(async () => {
      void router.navigate('/slow');
      await Promise.resolve();
    });
    act(() => {
      vi.advanceTimersByTime(299);
    });
    expect(screen.queryByText('Loading the page')).not.toBeInTheDocument();
    act(() => {
      vi.advanceTimersByTime(1);
    });
    expect(within(screen.getByRole('main')).getByRole('status')).toHaveTextContent(
      'Loading the page',
    );
    vi.useRealTimers();
    release();
    expect(await screen.findByRole('heading', { name: 'Slow page' })).toBeInTheDocument();
    expect(screen.queryByText('Loading the page')).not.toBeInTheDocument();
  });

  it('should_keep_the_page_mounted_while_only_the_search_params_change', async () => {
    let release: () => void = () => undefined;
    const held = new Promise<void>((resolve) => {
      release = resolve;
    });
    const router = createMemoryRouter(
      [
        {
          path: '/',
          Component: AppLayout,
          children: [
            {
              index: true,
              loader: async ({ request }) => {
                if (new URL(request.url).searchParams.has('q')) await held;
                return null;
              },
              element: <h1 tabIndex={-1}>Start</h1>,
            },
          ],
        },
      ],
      { initialEntries: ['/'] },
    );
    render(
      <QueryClientProvider client={createQueryClient()}>
        <RouterProvider router={router} />
      </QueryClientProvider>,
    );
    expect(await screen.findByRole('heading', { name: 'Start' })).toBeInTheDocument();
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    await act(async () => {
      void router.navigate('/?q=mouse');
      await Promise.resolve();
    });
    expect(router.state.navigation.state).toBe('loading');
    act(() => {
      vi.advanceTimersByTime(1_000);
    });
    expect(screen.getByRole('heading', { name: 'Start' })).toBeInTheDocument();
    expect(screen.queryByText('Loading the page')).not.toBeInTheDocument();
    vi.useRealTimers();
    release();
    await waitFor(() => {
      expect(router.state.location.search).toBe('?q=mouse');
    });
  });

  it('should_show_only_shop_the_cart_and_sign_in_when_signed_out', async () => {
    const { container } = renderShell();
    expect(await screen.findByRole('link', { name: 'Sign in' })).toHaveAttribute(
      'href',
      '/sign-in',
    );
    expect(navLinks()).toEqual(['Shop']);
    expect(screen.getByRole('link', { name: 'Cart' })).toHaveAttribute('href', '/cart');
    expect(screen.queryByRole('button', { name: /Account menu/ })).not.toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Ask assistant' })).not.toBeInTheDocument();
    await expectNoA11yViolations(container);
  });

  it('should_sign_out_by_keyboard_land_home_and_discard_the_session_data', async () => {
    server.use(http.post(identityUrls.logout, () => new HttpResponse(null, { status: 204 })));
    startTestSession();
    const user = userEvent.setup();
    const { router, queryClient } = renderApp('/orders');
    queryClient.setQueryData(['orders', 'list'], ['fake-order-1']);
    const avatar = await screen.findByRole('button', {
      name: 'Account menu for Ada Lovelace, initials AL',
    });
    avatar.focus();
    await user.keyboard('{Enter}');
    expect(screen.getByRole('menuitem', { name: 'Sign out' })).toHaveFocus();
    await user.keyboard('{Enter}');

    expect(await screen.findByText("You're signed out")).toBeInTheDocument();
    expect(router.state.location.pathname).toBe('/');
    expect(screen.getByRole('link', { name: 'Sign in' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Account menu/ })).not.toBeInTheDocument();
    // The session's data is gone; only the public catalog the Shop loads afterwards remains.
    expect(queryClient.getQueryData(['orders', 'list'])).toBeUndefined();
    expect(
      queryClient
        .getQueryCache()
        .getAll()
        .map((q) => q.queryKey[0]),
    ).not.toContain('orders');
    expect(useUiStore.getState().signInNotice).toBeNull();
  });

  it('should_empty_the_cart_when_the_session_ends', async () => {
    server.use(http.post(identityUrls.logout, () => new HttpResponse(null, { status: 204 })));
    startTestSession();
    useCartStore.getState().add(CART_ITEM, 2);
    const user = userEvent.setup();
    renderApp('/');
    expect(await screen.findByRole('link', { name: 'Cart, 2 items' })).toBeInTheDocument();
    await user.click(
      screen.getByRole('button', { name: 'Account menu for Ada Lovelace, initials AL' }),
    );
    await user.click(screen.getByRole('menuitem', { name: 'Sign out' }));

    expect(await screen.findByRole('link', { name: 'Cart' })).toBeInTheDocument();
    expect(useCartStore.getState().lines).toEqual([]);
  });

  it('should_keep_the_cart_when_signing_in', async () => {
    useCartStore.getState().add(CART_ITEM, 1);
    renderShell();
    expect(await screen.findByRole('link', { name: 'Cart, 1 item' })).toBeInTheDocument();
    act(() => {
      startTestSession();
    });
    expect(
      await screen.findByRole('button', { name: 'Account menu for Ada Lovelace, initials AL' }),
    ).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Cart, 1 item' })).toBeInTheDocument();
  });

  it('should_send_a_signed_out_visitor_from_the_cart_link_to_sign_in_and_back_to_the_cart', async () => {
    server.use(...identityHandlers);
    useCartStore.getState().add(CART_ITEM, 1);
    const user = userEvent.setup();
    const { router } = renderApp('/');
    await user.click(await screen.findByRole('link', { name: 'Cart, 1 item' }));

    expect(await screen.findByRole('heading', { level: 1, name: 'Sign in' })).toBeInTheDocument();
    expect(router.state.location.search).toBe('?returnTo=%2Fcart');
    await user.type(screen.getByLabelText('Email'), 'customer@example.test');
    await user.type(screen.getByLabelText('Password'), 'fake-password-1');
    await user.click(screen.getByRole('button', { name: 'Sign in' }));

    expect(await screen.findByRole('heading', { level: 1, name: 'Your cart' })).toBeInTheDocument();
    expect(router.state.location.pathname).toBe('/cart');
    expect(screen.getByRole('link', { name: 'Cart, 1 item' })).toBeInTheDocument();
  });

  it('should_send_a_refused_session_to_sign_in_with_the_notice_shown_once', async () => {
    server.use(http.get('/api/orders-probe', () => new HttpResponse(null, { status: 401 })));
    startTestSession();
    const user = userEvent.setup();
    const { router } = renderApp('/orders?page=2');
    expect(
      await screen.findByRole('heading', { level: 1, name: 'Your orders' }),
    ).toBeInTheDocument();

    await act(async () => {
      await apiRequest('/orders-probe').catch(() => undefined);
    });

    expect(await screen.findByRole('heading', { level: 1, name: 'Sign in' })).toBeInTheDocument();
    expect(router.state.location.pathname).toBe('/sign-in');
    expect(router.state.location.search).toBe('?returnTo=%2Forders%3Fpage%3D2');
    expect(screen.getAllByText(SESSION_ENDED)).toHaveLength(1);
    expect(screen.getByRole('link', { name: 'Sign in' })).toBeInTheDocument();

    await user.click(
      within(screen.getByRole('navigation', { name: 'Main' })).getByRole('link', { name: 'Shop' }),
    );
    await act(async () => {
      await router.navigate('/sign-in');
    });
    expect(await screen.findByRole('heading', { level: 1, name: 'Sign in' })).toBeInTheDocument();
    expect(screen.queryByText(SESSION_ENDED)).not.toBeInTheDocument();
  });

  it('should_show_no_notice_and_not_redirect_for_a_401_without_a_session', async () => {
    server.use(http.get('/api/orders-probe', () => new HttpResponse(null, { status: 401 })));
    const { router } = renderApp('/sign-in');
    expect(await screen.findByRole('heading', { level: 1, name: 'Sign in' })).toBeInTheDocument();
    await act(async () => {
      await apiRequest('/orders-probe').catch(() => undefined);
    });
    expect(router.state.location.pathname).toBe('/sign-in');
    expect(router.state.location.search).toBe('');
    expect(screen.queryByText(SESSION_ENDED)).not.toBeInTheDocument();
    expect(useUiStore.getState().signInNotice).toBeNull();
  });

  it('should_link_to_the_assistant_from_the_signed_in_header_without_any_dialog', async () => {
    startTestSession();
    const { container } = renderShell();
    const link = await screen.findByRole('link', { name: 'Ask assistant' });
    expect(link).toHaveAttribute('href', '/assistant');
    expect(link).not.toHaveAttribute('aria-current');
    expect(link).toHaveClass('min-h-11', 'min-w-11');
    expect(within(link).getByText('Ask assistant')).toHaveClass('sm:not-sr-only');
    expect(screen.queryByRole('button', { name: 'Assistant' })).not.toBeInTheDocument();
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    await expectNoA11yViolations(container);
  });

  it('should_mark_the_ask_assistant_link_current_on_the_assistant_page_only', async () => {
    startTestSession();
    renderShell('/assistant');
    const link = await screen.findByRole('link', { name: 'Ask assistant' });
    await waitFor(() => {
      expect(link).toHaveAttribute('aria-current', 'page');
    });
    const nav = screen.getByRole('navigation', { name: 'Main' });
    for (const other of within(nav).getAllByRole('link')) {
      expect(other).not.toHaveAttribute('aria-current');
    }
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('should_make_the_skip_link_the_first_focusable_element', async () => {
    startTestSession();
    const user = userEvent.setup();
    renderShell();
    await screen.findByRole('button', { name: 'Account menu for Ada Lovelace, initials AL' });
    await user.tab();
    expect(screen.getByRole('link', { name: 'Skip to content' })).toHaveFocus();
  });

  it.each([
    ['/', 'Shop'],
    ['/orders', 'Orders'],
    ['/admin', 'Admin'],
    ['/admin/orders', 'Admin'],
    ['/admin/orders/2ef4c203-0000-4000-8000-000000000001', 'Admin'],
    ['/admin/ai-usage', 'Admin'],
  ])('should_mark_the_current_link_on_%s', async (path, label) => {
    startTestSession(testAdminProfile);
    renderShell(path);
    const nav = await screen.findByRole('navigation', { name: 'Main' });
    await waitFor(() => {
      expect(within(nav).getByRole('link', { name: label })).toHaveAttribute(
        'aria-current',
        'page',
      );
    });
    const others = within(nav)
      .getAllByRole('link')
      .filter((link) => link.textContent !== label);
    for (const link of others) expect(link).not.toHaveAttribute('aria-current');
  });

  it('should_link_home_from_the_not_found_page', async () => {
    renderShell('/no-such-page');
    const main = await screen.findByRole('main');
    expect(await within(main).findByRole('link', { name: /home/i })).toHaveAttribute('href', '/');
  });

  it('should_render_the_shell_and_sign_in_without_any_request', async () => {
    // Setup fails the test on any unhandled request; only the empty notifications feed is
    // installed, and nothing signed out reads it.
    const { container } = renderShell('/sign-in');
    expect(await screen.findByRole('heading', { level: 1, name: 'Sign in' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Sign in' })).toBeInTheDocument();
    await expectNoA11yViolations(container);
  });

  it('should_show_the_new_notifications_count_on_the_bell', async () => {
    notifications = feedHandler(manyNotifications(2));
    server.use(notifications.handler);
    startTestSession();
    renderShell();
    expect(await screen.findByRole('link', { name: 'Notifications, 2 unread' })).toHaveAttribute(
      'href',
      '/notifications',
    );
  });

  it('should_not_read_notifications_when_signed_out', async () => {
    renderShell();
    await screen.findByRole('link', { name: 'Sign in' });
    await act(async () => {
      await new Promise((resolve) => {
        setTimeout(resolve, 20);
      });
    });
    expect(notifications.requests).toHaveLength(0);
    expect(screen.queryByRole('link', { name: /Notifications/ })).not.toBeInTheDocument();
  });

  it('should_keep_the_header_working_without_a_badge_when_the_read_fails', async () => {
    notifications.answerWith(500);
    startTestSession();
    renderShell();
    await waitFor(() => {
      expect(notifications.requests.length).toBeGreaterThan(0);
    });
    const bell = await screen.findByRole('link', { name: 'Notifications' });
    expect(bell).toHaveAttribute('href', '/notifications');
    expect(screen.getByRole('link', { name: 'Ask assistant' })).toBeVisible();
    expect(screen.getByRole('navigation', { name: 'Main' })).toBeVisible();
  });
});

describe('AppLayout offline banner', () => {
  function setOnline(online: boolean) {
    vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(online);
    act(() => {
      window.dispatchEvent(new Event(online ? 'online' : 'offline'));
    });
  }

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('should_show_the_banner_between_header_and_main_while_offline', async () => {
    renderShell();
    await screen.findByRole('heading', { level: 1 });
    const message = 'You are offline. Changes will not be sent.';
    expect(screen.queryByText(message)).not.toBeInTheDocument();

    setOnline(false);
    const banner = screen.getByText(message).closest('[role="status"]') as HTMLElement;
    const header = screen.getByRole('banner');
    const main = screen.getByRole('main');
    expect(header.compareDocumentPosition(banner) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(banner.compareDocumentPosition(main) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(main).not.toContainElement(banner);

    setOnline(true);
    expect(screen.queryByText(message)).not.toBeInTheDocument();
  });
});
