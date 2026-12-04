import type { ComponentType } from 'react';
import type { RouteObject } from 'react-router';
import { AdminPageRoute } from './AdminPageRoute';
import { AdminRoute } from './AdminRoute';
import { AppLayout } from './AppLayout';
import { GuestOnly } from './guards/GuestOnly';
import { RequireRole } from './guards/RequireRole';
import { RequireSession } from './guards/RequireSession';
import { NotFoundPage } from './pages/NotFoundPage';
import { resolveReturnPath } from './resolveReturnPath';
import { RouteError } from './RouteError';

export interface RouteOptions {
  /**
   * Loads the development-only styleguide. Pass it only in development builds, so production
   * bundles contain neither the route nor its chunk.
   */
  readonly loadStyleguide?: (() => Promise<ComponentType>) | undefined;
  /**
   * Loads the demo guide. Pass it only when `VITE_DEMO_MODE === 'true'`, so other builds contain
   * neither the route nor its chunk and `/demo` is the 404 page (specs/008 research R9).
   */
  readonly loadDemo?: (() => Promise<ComponentType>) | undefined;
}

type LazyLoad = () => Promise<object>;

/**
 * A route chunk that fails to load (offline, or a newer deploy removed it) must still show the
 * route's own error state. React Router records a rejected `lazy` but renders nothing for that
 * route, which left the page blank (docs/ui-audit.md F-14). A failed load therefore resolves to a
 * component that throws the load error, so the route's `RouteError` shows it inside the layout.
 */
function settle(lazy: LazyLoad): LazyLoad {
  return async () => {
    try {
      return await lazy();
    } catch (error) {
      return {
        Component: function FailedToLoad(): never {
          throw error;
        },
      };
    }
  };
}

/** `routes` with every function `lazy` settled (see `settle`). */
function settleLazyRoutes(routes: RouteObject[]): RouteObject[] {
  return routes.map((route) => {
    const settled = typeof route.lazy === 'function' ? { lazy: settle(route.lazy) } : {};
    if (route.index) return { ...route, ...settled };
    const children = route.children ? { children: settleLazyRoutes(route.children) } : {};
    return { ...route, ...settled, ...children };
  });
}

/**
 * The route table (data-model.md "Route classes"). Every route is code-split and has its own error
 * boundary (principles IV and IX). Guards are layout routes: `GuestOnly` around sign-in and
 * register, `RequireSession` around the signed-in pages, and `RequireRole` around admin.
 */
