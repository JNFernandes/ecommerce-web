import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { afterEach, describe, expect, it } from 'vitest';
import { expectNoA11yViolations } from '@/shared/test/axe';
import { NotFoundPage } from './NotFoundPage';

/** The 404 page at `/missing`, with `/` as the previous entry of the in-memory history. */
function renderNotFound() {
  const router = createMemoryRouter(
    [
      { path: '/', element: <h1>Home page</h1> },
      { path: '*', Component: NotFoundPage },
    ],
    { initialEntries: ['/', '/missing'], initialIndex: 1 },
  );
  const view = render(<RouterProvider router={router} />);
  return { ...view, router };
}

afterEach(() => {
  window.history.replaceState(null, '');
});

describe('NotFoundPage', () => {
  it('should_explain_the_page_is_missing_and_offer_the_home_page', async () => {
    const { container } = renderNotFound();
    expect(screen.getByRole('heading', { level: 1, name: 'Page not found' })).toHaveAttribute(
      'tabindex',
      '-1',
    );
    expect(
      screen.getByText(
        'The address may be mistyped, or the page has moved. Check the address or go back.',
      ),
    ).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Go to the home page' })).toHaveAttribute('href', '/');
    await waitFor(() => {
      expect(document.title).toBe('Page not found | Parcel');
    });
    await expectNoA11yViolations(container);
  });

  it('should_not_offer_go_back_on_the_first_page_of_the_tab', () => {
    window.history.replaceState({ idx: 0 }, '');
    renderNotFound();
    expect(screen.queryByRole('button', { name: 'Go back' })).not.toBeInTheDocument();
  });

  it('should_go_back_to_the_previous_page_when_there_is_one', async () => {
    window.history.replaceState({ idx: 1 }, '');
    const { container, router } = renderNotFound();
    await expectNoA11yViolations(container);
    await userEvent.click(screen.getByRole('button', { name: 'Go back' }));
    expect(await screen.findByRole('heading', { name: 'Home page' })).toBeInTheDocument();
    expect(router.state.location.pathname).toBe('/');
  });
});
