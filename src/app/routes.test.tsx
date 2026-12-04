import { QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { ReactNode } from 'react';
import { createMemoryRouter, matchRoutes, RouterProvider, type RouteObject } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiError } from '@/shared/api/errors';
import { setSessionNavigator } from '@/shared/api/unauthorized';
import { setErrorReporter } from '@/shared/lib/errorReport';
import { logger } from '@/shared/lib/logger';
import { formatMoney } from '@/shared/lib/money';
import { resetAssistantConversation, useAssistantStore } from '@/shared/store/assistant';
import { clearCart, useCartStore } from '@/shared/store/cart';
import { useUiStore } from '@/shared/store/ui';
import { expectNoA11yViolations } from '@/shared/test/axe';
import { chatStore, failedAnswer, refusal } from '@/shared/test/handlers/assistant';
import { adminProfileFixture, identityHandlers, identityMe } from '@/shared/test/handlers/identity';
import { inventoryHandlers } from '@/shared/test/handlers/inventory';
import {
  notificationDetailHandlers,
  notificationFixture,
  notificationsHandlers,
} from '@/shared/test/handlers/notifications';
import {
  cancelledDetail,
  myOrdersHandlers,
  orderDetailHandlers,
  orderIds,
  orderQueryHandlers,
  PLACED_ORDER_ID,
  placeOrderHandlers,
} from '@/shared/test/handlers/orders';
import { server } from '@/shared/test/server';
import {
  endTestSession,
  resetSession,
  startTestSession,
  testAdminProfile,
  testCustomerProfile,
} from '@/shared/test/session';
import { createQueryClient } from './queryClient';
import layoutSource from './AppLayout.tsx?raw';
import adminPageRouteSource from './AdminPageRoute.tsx?raw';
import adminRouteSource from './AdminRoute.tsx?raw';
import { DEMO_STEPS } from '@/features/demo/copy';
import { buildRoutes, demoLoader, styleguideLoader } from './routes';
import routesSource from './routes.tsx?raw';
import { wireSession } from './sessionWiring';

/**
 * Counts how often the admin modules are evaluated (`loads`) and their components rendered
 * (`renders`), so the guard tests can prove a customer never loads or renders admin code. The real
 * modules are used otherwise.
 */
const adminModule = vi.hoisted(() => ({ loads: 0, renders: 0 }));

function counted<P extends object>(Component: (props: P) => ReactNode) {
  return function Counted(props: P) {
    adminModule.renders += 1;
    return <Component {...props} />;
  };
}

vi.mock('@/features/admin', async (importOriginal) => {
  adminModule.loads += 1;
  const actual = await importOriginal<typeof import('@/features/admin')>();
  return { AdminLayout: counted(actual.AdminLayout) };
});

vi.mock('@/features/admin/pages', async (importOriginal) => {
  adminModule.loads += 1;
  const actual = await importOriginal<typeof import('@/features/admin/pages')>();
  return {
    AdminOverviewPage: counted(actual.AdminOverviewPage),
    AdminOrdersPage: counted(actual.AdminOrdersPage),
    AdminOrderPage: counted(actual.AdminOrderPage),
    AdminUsagePage: counted(actual.AdminUsagePage),
  };
});

function renderAt(
  path: string,
  routes: RouteObject[] = buildRoutes({ loadStyleguide: styleguideLoader }),
) {
  const router = createMemoryRouter(routes, { initialEntries: [path] });
  const view = render(
    <QueryClientProvider client={createQueryClient()}>
      <RouterProvider router={router} />
    </QueryClientProvider>,
  );
  return { ...view, router };
}

function locationOf(router: ReturnType<typeof createMemoryRouter>): string {
  const { pathname, search, hash } = router.state.location;
  return `${pathname}${search}${hash}`;
}

async function signInThroughTheForm() {
  const user = userEvent.setup();
  await user.type(await screen.findByLabelText('Email'), 'customer@example.test');
  await user.type(screen.getByLabelText('Password'), 'fake password 1');
  await user.click(screen.getByRole('button', { name: 'Sign in' }));
}

beforeEach(() => {
  server.use(...inventoryHandlers);
});

