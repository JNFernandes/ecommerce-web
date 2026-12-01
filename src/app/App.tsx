import { QueryClientProvider } from '@tanstack/react-query';
import { createBrowserRouter } from 'react-router';
// The DOM provider honours `flushSync`, which the session navigator below relies on.
import { RouterProvider } from 'react-router/dom';
import { setSessionNavigator } from '@/shared/api/unauthorized';
import { clearCart } from '@/shared/store/cart';
import { onSessionEnd } from '@/shared/store/session';
import { createQueryClient } from './queryClient';
import { buildRoutes, styleguideLoader } from './routes';

const router = createBrowserRouter(
  buildRoutes({ loadStyleguide: import.meta.env.DEV ? styleguideLoader : undefined }),
);

// One client for the app's lifetime, so the session-end listener below clears the cache in use.
const queryClient = createQueryClient();

// Ending a session navigates with the router (not a page reload) and waits for it to finish
// before the view is cleared (research R3). `flushSync` commits the new location before the
// navigation resolves; otherwise clearing the session would re-render the old protected page,
// whose guard would redirect to sign-in instead of home.
setSessionNavigator((to) => router.navigate(to, { flushSync: true }));

// Whatever ended the session (sign-out, 401, expiry), nothing loaded for it is shown again
// (research R6), and the cart is emptied (specs/002-catalog/data-model.md).
onSessionEnd(() => {
  void queryClient.cancelQueries();
  queryClient.clear();
  clearCart();
});

/** Root component: providers and the router. */
export function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <RouterProvider router={router} />
    </QueryClientProvider>
  );
}
