import { render, screen } from '@testing-library/react';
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
    expect(document.title).toBe('You do not have access');
    expect(screen.getByRole('link', { name: 'Go to the home page' })).toHaveAttribute('href', '/');
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    expect(reporter).not.toHaveBeenCalled();
    expect(router.state.location.pathname).toBe('/secret');
    await expectNoA11yViolations(container);

    await router.navigate('/');
    expect(await screen.findByText('Session active')).toBeInTheDocument();
  });
});
