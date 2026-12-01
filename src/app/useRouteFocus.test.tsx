import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { lazy, Suspense, type ComponentType } from 'react';
import { createMemoryRouter, Link, Outlet, RouterProvider, useNavigate } from 'react-router';
import { describe, expect, it } from 'vitest';
import { useRouteFocus } from './useRouteFocus';

function SearchBox() {
  const navigate = useNavigate();
  return (
    <label>
      Search
      <input
        onChange={(event) => {
          void navigate(`/?q=${encodeURIComponent(event.target.value)}`);
        }}
      />
    </label>
  );
}

function Layout() {
  useRouteFocus();
  return (
    <>
      <nav aria-label="Main">
        <Link to="/">Home</Link> <Link to="/other">Other</Link> <Link to="/late">Late</Link>
      </nav>
      <main>
        <Outlet />
      </main>
    </>
  );
}

let releaseLate: () => void = () => undefined;

const LatePage = lazy(
  () =>
    new Promise<{ default: ComponentType }>((resolve) => {
      releaseLate = () => {
        resolve({
          default: () => <h1 tabIndex={-1}>Late page</h1>,
        });
      };
    }),
);

function renderApp() {
  const router = createMemoryRouter(
    [
      {
        path: '/',
        element: <Layout />,
        children: [
          {
            index: true,
            element: (
              <>
                <h1 tabIndex={-1}>Home page</h1>
                <SearchBox />
              </>
            ),
          },
          { path: 'other', element: <h1 tabIndex={-1}>Other page</h1> },
          {
            path: 'late',
            element: (
              <Suspense fallback={<p>Loading</p>}>
                <LatePage />
              </Suspense>
            ),
          },
        ],
      },
    ],
    { initialEntries: ['/'] },
  );
  return render(<RouterProvider router={router} />);
}

describe('useRouteFocus', () => {
  it('should_not_move_focus_on_the_first_load', () => {
    renderApp();
    expect(screen.getByRole('heading', { name: 'Home page' })).not.toHaveFocus();
    expect(document.body).toHaveFocus();
  });

  it('should_focus_the_new_page_heading_after_navigation', async () => {
    const user = userEvent.setup();
    renderApp();
    await user.click(screen.getByRole('link', { name: 'Other' }));
    expect(await screen.findByRole('heading', { name: 'Other page' })).toHaveFocus();
    await user.click(screen.getByRole('link', { name: 'Home' }));
    expect(await screen.findByRole('heading', { name: 'Home page' })).toHaveFocus();
  });

  it('should_focus_a_heading_that_appears_after_the_page_finishes_loading', async () => {
    const user = userEvent.setup();
    renderApp();
    await user.click(screen.getByRole('link', { name: 'Late' }));
    expect(await screen.findByText('Loading')).toBeInTheDocument();
    releaseLate();
    const heading = await screen.findByRole('heading', { name: 'Late page' });
    await expect.poll(() => heading === document.activeElement).toBe(true);
  });

  it('should_not_move_focus_when_only_the_search_params_change', async () => {
    const user = userEvent.setup();
    renderApp();
    await user.click(screen.getByRole('link', { name: 'Other' }));
    await user.click(screen.getByRole('link', { name: 'Home' }));
    expect(await screen.findByRole('heading', { name: 'Home page' })).toHaveFocus();
    const input = screen.getByRole('textbox', { name: 'Search' });
    await user.click(input);
    await user.type(input, 'x');
    expect(input).toHaveFocus();
  });
});
