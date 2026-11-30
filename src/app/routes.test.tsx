import { QueryClientProvider } from '@tanstack/react-query';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createMemoryRouter, RouterProvider, type RouteObject } from 'react-router';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ApiError } from '@/shared/api/errors';
import { setErrorReporter } from '@/shared/lib/errorReport';
import { clearSession, startSession } from '@/shared/store/session';
import { useUiStore } from '@/shared/store/ui';
import { expectNoA11yViolations } from '@/shared/test/axe';
import { createQueryClient } from './queryClient';
import { buildRoutes, styleguideLoader } from './routes';

function renderAt(
  path: string,
  routes: RouteObject[] = buildRoutes({ loadStyleguide: styleguideLoader }),
) {
  const router = createMemoryRouter(routes, { initialEntries: [path] });
  return render(
    <QueryClientProvider client={createQueryClient()}>
      <RouterProvider router={router} />
    </QueryClientProvider>,
  );
}

afterEach(() => {
  clearSession();
  setErrorReporter(undefined);
  useUiStore.setState({ assistantOpen: false, toasts: [] });
});

describe('app routes', () => {
  it('should_render_the_home_page_inside_the_shell_without_a_backend', async () => {
    const { container } = renderAt('/');
    expect(await screen.findByRole('heading', { level: 1, name: 'Welcome' })).toBeInTheDocument();
    expect(screen.getByRole('banner')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Home' })).toHaveAttribute('aria-current', 'page');
    expect(screen.getByRole('link', { name: 'Sign in' })).toBeInTheDocument();
    await expectNoA11yViolations(container);
  });

  it('should_show_the_account_link_when_signed_in', async () => {
    startSession('fake-token', { userId: 'u', roles: ['CUSTOMER'] });
    renderAt('/');
    expect(await screen.findByRole('link', { name: 'Me, Your account' })).toBeInTheDocument();
  });

  it('should_toggle_the_assistant_from_the_header', async () => {
    renderAt('/');
    const button = await screen.findByRole('button', { name: 'Assistant' });
    await userEvent.click(button);
    expect(useUiStore.getState().assistantOpen).toBe(true);
    expect(button).toHaveAttribute('aria-expanded', 'true');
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
      'Status badge',
      'Loading, empty and error states',
      'Toast',
      'Dialog',
      'Product plate',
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
