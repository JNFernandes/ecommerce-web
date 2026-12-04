import { render, screen } from '@testing-library/react';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { describe, expect, it } from 'vitest';
import { expectNoA11yViolations } from '@/shared/test/axe';
import { AdminLayout } from './AdminLayout';

function renderLayout(path: string) {
  const router = createMemoryRouter(
    [
      {
        path: '/admin',
        element: <AdminLayout />,
        children: [{ path: 'orders', element: <h1 tabIndex={-1}>Fake page</h1> }],
      },
    ],
    { initialEntries: [path] },
  );
  return render(<RouterProvider router={router} />);
}

describe('AdminLayout', () => {
  it('should_render_the_sub_navigation_then_the_page', async () => {
    const { container } = renderLayout('/admin/orders');
    const nav = screen.getByRole('navigation', { name: 'Admin' });
    const heading = screen.getByRole('heading', { level: 1, name: 'Fake page' });
    expect(nav.compareDocumentPosition(heading) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(screen.getAllByRole('heading')).toHaveLength(1);
    await expectNoA11yViolations(container);
  });

  it('should_have_no_heading_of_its_own', () => {
    renderLayout('/admin');
    expect(screen.getByRole('navigation', { name: 'Admin' })).toBeInTheDocument();
    expect(screen.queryByRole('heading')).not.toBeInTheDocument();
  });
});