export function buildRoutes({ loadStyleguide, loadDemo }: RouteOptions = {}): RouteObject[] {
  // Where sign-in lands: a safe path that this very table can show (unknown paths → `/`).
  const resolve = (candidate: string | null): string => resolveReturnPath(candidate, routes);
  const children: RouteObject[] = [
    {
      index: true,
      ErrorBoundary: RouteError,
      lazy: async () => ({ Component: (await import('@/features/catalog/pages')).ShopPage }),
    },
    {
      // Public and deep-linkable: anyone can open a product (specs/002-catalog).
      path: 'products/:productId',
      ErrorBoundary: RouteError,
      lazy: async () => ({ Component: (await import('@/features/catalog/pages')).ProductPage }),
    },
    {
      element: <GuestOnly resolveReturnPath={resolve} />,
      ErrorBoundary: RouteError,
      children: [
        {
          path: 'sign-in',
          ErrorBoundary: RouteError,
          lazy: async () => {
            const { SignInPage } = await import('@/features/auth/pages');
            return { element: <SignInPage resolveReturnPath={resolve} /> };
          },
        },
        {
          path: 'register',
          ErrorBoundary: RouteError,
          lazy: async () => {
            const { RegisterPage } = await import('@/features/auth/pages');
            return { element: <RegisterPage resolveReturnPath={resolve} /> };
          },
        },
      ],
    },
    {
      Component: RequireSession,
      ErrorBoundary: RouteError,
      children: [
        {
          // Reads a just-placed order; never places one (specs/003-cart-checkout).
          path: 'orders/placed/:orderId',
          ErrorBoundary: RouteError,
          lazy: async () => ({
            Component: (await import('@/features/checkout/pages')).OrderPlacedPage,
          }),
        },
        {
          // One order of the customer (specs/004-my-orders); the placed route above ranks first.
          path: 'orders/:orderId',
          ErrorBoundary: RouteError,
          lazy: async () => ({
            Component: (await import('@/features/orders/pages')).OrderDetailPage,
          }),
        },
        {
          path: 'orders',
          ErrorBoundary: RouteError,
          lazy: async () => ({ Component: (await import('@/features/orders/pages')).OrdersPage }),
        },
        {
          // The cart and the checkout are separate features joined here (research R6).
          path: 'cart',
          ErrorBoundary: RouteError,
          lazy: async () => {
            const [{ CartPage }, { CheckoutPanel }] = await Promise.all([
              import('@/features/cart'),
              import('@/features/checkout'),
            ]);
            return {
              element: <CartPage renderCheckout={(cart) => <CheckoutPanel cart={cart} />} />,
            };
          },
        },
        {
          path: 'notifications',
          ErrorBoundary: RouteError,
          lazy: async () => ({
            Component: (await import('@/features/notifications/pages')).NotificationsPage,
          }),
        },
        {
          path: 'notifications/:notificationId',
          ErrorBoundary: RouteError,
          lazy: async () => ({
            Component: (await import('@/features/notifications/pages')).NotificationDetailPage,
          }),
        },
        {
          // The order assistant (specs/006-assistant-approval): its own chunk, signed in only.
          path: 'assistant',
          ErrorBoundary: RouteError,
          lazy: async () => ({
            Component: (await import('@/features/assistant/pages')).AssistantPage,
          }),
        },
        {
          element: <RequireRole role="ADMIN" />,
          ErrorBoundary: RouteError,
          children: [
            {
              // US-07: admin frame + pages, all via React.lazy (never route-level `lazy`, R2).
              path: 'admin',
              ErrorBoundary: RouteError,
              Component: AdminRoute,
              children: [
                {
                  index: true,
                  ErrorBoundary: RouteError,
                  element: <AdminPageRoute page="overview" />,
                },
                {
                  path: 'orders',
                  ErrorBoundary: RouteError,
                  element: <AdminPageRoute page="orders" />,
                },
                {
                  path: 'orders/:orderId',
                  ErrorBoundary: RouteError,
                  element: <AdminPageRoute page="order" />,
                },
                {
                  path: 'ai-usage',
                  ErrorBoundary: RouteError,
                  element: <AdminPageRoute page="usage" />,
                },
              ],
            },
          ],
        },
      ],
    },
    {
      path: '*',
      ErrorBoundary: RouteError,
      // Statically imported: the route error boundary renders it too.
      Component: NotFoundPage,
    },
  ];
  if (loadStyleguide) {
    children.push({
      path: 'styleguide',
      ErrorBoundary: RouteError,
      lazy: async () => ({ Component: await loadStyleguide() }),
    });
  }
  if (loadDemo) {
    // Public: outside `RequireSession`, the same for everyone. No link to it in the shell.
    children.push({
      path: 'demo',
      ErrorBoundary: RouteError,
      lazy: async () => ({ Component: await loadDemo() }),
    });
  }
  const routes: RouteObject[] = settleLazyRoutes([
    { path: '/', Component: AppLayout, ErrorBoundary: RouteError, children },
  ]);
  return routes;
}

/** Loader of the styleguide chunk; referenced only behind `import.meta.env.DEV`. */
export const styleguideLoader = async (): Promise<ComponentType> =>
  (await import('./styleguide/StyleguidePage')).StyleguidePage;

/** Loader of the demo guide chunk; referenced only behind `VITE_DEMO_MODE === 'true'`. */
export const demoLoader = async (): Promise<ComponentType> =>
  (await import('@/features/demo/pages')).DemoPage;
