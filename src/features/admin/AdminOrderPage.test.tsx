import { QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { expectNoA11yViolations } from '@/shared/test/axe';
import {
  cancelledDetail,
  confirmedDetail,
  detailAnswer,
  orderDetailHandlers,
  orderIds,
  type OrderDetailFixture,
  type RecordingHandler,
} from '@/shared/test/handlers/orders';
import { createTestQueryClient } from '@/shared/test/render';
import { server } from '@/shared/test/server';
import { resetSession, startTestSession, testAdminProfile } from '@/shared/test/session';
import { AdminLayout } from './AdminLayout';
import { AdminOrderPage } from './AdminOrderPage';

const ORDER_ID = '2ef4c203-0000-4000-8000-000000000001';
const order: OrderDetailFixture = { ...cancelledDetail, orderId: ORDER_ID };

function renderPage(orderId = ORDER_ID) {
  const router = createMemoryRouter(
    [
      {
        path: '/admin',
        element: <AdminLayout />,
        children: [
          { index: true, element: <p>Overview page</p> },
          { path: 'orders', element: <p>All orders page</p> },
          { path: 'orders/:orderId', element: <AdminOrderPage /> },
        ],
      },
    ],
    { initialEntries: [`/admin/orders/${orderId}`] },
  );
  const view = render(
    <QueryClientProvider client={createTestQueryClient()}>
      <RouterProvider router={router} />
    </QueryClientProvider>,
  );
  return { ...view, router };
}

function use(handler: RecordingHandler): RecordingHandler {
  server.use(handler.handler);
  return handler;
}

beforeEach(() => {
  startTestSession(testAdminProfile);
});

afterEach(() => {
  resetSession();
});

describe('AdminOrderPage', () => {
  it('should_show_the_title_heading_and_breadcrumb', async () => {
    use(orderDetailHandlers.order(order));
    const { container } = renderPage();
    expect(await screen.findByRole('heading', { level: 2, name: 'Summary' })).toBeInTheDocument();
    expect(document.title).toBe('Admin order 2EF4C203 | Parcel');
    expect(screen.getByRole('heading', { level: 1, name: 'Order 2EF4C203' })).toHaveAttribute(
      'tabindex',
      '-1',
    );
    const breadcrumb = screen.getByRole('navigation', { name: 'Breadcrumb' });
    expect(within(breadcrumb).getByRole('link', { name: 'Admin' })).toHaveAttribute(
      'href',
      '/admin',
    );
    expect(within(breadcrumb).getByRole('link', { name: 'All orders' })).toHaveAttribute(
      'href',
      '/admin/orders',
    );
    expect(within(breadcrumb).getByText('Order 2EF4C203')).toHaveAttribute('aria-current', 'page');
    await expectNoA11yViolations(container);
  });

  it('should_show_the_summary_timeline_and_items', async () => {
    use(orderDetailHandlers.order(order));
    renderPage();
    const rail = await screen.findByRole('list', { name: 'Order timeline' });
    expect(within(rail).getAllByRole('listitem')).toHaveLength(2);
    expect(rail).not.toHaveTextContent('Payment refunded');
    expect(screen.getByText('payment failed: card declined')).toBeInTheDocument();
    expect(screen.getByRole('table', { name: 'Items' })).toBeInTheDocument();
  });

  it('should_show_order_details_without_any_action_buttons', async () => {
    use(orderDetailHandlers.order({ ...confirmedDetail, orderId: ORDER_ID }));
    renderPage();
    await screen.findByRole('table', { name: 'Items' });
    expect(screen.queryByRole('button')).not.toBeInTheDocument();
  });

  it('should_show_not_found_with_a_way_back', async () => {
    const user = userEvent.setup();
    use(orderDetailHandlers.notFound());
    const { container, router } = renderPage(orderIds.missing);
    expect(
      await screen.findByRole('heading', { level: 1, name: 'Order not found' }),
    ).toBeInTheDocument();
    expect(screen.getByText('There is no order with this reference.')).toBeInTheDocument();
    expect(document.title).toBe('Admin order | Parcel');
    await expectNoA11yViolations(container);
    await user.click(screen.getByRole('link', { name: 'Back to all orders' }));
    expect(router.state.location.pathname).toBe('/admin/orders');
  });

  it('should_show_not_found_for_a_malformed_id_without_a_request', async () => {
    const detail = use(orderDetailHandlers.confirmed());
    renderPage('not-an-order');
    expect(
      await screen.findByRole('heading', { level: 1, name: 'Order not found' }),
    ).toBeInTheDocument();
    expect(detail.requests).toHaveLength(0);
  });

  it('should_show_updating_while_pending_and_announce_the_change', async () => {
    use(orderDetailHandlers.pending());
    renderPage(orderIds.pending);
    expect(await screen.findByText('Updating')).toBeInTheDocument();
    expect(document.querySelector('[data-live="admin-order"]')).toHaveAttribute('role', 'status');
  });

  it('should_show_the_failure_with_retry', async () => {
    const user = userEvent.setup();
    use(orderDetailHandlers.sequence({ status: 500 }, detailAnswer(order)));
    const { container } = renderPage();
    expect(
      await screen.findByText('Something went wrong loading this page. Try again.'),
    ).toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 1, name: 'Order 2EF4C203' })).toBeInTheDocument();
    expect(document.title).toBe('Admin order | Parcel');
    await expectNoA11yViolations(container);
    await user.click(screen.getByRole('button', { name: 'Try again' }));
    expect(await screen.findByRole('table', { name: 'Items' })).toBeInTheDocument();
  });

  it('should_show_you_do_not_have_access_when_the_service_answers_forbidden', async () => {
    use(orderDetailHandlers.forbidden());
    const { container } = renderPage();
    expect(
      await screen.findByRole('heading', { level: 1, name: 'You do not have access' }),
    ).toBeInTheDocument();
    expect(document.title).toBe('No access | Parcel');
    expect(screen.getByRole('navigation', { name: 'Admin' })).toBeInTheDocument();
    expect(screen.queryByRole('navigation', { name: 'Breadcrumb' })).not.toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Go to the shop' })).toHaveAttribute('href', '/');
    await expectNoA11yViolations(container);
  });

  it('should_show_an_unknown_status_and_still_render', async () => {
    use(orderDetailHandlers.order({ ...confirmedDetail, orderId: ORDER_ID, status: 'ON_HOLD' }));
    renderPage();
    await waitFor(() => {
      expect(screen.getAllByText('Unknown').length).toBeGreaterThan(0);
    });
    expect(screen.getByRole('table', { name: 'Items' })).toBeInTheDocument();
  });
});
