import { QueryClientProvider } from '@tanstack/react-query';
import { render, screen } from '@testing-library/react';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { setErrorReporter } from '@/shared/lib/errorReport';
import { logger } from '@/shared/lib/logger';
import { expectNoA11yViolations } from '@/shared/test/axe';
import { createQueryClient } from './queryClient';
import { buildRoutes } from './routes';

// The Shop's chunk cannot be fetched, as when the browser is offline or a deploy removed it.
vi.mock('@/features/catalog/pages', () => {
  throw new TypeError('Failed to fetch dynamically imported module');
});

beforeEach(() => {
  setErrorReporter(() => undefined);
  vi.spyOn(logger, 'error').mockImplementation(() => undefined);
  // React logs the error the route boundary catches; keep the output clean.
  vi.spyOn(console, 'error').mockImplementation(() => undefined);
});

afterEach(() => {
  setErrorReporter(undefined);
  vi.restoreAllMocks();
});

describe('a route whose chunk fails to load', () => {
  it('should_show_the_route_error_state_inside_the_layout', async () => {
    const router = createMemoryRouter(buildRoutes(), { initialEntries: ['/'] });
    const { container } = render(
      <QueryClientProvider client={createQueryClient()}>
        <RouterProvider router={router} />
      </QueryClientProvider>,
    );
    expect(
      await screen.findByRole('heading', { level: 2, name: "This page couldn't be shown" }),
    ).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Reload the page' })).toBeInTheDocument();
    expect(screen.getByRole('banner')).toBeInTheDocument();
    expect(document.title).toBe('Something went wrong | Parcel');
    await expectNoA11yViolations(container);
  });
});
