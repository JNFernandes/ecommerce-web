import { render, screen, waitFor } from '@testing-library/react';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ApiError } from '@/shared/api/errors';
import { setErrorReporter } from '@/shared/lib/errorReport';
import { useSession } from '@/shared/store/session';
import { expectNoA11yViolations } from '@/shared/test/axe';
import { resetSession, startTestSession } from '@/shared/test/session';
import { RouteError } from './RouteError';

function Forbidden(): never {
  throw new ApiError({ status: 403, code: 'HTTP_403', messageKey: 'forbidden' });
}

function Broken(): never {
  throw new ApiError({ status: 500, code: 'HTTP_500', messageKey: 'server' });
}

function SessionStatus() {
  const { status } = useSession();
  return <p>Session {status}</p>;
}

afterEach(() => {
  resetSession();
  setErrorReporter(undefined);
});

describe('RouteError', () => {
  it('should_show_no_access_for_a_403_and_keep_the_session', async () => {
    startTestSession();
    const reporter = vi.fn();
    setErrorReporter(reporter);
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const router = createMemoryRouter(
      [
        {
          path: '/',
          element: <SessionStatus />,
        },
        { path: '/secret', Component: Forbidden, ErrorBoundary: RouteError },
      ],
      { initialEntries: ['/secret'] },
    );
    const { container } = render(<RouterProvider router={router} />);
    expect(
      await screen.findByRole('heading', { level: 1, name: 'You do not have access' }),
    ).toBeInTheDocument();
    expect(document.title).toBe('No access | Parcel');
    expect(screen.getByRole('link', { name: 'Go to the shop' })).toHaveAttribute('href', '/');
    expect(screen.queryByRole('button', { name: 'Go back' })).not.toBeInTheDocument();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    expect(reporter).not.toHaveBeenCalled();
    expect(router.state.location.pathname).toBe('/secret');
    await expectNoA11yViolations(container);

    await router.navigate('/');
    expect(await screen.findByText('Session active')).toBeInTheDocument();
  });

  it('should_offer_go_back_on_a_403_when_there_is_a_previous_page', async () => {
    window.history.replaceState({ idx: 1 }, '');
    startTestSession();
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const router = createMemoryRouter(
      [{ path: '/secret', Component: Forbidden, ErrorBoundary: RouteError }],
      { initialEntries: ['/secret'] },
    );
    const { container } = render(<RouterProvider router={router} />);
    expect(await screen.findByRole('button', { name: 'Go back' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Go to the shop' })).toBeInTheDocument();
    await expectNoA11yViolations(container);
    window.history.replaceState(null, '');
  });

  it('should_name_the_retry_of_a_failed_route_reload_the_page', async () => {
    setErrorReporter(vi.fn());
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const router = createMemoryRouter(
      [{ path: '/broken', Component: Broken, ErrorBoundary: RouteError }],
      { initialEntries: ['/broken'] },
    );
    const { container } = render(<RouterProvider router={router} />);
    expect(await screen.findByRole('button', { name: 'Reload the page' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Reload page' })).not.toBeInTheDocument();
    await waitFor(() => {
      expect(document.title).toBe('Something went wrong | Parcel');
    });
    await expectNoA11yViolations(container);
  });
});
