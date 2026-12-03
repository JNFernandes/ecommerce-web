import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createMemoryRouter, Outlet, RouterProvider, useNavigate } from 'react-router';
import { describe, expect, it } from 'vitest';
import { useOpenNotification } from './useOpenNotification';

const ID = '00000000-0000-4000-8000-000000000001';
const ODD_ID = 'a b/1';

/** Back's focus return is `useRouteFocus` (app), covered there; this checks what it reads. */
function Layout() {
  return (
    <main>
      <Outlet />
    </main>
  );
}

function Feed() {
  const open = useOpenNotification();
  return (
    <>
      <h1 tabIndex={-1}>Notifications</h1>
      {[ID, ODD_ID].map((id) => (
        <a
          key={id}
          id={`notification-${id}`}
          href={`/notifications/${encodeURIComponent(id)}`}
          onClick={(event) => {
            event.preventDefault();
            void open(id);
          }}
        >
          Open {id}
        </a>
      ))}
    </>
  );
}

function Detail() {
  const navigate = useNavigate();
  return (
    <>
      <h1 tabIndex={-1}>Detail</h1>
      <button
        type="button"
        onClick={() => {
          void navigate(-1);
        }}
      >
        Back
      </button>
    </>
  );
}

function renderFeed(path = '/notifications', before: readonly string[] = []) {
  const router = createMemoryRouter(
    [
      {
        path: '/',
        element: <Layout />,
        children: [
          { index: true, element: <h1 tabIndex={-1}>Shop</h1> },
          { path: 'notifications', element: <Feed /> },
          { path: 'notifications/:notificationId', element: <Detail /> },
        ],
      },
    ],
    { initialEntries: [...before, path] },
  );
  render(<RouterProvider router={router} />);
  return router;
}

describe('useOpenNotification', () => {
  it('should_open_the_detail_from_the_feed_with_the_id_encoded', async () => {
    const user = userEvent.setup();
    const router = renderFeed();
    await user.click(screen.getByRole('link', { name: `Open ${ODD_ID}` }));
    expect(await screen.findByRole('heading', { name: 'Detail' })).toBeInTheDocument();
    expect(router.state.location.pathname).toBe('/notifications/a%20b%2F1');
    expect(router.state.location.state).toStrictEqual({ fromFeed: true });
  });

  it('should_note_the_entry_on_the_feed_so_back_can_return_focus_to_it', async () => {
    const user = userEvent.setup();
    const router = renderFeed('/notifications?filter=orders');
    await user.click(screen.getByRole('link', { name: `Open ${ID}` }));
    await screen.findByRole('heading', { name: 'Detail' });
    await user.click(screen.getByRole('button', { name: 'Back' }));
    expect(await screen.findByRole('link', { name: `Open ${ID}` })).toBeInTheDocument();
    expect(router.state.location.search).toBe('?filter=orders');
    expect(router.state.location.state).toStrictEqual({ focusTarget: `notification-${ID}` });
  });

  it('should_replace_the_feed_entry_instead_of_adding_one', async () => {
    const user = userEvent.setup();
    const router = renderFeed('/notifications', ['/']);
    await user.click(screen.getByRole('link', { name: `Open ${ID}` }));
    await screen.findByRole('heading', { name: 'Detail' });
    await router.navigate(-1);
    expect(router.state.location.pathname).toBe('/notifications');
    await router.navigate(-1);
    // One feed entry in history: the step before it is the page the feed was opened from.
    expect(router.state.location.pathname).toBe('/');
  });
});
