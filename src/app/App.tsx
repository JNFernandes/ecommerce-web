import { QueryClientProvider } from '@tanstack/react-query';
import { useState } from 'react';
import { createBrowserRouter, RouterProvider } from 'react-router';
import { setSignInNavigator } from '@/shared/api/unauthorized';
import { createQueryClient } from './queryClient';
import { buildRoutes, styleguideLoader } from './routes';

const router = createBrowserRouter(
  buildRoutes({ loadStyleguide: import.meta.env.DEV ? styleguideLoader : undefined }),
);

// The central 401 handler navigates with the router instead of reloading the page.
setSignInNavigator((url) => {
  void router.navigate(url);
});

/** Root component: providers and the router. */
export function App() {
  const [queryClient] = useState(createQueryClient);
  return (
    <QueryClientProvider client={queryClient}>
      <RouterProvider router={router} />
    </QueryClientProvider>
  );
}