afterEach(() => {
  resetSession();
  setErrorReporter(undefined);
  useUiStore.setState({ toasts: [] });
});

describe('app routes', () => {
  it('should_render_the_shop_inside_the_shell', async () => {
    const { container } = renderAt('/');
    expect(await screen.findByRole('heading', { level: 1, name: 'Shop' })).toBeInTheDocument();
    expect(screen.getByRole('banner')).toBeInTheDocument();
    expect(
      within(screen.getByRole('navigation', { name: 'Main' })).getByRole('link', { name: 'Shop' }),
    ).toHaveAttribute('aria-current', 'page');
    expect(await screen.findByText('5 products')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Sign in' })).toBeInTheDocument();
    await expectNoA11yViolations(container);
  });

  it('should_open_a_product_deep_link_without_signing_in', async () => {
    const { container, router } = renderAt('/products/SKU-004');
    expect(
      await screen.findByRole('heading', { level: 1, name: '27-inch Monitor' }),
    ).toBeInTheDocument();
    expect(locationOf(router)).toBe('/products/SKU-004');
    expect(screen.getByRole('link', { name: 'Sign in' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Back to shop' })).toHaveAttribute('href', '/');
    await expectNoA11yViolations(container);
  });

  it('should_show_the_account_menu_when_signed_in', async () => {
    startTestSession();
    renderAt('/');
    expect(
      await screen.findByRole('button', { name: 'Account menu for Ada Lovelace, initials AL' }),
    ).toBeInTheDocument();
  });

  it('should_serve_the_sign_in_page', async () => {
    renderAt('/sign-in');
    expect(await screen.findByRole('heading', { level: 1, name: 'Sign in' })).toBeInTheDocument();
  });

  it('should_open_the_assistant_page_from_the_header', async () => {
    startTestSession();
    const { router } = renderAt('/');
    await userEvent.click(await screen.findByRole('link', { name: 'Ask assistant' }));
    expect(
      await screen.findByRole('heading', { level: 1, name: 'Order assistant' }),
    ).toBeInTheDocument();
    expect(router.state.location.pathname).toBe('/assistant');
  });

  it('should_render_the_assistant_page_with_its_title_when_signed_in', async () => {
    startTestSession();
    const { container } = renderAt('/assistant');
    expect(
      await screen.findByRole('heading', { level: 1, name: 'Order assistant' }),
    ).toBeInTheDocument();
    expect(document.title).toBe('Order assistant | Parcel');
    await expectNoA11yViolations(container);
  });

  it('should_send_a_signed_out_visitor_from_the_assistant_to_sign_in_with_the_return_path', async () => {
    setSessionNavigator(() => Promise.resolve());
    const { router } = renderAt('/assistant');
    expect(await screen.findByRole('heading', { level: 1, name: 'Sign in' })).toBeInTheDocument();
    expect(locationOf(router)).toBe('/sign-in?returnTo=%2Fassistant');
  });

  it('should_keep_orders_products_and_notifications_working_when_the_assistant_fails', async () => {
    vi.spyOn(logger, 'warn').mockImplementation(() => undefined);
    startTestSession();
    const store = chatStore();
    server.use(...store.handlers);
    store.nextReply(failedAnswer('LLM_UNAVAILABLE'));
    useAssistantStore.getState().openConversation(store.addConversation().id);
    const { router } = renderAt('/assistant');
    const user = userEvent.setup();
    await user.type(
      await screen.findByRole('textbox', { name: 'Message the assistant' }),
      'Where is my order?{Enter}',
    );
    expect(
      await screen.findByText(/The assistant is not available right now./),
    ).toBeInTheDocument();
    store.nextReply(refusal(503, 'UNAVAILABLE'));
    await user.type(screen.getByRole('textbox', { name: 'Message the assistant' }), 'Again{Enter}');
    await waitFor(() => {
      expect(screen.getAllByText(/The assistant is not available right now./)).toHaveLength(2);
    });

    for (const [path, heading] of [
      ['/orders', 'Your orders'],
      ['/', 'Shop'],
      ['/products/SKU-004', '27-inch Monitor'],
      ['/notifications', 'Notifications'],
    ] as const) {
      await router.navigate(path);
      expect(await screen.findByRole('heading', { level: 1, name: heading })).toBeInTheDocument();
      expect(screen.queryByRole('heading', { name: "This page couldn't be shown" })).toBeNull();
    }
    resetAssistantConversation();
  });

  it('should_load_the_assistant_only_lazily', () => {
    const staticImport = /^import[^;]*from\s+'@\/features\/assistant/m;
    expect(routesSource).not.toMatch(staticImport);
    expect(layoutSource).not.toMatch(staticImport);
    expect(routesSource).toContain("import('@/features/assistant/pages')");
  });

  it('should_show_queued_toasts', async () => {
    useUiStore.getState().pushToast({ tone: 'success', title: 'Order placed' });
    renderAt('/');
    expect(await screen.findByText('Order placed')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Dismiss: Order placed' }));
    expect(screen.queryByText('Order placed')).not.toBeInTheDocument();
  });

  it('should_show_a_404_with_a_way_back', async () => {
    const { container } = renderAt('/no/such/page');
    expect(
      await screen.findByRole('heading', { level: 1, name: 'Page not found' }),
    ).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Go to the home page' })).toHaveAttribute('href', '/');
    await expectNoA11yViolations(container);
  });

  it('should_not_serve_the_styleguide_when_excluded', async () => {
    renderAt('/styleguide', buildRoutes());
    expect(await screen.findByRole('heading', { name: 'Page not found' })).toBeInTheDocument();
  });

  it('should_render_every_primitive_on_the_styleguide', async () => {
    renderAt('/styleguide');
    expect(
      await screen.findByRole('heading', { level: 1, name: 'Styleguide' }),
    ).toBeInTheDocument();
    for (const name of [
      'Tokens',
      'Button',
      'Form fields',
      'Tabs',
      'Updating indicator',
      'Status badge',
      'Stock badge',
      'Pagination',
      'Loading, empty and error states',
      'Toast',
      'Dialog',
      'Product plate',
      'Product grid',
      'Order rail',
      'Approval card',
      'App header',
    ]) {
      expect(screen.getByRole('heading', { level: 2, name })).toBeInTheDocument();
    }
    const dialogSection = screen.getByRole('heading', { level: 2, name: 'Dialog' }).parentElement;
    if (!dialogSection) throw new Error('missing dialog section');
    await userEvent.click(within(dialogSection).getByRole('button', { name: 'Cancel order' }));
    expect(screen.getByRole('dialog', { name: 'Cancel this order?' })).toBeInTheDocument();
    await userEvent.keyboard('{Escape}');
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });
});

/**
 * Every route's browser tab title (specs/008 contracts/ui.md § Page titles): the page name alone
 * while loading or on failure, and the item part once the data is known.
 */
describe('page titles', () => {
  async function expectTitle(title: string) {
    await waitFor(() => {
      expect(document.title).toBe(title);
    });
  }

  it.each([
    ['/', 'Shop | Parcel'],
    ['/sign-in', 'Sign in | Parcel'],
    ['/register', 'Create an account | Parcel'],
    ['/no/such/page', 'Page not found | Parcel'],
    ['/styleguide', 'Styleguide | Parcel'],
  ])('should_title_the_public_page_%s', async (path, title) => {
    renderAt(path);
    await expectTitle(title);
  });

  it('should_title_the_product_page_with_the_product_name', async () => {
    renderAt('/products/SKU-004');
    expect(
      await screen.findByRole('heading', { level: 1, name: '27-inch Monitor' }),
    ).toBeInTheDocument();
    await expectTitle('27-inch Monitor | Parcel');
  });

  it('should_title_the_cart_page', async () => {
    startTestSession();
    renderAt('/cart');
    await expectTitle('Cart | Parcel');
  });

  it('should_title_the_orders_page', async () => {
    startTestSession();
    server.use(myOrdersHandlers.mixed().handler);
    renderAt('/orders');
    await expectTitle('Orders | Parcel');
  });

  it('should_title_the_order_detail_page_with_its_short_id', async () => {
    startTestSession();
    server.use(orderDetailHandlers.confirmed().handler);
    renderAt(`/orders/${orderIds.confirmed}`);
    await expectTitle('Order BBBBBBBB | Parcel');
  });

  it('should_title_the_order_detail_page_without_an_id_when_the_order_fails_to_load', async () => {
    startTestSession();
    server.use(orderDetailHandlers.notFound().handler);
    renderAt(`/orders/${orderIds.missing}`);
    await expectTitle('Order | Parcel');
    // Still the page name alone once the failure has settled.
    expect(await screen.findByRole('heading', { level: 1 })).toBeInTheDocument();
    expect(document.title).toBe('Order | Parcel');
  });

  it('should_title_the_order_placed_page_with_its_short_id', async () => {
    startTestSession();
    server.use(orderQueryHandlers.pending().handler);
    renderAt(`/orders/placed/${PLACED_ORDER_ID}`);
    await expectTitle('Order placed 7C9E6679 | Parcel');
  });

  it('should_title_the_notifications_page', async () => {
    startTestSession();
    server.use(notificationsHandlers.items([]).handler);
    renderAt('/notifications');
    await expectTitle('Notifications | Parcel');
  });

  it('should_title_the_notification_detail_page_with_its_type', async () => {
    startTestSession();
    const item = notificationFixture({ type: 'ORDER_CONFIRMED' });
    server.use(notificationDetailHandlers.one([item]).handler);
    renderAt(`/notifications/${item.id}`);
    await expectTitle('Order confirmed | Parcel');
  });
});

/** The demo guide exists only when `loadDemo` is passed (VITE_DEMO_MODE, specs/008 research R9). */
describe('demo guide route', () => {
  it('should_serve_the_guide_publicly_when_demo_mode_is_on', async () => {
    const { container } = renderAt('/demo', buildRoutes({ loadDemo: demoLoader }));
    expect(
      await screen.findByRole('heading', { level: 1, name: 'Demo guide' }),
    ).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Sign in' })).toBeInTheDocument();
    await waitFor(() => {
      expect(document.title).toBe('Demo guide | Parcel');
    });
    await expectNoA11yViolations(container);
  });

  it('should_show_page_not_found_when_demo_mode_is_off', async () => {
    renderAt('/demo', buildRoutes());
    expect(
      await screen.findByRole('heading', { level: 1, name: 'Page not found' }),
    ).toBeInTheDocument();
  });

  it('should_link_every_step_to_a_real_route', () => {
    const routes = buildRoutes();
    for (const step of DEMO_STEPS) {
      const matched = matchRoutes(routes, step.link.to) ?? [];
      expect(matched.at(-1)?.route.path, step.link.to).not.toBe('*');
      expect(matched.length, step.link.to).toBeGreaterThan(0);
    }
  });

  it('should_add_no_link_to_the_guide_in_the_shell', async () => {
    renderAt('/', buildRoutes({ loadDemo: demoLoader }));
    expect(await screen.findByRole('heading', { level: 1, name: 'Shop' })).toBeInTheDocument();
    expect(document.querySelector('a[href="/demo"]')).toBeNull();
  });
});

describe('route protection', () => {
  it('should_send_a_deep_link_through_sign_in_and_back_to_the_exact_path', async () => {
    server.use(...identityHandlers);
    setSessionNavigator(() => Promise.resolve());
    const { router } = renderAt('/orders?page=2#top');
    expect(await screen.findByRole('heading', { level: 1, name: 'Sign in' })).toBeInTheDocument();
    expect(locationOf(router)).toBe('/sign-in?returnTo=%2Forders%3Fpage%3D2%23top');
    await signInThroughTheForm();
    expect(
      await screen.findByRole('heading', { level: 1, name: 'Your orders' }),
    ).toBeInTheDocument();
    expect(locationOf(router)).toBe('/orders?page=2#top');
  });

  it.each([
    ['an absolute URL', 'https://evil.example/orders'],
    ['a protocol-relative URL', '//evil.example'],
    ['the sign-in page', '/sign-in'],
    ['an unknown path', '/no/such/page'],
  ])('should_land_home_after_sign_in_when_the_return_path_is_%s', async (_label, returnTo) => {
    server.use(...identityHandlers);
    const { router } = renderAt(`/sign-in?returnTo=${encodeURIComponent(returnTo)}`);
    await signInThroughTheForm();
    expect(await screen.findByRole('heading', { level: 1, name: 'Shop' })).toBeInTheDocument();
    expect(locationOf(router)).toBe('/');
  });

  it.each(['/sign-in?returnTo=%2Fcart', '/register?returnTo=%2Fcart'])(
    'should_send_a_signed_in_visit_to_%s_on_to_the_return_path',
    async (path) => {
      startTestSession();
      const { router } = renderAt(path);
      expect(
        await screen.findByRole('heading', { level: 1, name: 'Your cart' }),
      ).toBeInTheDocument();
      expect(locationOf(router)).toBe('/cart');
    },
  );

  it.each([
    ['/orders', 'Your orders'],
    ['/cart', 'Your cart'],
    ['/notifications', 'Notifications'],
  ])('should_show_%s_to_a_signed_in_customer', async (path, heading) => {
    startTestSession();
    renderAt(path);
    expect(await screen.findByRole('heading', { level: 1, name: heading })).toBeInTheDocument();
  });

  describe('the order detail screen', () => {
    const path = `/orders/${orderIds.confirmed}`;

    it('should_send_a_signed_out_visit_through_sign_in_and_back', async () => {
      server.use(...identityHandlers, orderDetailHandlers.confirmed().handler);
      setSessionNavigator(() => Promise.resolve());
      const { router } = renderAt(path);
      expect(await screen.findByRole('heading', { level: 1, name: 'Sign in' })).toBeInTheDocument();
      expect(locationOf(router)).toBe(`/sign-in?returnTo=${encodeURIComponent(path)}`);
      await signInThroughTheForm();
      expect(
        await screen.findByRole('heading', { level: 1, name: 'Order BBBBBBBB' }),
      ).toBeInTheDocument();
      expect(locationOf(router)).toBe(path);
    });

    it('should_show_the_order_to_a_signed_in_customer', async () => {
      startTestSession();
      server.use(orderDetailHandlers.confirmed().handler);
      const { container } = renderAt(path);
      expect(
        await screen.findByRole('heading', { level: 1, name: 'Order BBBBBBBB' }),
      ).toBeInTheDocument();
      expect(await screen.findByText('USB-C Hub')).toBeInTheDocument();
      await expectNoA11yViolations(container);
    });
  });

  describe('the notification detail screen', () => {
    const item = notificationFixture({ type: 'ORDER_CONFIRMED' });
    const path = `/notifications/${item.id}`;

    it('should_send_a_signed_out_visit_through_sign_in_and_back', async () => {
      server.use(...identityHandlers, notificationDetailHandlers.one([item]).handler);
      setSessionNavigator(() => Promise.resolve());
      const { router } = renderAt(path);
      expect(await screen.findByRole('heading', { level: 1, name: 'Sign in' })).toBeInTheDocument();
      expect(locationOf(router)).toBe(`/sign-in?returnTo=${encodeURIComponent(path)}`);
      await signInThroughTheForm();
      expect(
        await screen.findByRole('heading', { level: 1, name: 'Order confirmed' }),
      ).toBeInTheDocument();
      expect(locationOf(router)).toBe(path);
    });

    it('should_show_the_notification_to_a_signed_in_customer', async () => {
      startTestSession();
      server.use(notificationDetailHandlers.one([item]).handler);
      const { container } = renderAt(path);
      expect(
        await screen.findByRole('heading', { level: 1, name: 'Order confirmed' }),
      ).toBeInTheDocument();
      await expectNoA11yViolations(container);
    });
  });

  describe('the order placed screen', () => {
    const path = `/orders/placed/${PLACED_ORDER_ID}`;

    it('should_send_a_signed_out_visit_through_sign_in_and_back', async () => {
      server.use(...identityHandlers, orderQueryHandlers.pending().handler);
      setSessionNavigator(() => Promise.resolve());
      const { router } = renderAt(path);
      expect(await screen.findByRole('heading', { level: 1, name: 'Sign in' })).toBeInTheDocument();
      expect(locationOf(router)).toBe(`/sign-in?returnTo=${encodeURIComponent(path)}`);
      await signInThroughTheForm();
      expect(
        await screen.findByRole('heading', { level: 1, name: 'Order placed' }),
      ).toBeInTheDocument();
      expect(locationOf(router)).toBe(path);
    });

    it('should_show_the_placed_order_to_a_signed_in_customer', async () => {
      startTestSession();
      server.use(orderQueryHandlers.pending().handler);
      const { container } = renderAt(path);
      expect(
        await screen.findByRole('heading', { level: 1, name: 'Order placed' }),
      ).toBeInTheDocument();
      expect(await screen.findByText('Pending')).toBeInTheDocument();
      expect(screen.queryByRole('heading', { name: 'Your orders' })).not.toBeInTheDocument();
      await expectNoA11yViolations(container);
    });
  });

  describe('the cart across sign-in', () => {
    const mouse = {
      productId: 'SKU-001',
      name: 'Wireless Mouse',
      available: 10,
      unitPrice: { amount: 24.99, currency: 'EUR' },
    };
    const monitor = {
      productId: 'SKU-004',
      name: '27-inch Monitor',
      available: 5,
      unitPrice: { amount: 229, currency: 'EUR' },
    };
    let unwire: () => void = () => undefined;

    afterEach(() => {
      unwire();
      unwire = () => undefined;
      clearCart();
    });

    function renderWired(path: string) {
      server.use(...identityHandlers);
      setSessionNavigator(() => Promise.resolve());
      const queryClient = createQueryClient();
      unwire = wireSession(queryClient);
      const router = createMemoryRouter(buildRoutes(), { initialEntries: [path] });
      render(
        <QueryClientProvider client={queryClient}>
          <RouterProvider router={router} />
        </QueryClientProvider>,
      );
      return router;
    }

    async function expectTheSameLines() {
      expect(
        await screen.findByRole('heading', { level: 1, name: 'Your cart' }),
      ).toBeInTheDocument();
      expect(screen.getByRole('spinbutton', { name: 'Quantity of Wireless Mouse' })).toHaveValue(2);
      expect(screen.getByRole('spinbutton', { name: 'Quantity of 27-inch Monitor' })).toHaveValue(
        3,
      );
    }

    it('should_keep_a_visitors_cart_through_sign_in_and_back_to_the_cart', async () => {
      useCartStore.getState().add(mouse, 2);
      useCartStore.getState().add(monitor, 3);
      const router = renderWired('/cart');

      expect(await screen.findByRole('heading', { level: 1, name: 'Sign in' })).toBeInTheDocument();
      expect(locationOf(router)).toBe('/sign-in?returnTo=%2Fcart');
      await signInThroughTheForm();

      await expectTheSameLines();
      expect(locationOf(router)).toBe('/cart');
      expect(useCartStore.getState().owner).toBe(testCustomerProfile.userId);
    });

    it('should_place_an_order_from_the_cart_and_open_the_placed_screen', async () => {
      const placed = placeOrderHandlers.created();
      server.use(placed.handler, orderQueryHandlers.pending().handler);
      startTestSession();
      useCartStore.getState().add(mouse, 2);
      const router = renderWired('/cart');

      const summary = await screen.findByRole('region', { name: 'Order summary' });
      const place = within(summary).getByRole('button', { name: 'Place order' });
      await waitFor(() => {
        expect(place).toBeEnabled();
      });
      await userEvent.click(place);

      expect(
        await screen.findByRole('heading', { level: 1, name: 'Order placed' }),
      ).toBeInTheDocument();
      expect(locationOf(router)).toBe(`/orders/placed/${PLACED_ORDER_ID}`);
      expect(
        await screen.findByText(`Total ${formatMoney({ amount: 39.98, currency: 'EUR' })}`),
      ).toBeInTheDocument();
      expect(useCartStore.getState().lines).toEqual([]);
      expect(placed.requests).toHaveLength(1);
      expect(placed.requests[0]?.body).toEqual({
        items: [{ productId: 'SKU-001', quantity: 2, unitPrice: 24.99 }],
      });
    });

    it('should_keep_the_cart_through_a_401_while_placing_and_sign_in_again', async () => {
      const placed = placeOrderHandlers.unauthorized();
      server.use(placed.handler);
      startTestSession();
      useCartStore.getState().add(mouse, 2);
      useCartStore.getState().add(monitor, 3);
      const router = renderWired('/cart');
      setSessionNavigator(async (to) => {
        await router.navigate(to);
      });

      const place = await screen.findByRole('button', { name: 'Place order' });
      await waitFor(() => {
        expect(place).toBeEnabled();
      });
      await userEvent.click(place);

      expect(await screen.findByRole('heading', { level: 1, name: 'Sign in' })).toBeInTheDocument();
      expect(locationOf(router)).toBe('/sign-in?returnTo=%2Fcart');
      await signInThroughTheForm();

      await expectTheSameLines();
      expect(locationOf(router)).toBe('/cart');
      expect(placed.requests).toHaveLength(1);
    });

    it('should_give_the_same_customer_the_same_cart_after_the_session_expired', async () => {
      startTestSession();
      useCartStore.getState().add(mouse, 2);
      useCartStore.getState().add(monitor, 3);
      endTestSession('expired');
      const router = renderWired('/cart');

      expect(await screen.findByRole('heading', { level: 1, name: 'Sign in' })).toBeInTheDocument();
      await signInThroughTheForm();

      await expectTheSameLines();
      expect(locationOf(router)).toBe('/cart');
    });
  });

  describe('the admin area (US-07)', () => {
    const ADMIN_ORDER_ID = '2ef4c203-0000-4000-8000-000000000001';

    it('should_open_the_overview_with_the_sub_navigation_to_an_administrator', async () => {
      startTestSession(testAdminProfile);
      const { container } = renderAt('/admin');
      expect(await screen.findByRole('heading', { level: 1, name: 'Admin' })).toBeInTheDocument();
      const nav = screen.getByRole('navigation', { name: 'Admin' });
      expect(within(nav).getByRole('link', { name: 'Overview' })).toHaveAttribute(
        'aria-current',
        'page',
      );
      await waitFor(() => {
        expect(document.title).toBe('Admin overview | Parcel');
      });
      await expectNoA11yViolations(container);
    });

    it.each([
      ['/admin/orders', 'All orders', 'All orders | Parcel', 'Orders'],
      [
        `/admin/orders/${ADMIN_ORDER_ID}`,
        'Order 2EF4C203',
        'Admin order 2EF4C203 | Parcel',
        'Orders',
      ],
      ['/admin/ai-usage', 'AI usage', 'AI usage | Parcel', 'AI usage'],
    ])('should_render_%s_with_its_heading_and_title', async (path, heading, title, current) => {
      startTestSession(testAdminProfile);
      // The order page adds its short id to the title only once the order has loaded.
      server.use(
        orderDetailHandlers.order({ ...cancelledDetail, orderId: ADMIN_ORDER_ID }).handler,
      );
      renderAt(path);
      expect(await screen.findByRole('heading', { level: 1, name: heading })).toBeInTheDocument();
      await waitFor(() => {
        expect(document.title).toBe(title);
      });
      const nav = screen.getByRole('navigation', { name: 'Admin' });
      expect(within(nav).getByRole('link', { name: current })).toHaveAttribute(
        'aria-current',
        'page',
      );
    });

    it('should_show_the_not_found_page_for_an_unknown_admin_address', async () => {
      startTestSession(testAdminProfile);
      renderAt('/admin/x');
      expect(
        await screen.findByRole('heading', { level: 1, name: 'Page not found' }),
      ).toBeInTheDocument();
      expect(screen.queryByRole('navigation', { name: 'Admin' })).not.toBeInTheDocument();
    });

    it('should_reach_the_admin_screens_only_through_react_lazy', () => {
      const staticImport = /^import[^;]*from\s+'@\/features\/admin/m;
      expect(routesSource).not.toMatch(staticImport);
      expect(layoutSource).not.toMatch(staticImport);
      expect(routesSource).not.toContain("import('@/features/admin");
      expect(adminRouteSource).toContain("import('@/features/admin')");
      expect(adminPageRouteSource).toContain("import('@/features/admin/pages')");
    });
  });
});

/**
 * US-07 guard (spec US3): a customer sees "You do not have access" on every admin address, with
 * no admin request and no admin module loaded or rendered; signed out, every address goes through
 * sign-in and back.
 */
describe('admin guard (US-07)', () => {
  const ADMIN_PATHS = [
    '/admin',
    '/admin/orders',
    '/admin/orders/2ef4c203-0000-4000-8000-000000000001',
    '/admin/ai-usage',
  ];
  let requested: string[];

  beforeEach(() => {
    requested = [];
    server.events.on('request:start', ({ request }) => {
      requested.push(new URL(request.url).pathname);
    });
  });

  afterEach(() => {
    server.events.removeAllListeners();
  });

  it.each(ADMIN_PATHS)('should_tell_a_customer_they_have_no_access_to_%s', async (path) => {
    startTestSession();
    const before = { ...adminModule };
    const { container, router } = renderAt(path);
    expect(
      await screen.findByRole('heading', { level: 1, name: 'You do not have access' }),
    ).toBeInTheDocument();
    expect(
      screen.getByText(
        'This page is for administrators. If you think you should have access, ask an administrator.',
      ),
    ).toBeInTheDocument();
    await waitFor(() => {
      expect(document.title).toBe('No access | Parcel');
    });
    expect(locationOf(router)).toBe(path);
    expect(screen.queryByRole('navigation', { name: 'Admin' })).not.toBeInTheDocument();
    expect(requested.filter((p) => p === '/api/graphql' || p.startsWith('/api/ai/usage'))).toEqual(
      [],
    );
    expect(adminModule).toEqual(before);
    await expectNoA11yViolations(container);
  });

  it.each(ADMIN_PATHS)(
    'should_send_a_signed_out_visit_to_%s_through_sign_in_and_back',
    async (path) => {
      server.use(identityMe(adminProfileFixture), ...identityHandlers);
      setSessionNavigator(() => Promise.resolve());
      const rendersBefore = adminModule.renders;
      const { router } = renderAt(path);
      expect(await screen.findByRole('heading', { level: 1, name: 'Sign in' })).toBeInTheDocument();
      expect(locationOf(router)).toBe(`/sign-in?returnTo=${encodeURIComponent(path)}`);
      expect(adminModule.renders).toBe(rendersBefore);
      await signInThroughTheForm();
      expect(await screen.findByRole('navigation', { name: 'Admin' })).toBeInTheDocument();
      expect(locationOf(router)).toBe(path);
    },
  );

  it('should_load_and_render_the_admin_modules_for_an_administrator', async () => {
    startTestSession(testAdminProfile);
    const rendersBefore = adminModule.renders;
    renderAt('/admin/orders');
    expect(
      await screen.findByRole('heading', { level: 1, name: 'All orders' }),
    ).toBeInTheDocument();
    expect(adminModule.renders).toBeGreaterThan(rendersBefore);
  });
});

describe('route error boundary', () => {
  function Boom(): never {
    throw new ApiError({ status: 500, code: 'HTTP_500', messageKey: 'server', requestId: 'req-7' });
  }

  it('should_contain_a_failing_route_and_report_it_with_its_request_id', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const reporter = vi.fn();
    setErrorReporter(reporter);
    const routes = buildRoutes();
    routes[0]?.children?.push({
      path: 'boom',
      Component: Boom,
      ErrorBoundary: routes[0].ErrorBoundary,
    });
    const { container } = renderAt('/boom', routes);
    expect(
      await screen.findByRole('heading', { name: "This page couldn't be shown" }),
    ).toBeInTheDocument();
    expect(screen.getByRole('banner')).toBeInTheDocument();
    expect(screen.getByText('req-7')).toBeInTheDocument();
    expect(reporter).toHaveBeenCalledWith(
      expect.objectContaining({ source: 'route-boundary', requestId: 'req-7' }),
    );
    await expectNoA11yViolations(container);
  });
});
