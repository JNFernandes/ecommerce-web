import type { Locator, Page } from '@playwright/test';
import { ADMIN_ORDERS, mockAdminOrders, mockUsage } from './admin';
import { mockAssistant } from './assistant';
import { mockInventory, SEEDED_PRODUCTS } from './inventory';
import { feedNotificationId, mockNotificationsFeed } from './notifications';
import { mockOrderReads, mockOrders, ORDER_IDS, PLACED_ORDER_ID } from './orders';

/**
 * Every route of the app in its main state, for the accessibility, layout and title sweep
 * (specs/008 data-model.md § Sweep route, research R14). Signed-in routes are reached through the
 * real sign-in form with Identity mocked (`as`), never through a bypass. Titles follow
 * contracts/ui.md § Page titles. Every id is fake.
 */
export interface SweepRoute {
  /** Used in failure messages. */
  readonly name: string;
  /** A concrete address with fake ids. */
  readonly path: string;
  /** Who is signed in: Identity is mocked for that profile and the sign-in form is filled. */
  readonly as: 'guest' | 'customer' | 'admin';
  /** The service mocks the page needs, from `e2e/support/*` (an unmocked `/api` call fails). */
  readonly mocks: (page: Page) => Promise<void>;
  /** The element that shows the main state has rendered. */
  readonly ready: (page: Page) => Locator;
  /** The expected `document.title`. */
  readonly title: string;
  /** `demo` only for `/demo`, which exists only in a demo-mode build. */
  readonly project: 'sweep' | 'demo';
}

/** `shortOrderId` of shared/lib/orders: the first 8 characters, upper-cased. */
const short = (orderId: string) => orderId.slice(0, 8).toUpperCase();

const none = () => Promise.resolve();
const h1 = (name: string) => (page: Page) => page.getByRole('heading', { level: 1, name });

const product = SEEDED_PRODUCTS[0];
const adminOrderId = ADMIN_ORDERS[0]?.orderId ?? '';

async function catalog(page: Page) {
  await mockInventory(page);
}

export const SWEEP_ROUTES: readonly SweepRoute[] = [
  {
    name: 'shop',
    path: '/',
    as: 'guest',
    mocks: catalog,
    ready: (page) => page.getByText('5 products'),
    title: 'Shop | Parcel',
    project: 'sweep',
  },
  {
    name: 'product',
    path: `/products/${product.id}`,
    as: 'guest',
    mocks: catalog,
    ready: h1(product.name),
    title: `${product.name} | Parcel`,
    project: 'sweep',
  },
  {
    name: 'cart',
    path: '/cart',
    as: 'customer',
    mocks: catalog,
    ready: h1('Your cart'),
    title: 'Cart | Parcel',
    project: 'sweep',
  },
  {
    name: 'order placed',
    path: `/orders/placed/${PLACED_ORDER_ID}`,
    as: 'customer',
    mocks: async (page) => {
      await mockOrders(page);
    },
    ready: (page) => page.getByText('Pending', { exact: true }),
    title: `Order placed ${short(PLACED_ORDER_ID)} | Parcel`,
    project: 'sweep',
  },
  {
    name: 'orders',
    path: '/orders',
    as: 'customer',
    mocks: async (page) => {
      await mockOrderReads(page, { autoConfirm: false });
    },
    ready: (page) =>
      page
        .getByRole('tabpanel')
        .getByRole('link', { name: `Order ${short(ORDER_IDS.confirmed)},`, exact: false }),
    title: 'Orders | Parcel',
    project: 'sweep',
  },
  {
    name: 'order detail',
    path: `/orders/${ORDER_IDS.confirmed}`,
    as: 'customer',
    mocks: async (page) => {
      await mockInventory(page);
      await mockOrderReads(page, { autoConfirm: false });
    },
    ready: (page) => page.getByRole('list', { name: 'Order timeline' }),
    title: `Order ${short(ORDER_IDS.confirmed)} | Parcel`,
    project: 'sweep',
  },
  {
    name: 'notifications',
    path: '/notifications',
    as: 'customer',
    mocks: async (page) => {
      await mockNotificationsFeed(page);
    },
    ready: h1('Notifications'),
    title: 'Notifications | Parcel',
    project: 'sweep',
  },
  {
    name: 'notification detail',
    path: `/notifications/${feedNotificationId(2)}`,
    as: 'customer',
    mocks: async (page) => {
      await mockNotificationsFeed(page);
    },
    ready: h1('Order confirmed'),
    title: 'Order confirmed | Parcel',
    project: 'sweep',
  },
  {
    name: 'assistant',
    path: '/assistant',
    as: 'customer',
    mocks: async (page) => {
      await mockAssistant(page);
    },
    ready: h1('Order assistant'),
    title: 'Order assistant | Parcel',
    project: 'sweep',
  },
  {
    name: 'admin overview',
    path: '/admin',
    as: 'admin',
    mocks: async (page) => {
      await mockAdminOrders(page);
      await mockUsage(page);
    },
    ready: h1('Admin'),
    title: 'Admin overview | Parcel',
    project: 'sweep',
  },
  {
    name: 'admin orders',
    path: '/admin/orders',
    as: 'admin',
    mocks: async (page) => {
      await mockAdminOrders(page);
    },
    ready: (page) =>
      page.getByRole('region', { name: 'All orders table' }).locator('tbody tr').first(),
    title: 'All orders | Parcel',
    project: 'sweep',
  },
  {
    name: 'admin order',
    path: `/admin/orders/${adminOrderId}`,
    as: 'admin',
    mocks: async (page) => {
      await mockAdminOrders(page);
    },
    ready: (page) => page.getByRole('region', { name: 'Order items table' }),
    title: `Admin order ${short(adminOrderId)} | Parcel`,
    project: 'sweep',
  },
  {
    name: 'admin AI usage',
    path: '/admin/ai-usage',
    as: 'admin',
    mocks: async (page) => {
      await mockUsage(page);
    },
    ready: h1('AI usage'),
    title: 'AI usage | Parcel',
    project: 'sweep',
  },
  {
    name: 'sign-in',
    path: '/sign-in',
    as: 'guest',
    mocks: none,
    ready: h1('Sign in'),
    title: 'Sign in | Parcel',
    project: 'sweep',
  },
  {
    name: 'register',
    path: '/register',
    as: 'guest',
    mocks: none,
    ready: h1('Create an account'),
    title: 'Create an account | Parcel',
    project: 'sweep',
  },
  {
    name: '404',
    path: '/no/such/page',
    as: 'guest',
    mocks: none,
    ready: h1('Page not found'),
    title: 'Page not found | Parcel',
    project: 'sweep',
  },
  {
    name: 'not authorized',
    path: '/admin',
    as: 'customer',
    mocks: none,
    ready: h1('You do not have access'),
    title: 'No access | Parcel',
    project: 'sweep',
  },
  {
    name: 'demo',
    path: '/demo',
    as: 'guest',
    mocks: none,
    ready: h1('Demo guide'),
    title: 'Demo guide | Parcel',
    project: 'demo',
  },
];
