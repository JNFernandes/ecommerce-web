import { act, render, screen } from '@testing-library/react';
import { lazy, Suspense } from 'react';
import { createMemoryRouter, RouterProvider, useLocation } from 'react-router';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { expectNoA11yViolations } from '@/shared/test/axe';
import {
  beginTestSessionEnd,
  resetSession,
  startTestSession,
  testAdminProfile,
} from '@/shared/test/session';
import { GuestOnly } from './GuestOnly';
import { RequireRole } from './RequireRole';
import { RequireSession } from './RequireSession';

function Where() {
  const { pathname, search, hash } = useLocation();
  return (
    <p>
      At {pathname}
      {search}
      {hash}
    </p>
  );
}

/** A resolver like the app's: unknown paths go home. */
const resolve = (candidate: string | null) => (candidate === '/orders' ? '/orders' : '/');

function renderGuarded(path: string, adminLoader = vi.fn()) {
  const AdminPage = lazy(() => {
    adminLoader();
    return Promise.resolve({ default: () => <h1>Admin placeholder</h1> });
  });
  const router = createMemoryRouter(
    [
      {
        element: <RequireSession />,
        children: [
          { path: '/orders', element: <h1>Orders content</h1> },
          {
            element: <RequireRole role="ADMIN" />,
            children: [
              {
                path: '/admin',
                element: (
                  <Suspense fallback={null}>
                    <AdminPage />
                  </Suspense>
                ),
              },
            ],
          },
        ],
      },
      {
        element: <GuestOnly resolveReturnPath={resolve} />,
        children: [{ path: '/sign-in', element: <h1>Sign-in form</h1> }],
      },
      { path: '*', element: <Where /> },
    ],
    { initialEntries: [path] },
  );
  const view = render(<RouterProvider router={router} />);
  return { ...view, router, adminLoader };
}

afterEach(() => {
  resetSession();
});

describe('RequireSession', () => {
  it('should_redirect_a_signed_out_person_to_sign_in_with_the_full_return_path', () => {
    const { router } = renderGuarded('/orders?page=2#top');
    expect(router.state.location.pathname).toBe('/sign-in');
    expect(router.state.location.search).toBe('?returnTo=%2Forders%3Fpage%3D2%23top');
    expect(screen.getByRole('heading', { name: 'Sign-in form' })).toBeInTheDocument();
  });

  it('should_replace_the_protected_entry_so_back_does_not_loop', () => {
    const { router } = renderGuarded('/orders');
    expect(router.state.historyAction).toBe('REPLACE');
  });

  it('should_render_the_content_for_an_active_session', () => {
    startTestSession();
    renderGuarded('/orders');
    expect(screen.getByRole('heading', { name: 'Orders content' })).toBeInTheDocument();
  });

  it('should_keep_rendering_the_content_while_the_session_is_ending', () => {
    startTestSession();
    const { router } = renderGuarded('/orders');
    let finish: () => void = () => undefined;
    act(() => {
      finish = beginTestSessionEnd();
    });
    expect(screen.getByRole('heading', { name: 'Orders content' })).toBeInTheDocument();
    expect(router.state.location.pathname).toBe('/orders');
    act(() => {
      finish();
    });
    expect(router.state.location.pathname).toBe('/sign-in');
  });
});

describe('GuestOnly', () => {
  it('should_show_the_page_to_a_signed_out_person', () => {
    renderGuarded('/sign-in');
    expect(screen.getByRole('heading', { name: 'Sign-in form' })).toBeInTheDocument();
  });

  it('should_send_a_signed_in_person_to_a_valid_return_path', () => {
    startTestSession();
    const { router } = renderGuarded('/sign-in?returnTo=/orders');
    expect(router.state.location.pathname).toBe('/orders');
    expect(router.state.historyAction).toBe('REPLACE');
  });

  it.each(['https://evil.example', '/no/such/page'])(
    'should_send_a_signed_in_person_home_for_return_path_%s',
    (returnTo) => {
      startTestSession();
      const { router } = renderGuarded(`/sign-in?returnTo=${encodeURIComponent(returnTo)}`);
      expect(router.state.location.pathname).toBe('/');
    },
  );
});

describe('RequireRole', () => {
  it('should_show_no_access_to_a_customer_without_loading_the_admin_page', async () => {
    startTestSession();
    const { container, adminLoader } = renderGuarded('/admin');
    expect(
      screen.getByRole('heading', { level: 1, name: 'You do not have access' }),
    ).toBeInTheDocument();
    expect(document.title).toBe('No access | Parcel');
    expect(
      screen.getByText(
        'This page is for administrators. If you think you should have access, ask an administrator.',
      ),
    ).toBeInTheDocument();
    expect(adminLoader).not.toHaveBeenCalled();
    expect(screen.getByRole('link', { name: 'Go to the shop' })).toHaveAttribute('href', '/');
    expect(screen.queryByRole('button', { name: 'Go back' })).not.toBeInTheDocument();
    await expectNoA11yViolations(container);
  });

  it('should_offer_go_back_on_no_access_when_there_is_a_previous_page', async () => {
    window.history.replaceState({ idx: 1 }, '');
    startTestSession();
    const { container } = renderGuarded('/admin');
    expect(screen.getByRole('link', { name: 'Go to the shop' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Go back' })).toBeInTheDocument();
    await expectNoA11yViolations(container);
    window.history.replaceState(null, '');
  });

  it('should_render_the_admin_page_for_an_administrator', async () => {
    startTestSession(testAdminProfile);
    const { adminLoader } = renderGuarded('/admin');
    expect(await screen.findByRole('heading', { name: 'Admin placeholder' })).toBeInTheDocument();
    expect(adminLoader).toHaveBeenCalledOnce();
  });
});
