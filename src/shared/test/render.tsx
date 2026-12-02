import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, type RenderResult } from '@testing-library/react';
import type { ReactElement, ReactNode } from 'react';
import { createMemoryRouter, RouterProvider } from 'react-router';

/** A fresh query client for one test: no query retries (`shared/api` retries safe reads). */
export function createTestQueryClient(): QueryClient {
  return new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
}

/** A wrapper for `renderHook` that provides `client`. */
export function queryWrapper(client: QueryClient) {
  return function QueryWrapper({ children }: { readonly children: ReactNode }) {
    return <QueryClientProvider client={client}>{children}</QueryClientProvider>;
  };
}

/**
 * Renders `ui` inside an in-memory router at `path` (for components that use links) and a fresh
 * query client (or `client`), which is returned.
 */
export function renderWithRouter(
  ui: ReactElement,
  path = '/',
  client: QueryClient = createTestQueryClient(),
): RenderResult & { readonly client: QueryClient } {
  const router = createMemoryRouter([{ path: '*', element: ui }], { initialEntries: [path] });
  const view = render(
    <QueryClientProvider client={client}>
      <RouterProvider router={router} />
    </QueryClientProvider>,
  );
  return { ...view, client };
}
