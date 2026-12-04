import { QueryClientProvider } from '@tanstack/react-query';
import { createBrowserRouter } from 'react-router';
// The DOM provider honours `flushSync`, which the session navigator below relies on.
import { RouterProvider } from 'react-router/dom';
import { setSessionNavigator } from '@/shared/api/unauthorized';
import { AppErrorBoundary } from './AppErrorBoundary';
import { createQueryClient } from './queryClient';
import { buildRoutes, demoLoader, styleguideLoader } from './routes';
import { wireSession } from './sessionWiring';

// Both flags are replaced at build time, so a build without them drops the loader and its chunk.
const router = createBrowserRouter(
  buildRoutes({
    loadStyleguide: import.meta.env.DEV ? styleguideLoader : undefined,
    loadDemo: import.meta.env.VITE_DEMO_MODE === 'true' ? demoLoader : undefined,
  }),
);

// One client for the app's lifetime, so the session-end listener below clears the cache in use.
const queryClient = createQueryClient();

// Ending a session navigates with the router (not a page reload) and waits for it to finish
// before the view is cleared (research R3). `flushSync` commits the new location before the
// navigation resolves; otherwise clearing the session would re-render the old protected page,
// whose guard would redirect to sign-in instead of home.
setSessionNavigator((to) => router.navigate(to, { flushSync: true }));

// Whatever ended the session (sign-out, 401, expiry), nothing loaded for it is shown again
// (research R6). The cart is emptied on sign-out only and follows its owner across sign-ins, so a
// 401 or an expiry mid-checkout keeps it (specs/003-cart-checkout research R11).
wireSession(queryClient);

/** Root component: providers, the global error boundary and the router. */
export function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <AppErrorBoundary>
        <RouterProvider router={router} />
      </AppErrorBoundary>
    </QueryClientProvider>
  );
}
