import type { ComponentType } from 'react';
import type { RouteObject } from 'react-router';
import { AppLayout } from './AppLayout';
import { NotFoundPage } from './pages/NotFoundPage';
import { RouteError } from './RouteError';

export interface RouteOptions {
  /**
   * Loads the development-only styleguide. Pass it only in development builds, so production
   * bundles contain neither the route nor its chunk.
   */
  readonly loadStyleguide?: (() => Promise<ComponentType>) | undefined;
}

/**
 * The route table. Every route is code-split and has its own error boundary (principles IV and
 * IX).
 */
export function buildRoutes({ loadStyleguide }: RouteOptions = {}): RouteObject[] {
  const children: RouteObject[] = [
    {
      index: true,
      ErrorBoundary: RouteError,
      lazy: async () => ({ Component: (await import('./pages/HomePage')).HomePage }),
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
  return [{ path: '/', Component: AppLayout, ErrorBoundary: RouteError, children }];
}

/** Loader of the styleguide chunk; referenced only behind `import.meta.env.DEV`. */
export const styleguideLoader = async (): Promise<ComponentType> =>
  (await import('./styleguide/StyleguidePage')).StyleguidePage;
