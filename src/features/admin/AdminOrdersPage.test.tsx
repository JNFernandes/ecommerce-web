import { QueryClientProvider } from '@tanstack/react-query';
import { act, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { expectNoA11yViolations } from '@/shared/test/axe';
import { adminOrdersAnswer, adminOrdersHandlers, adminRow } from '@/shared/test/handlers/admin';
import {
  ORDERS_REQUEST_ID,
  variablesOf,
  type RecordingHandler,
} from '@/shared/test/handlers/orders';
import { createTestQueryClient } from '@/shared/test/render';
import { server } from '@/shared/test/server';
import { resetSession, startTestSession, testAdminProfile } from '@/shared/test/session';
import { AdminLayout } from './AdminLayout';
import { AdminOrdersPage } from './AdminOrdersPage';

function renderPage(path = '/admin/orders') {
  const router = createMemoryRouter(
    [
      {
        path: '/admin',
        element: <AdminLayout />,
        children: [
          { path: 'orders', element: <AdminOrdersPage /> },
          { path: 'orders/:orderId', element: <p>Order page</p> },
        ],
      },
    ],
    { initialEntries: [path] },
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

const panel = () => screen.getByRole('tabpanel');
const rows = () => within(screen.getByRole('table')).getAllByRole('row').slice(1);
const liveRegion = () => document.querySelector('[data-live="admin-orders"]');

beforeEach(() => {
  startTestSession(testAdminProfile);
});

afterEach(() => {
  vi.useRealTimers();
  resetSession();
});

describe('AdminOrdersPage', () => {
  it('should_have_the_title_a_focusable_heading_and_the_intro', async () => {
    use(adminOrdersHandlers.allStatuses());
    const { container } = renderPage();
    expect(document.title).toBe('All orders | Parcel');
    expect(screen.getByRole('heading', { level: 1, name: 'All orders' })).toHaveAttribute(
      'tabindex',
      '-1',
    );
    expect(
      screen.getByText("Every customer's orders, newest first. This view is read-only."),
    ).toBeInTheDocument();
    await screen.findByRole('table', { name: 'All orders' });
    await expectNoA11yViolations(container);
  });

  it('should_bind_the_status_tabs_to_the_address', async () => {
    const user = userEvent.setup();
    const list = use(adminOrdersHandlers.allStatuses());
    const { router } = renderPage();
    const tabs = screen.getByRole('tablist', { name: 'Filter by status' });
    expect(
      within(tabs)
        .getAllByRole('tab')
        .map((tab) => tab.textContent),
    ).toEqual(['All', 'Pending', 'Confirmed', 'Cancelled']);
    expect(screen.getByRole('tab', { name: 'All' })).toHaveAttribute('aria-selected', 'true');
    await waitFor(() => {
      expect(rows()).toHaveLength(3);
    });
    await user.click(screen.getByRole('tab', { name: 'Cancelled' }));
    expect(router.state.location.search).toBe('?status=CANCELLED');
    await waitFor(() => {
      expect(rows()).toHaveLength(1);
    });
    expect(variablesOf(list.requests.at(-1))).toMatchObject({ status: 'CANCELLED' });
    expect(panel()).toHaveAttribute(
      'aria-labelledby',
      screen.getByRole('tab', { name: 'Cancelled' }).id,
    );
  });

  it('should_select_the_tab_of_the_status_in_the_address', async () => {
    use(adminOrdersHandlers.allStatuses());
    renderPage('/admin/orders?status=PENDING');
    expect(screen.getByRole('tab', { name: 'Pending' })).toHaveAttribute('aria-selected', 'true');
    await waitFor(() => {
      expect(rows()).toHaveLength(1);
    });
  });

  it('should_show_the_skeleton_only_after_300_ms', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    use(adminOrdersHandlers.never());
    const { container } = renderPage();
    await act(async () => {
      await Promise.resolve();
    });
    act(() => {
      vi.advanceTimersByTime(299);
    });
    expect(screen.queryByText('Loading orders')).not.toBeInTheDocument();
    act(() => {
      vi.advanceTimersByTime(1);
    });
    expect(within(panel()).getByText('Loading orders')).toBeInTheDocument();
    vi.useRealTimers();
    await expectNoA11yViolations(container);
  });

  it('should_show_the_empty_state_of_all_orders', async () => {
    use(adminOrdersHandlers.empty());
    const { container } = renderPage();
    expect(
      await screen.findByRole('heading', { level: 2, name: 'No orders yet.' }),
    ).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Show all orders' })).not.toBeInTheDocument();
    await expectNoA11yViolations(container);
  });

  it('should_show_the_empty_state_of_a_filter_with_a_way_back_to_all', async () => {
    const user = userEvent.setup();
    use(adminOrdersHandlers.empty());
    const { router, container } = renderPage('/admin/orders?status=CANCELLED');
    expect(
      await screen.findByRole('heading', { level: 2, name: 'No cancelled orders.' }),
    ).toBeInTheDocument();
    await expectNoA11yViolations(container);
    await user.click(screen.getByRole('link', { name: 'Show all orders' }));
    expect(router.state.location.search).toBe('');
    expect(screen.getByRole('tab', { name: 'All' })).toHaveAttribute('aria-selected', 'true');
  });

  it('should_show_the_count_and_load_more', async () => {
    const user = userEvent.setup();
    use(adminOrdersHandlers.paged(45));
    renderPage();
    expect(await screen.findByText('Showing 20 of 45 orders')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Load more' }));
    await waitFor(() => {
      expect(rows()).toHaveLength(40);
    });
    expect(
      screen.getByText('Showing 40 of 45 orders', { selector: ':not([role=status])' }),
    ).toBeVisible();
    expect(screen.getByRole('link', { name: adminRow(21).orderId })).toHaveFocus();
    expect(liveRegion()).toHaveTextContent('Showing 40 of 45 orders');
  });

  it('should_hide_load_more_when_there_is_no_next_page', async () => {
    use(adminOrdersHandlers.paged(3));
    renderPage();
    expect(await screen.findByText('Showing 3 of 3 orders')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Load more' })).not.toBeInTheDocument();
  });

  it('should_keep_the_rows_when_load_more_fails', async () => {
    const user = userEvent.setup();
    use(
      adminOrdersHandlers.sequence(
        adminOrdersAnswer(
          Array.from({ length: 20 }, (_, i) => adminRow(i + 1)),
          { totalCount: 21, hasNextPage: true },
        ),
        { code: 'INTERNAL_SERVER_ERROR' },
        adminOrdersAnswer([adminRow(21)], { totalCount: 21 }),
      ),
    );
    const { container } = renderPage();
    await user.click(await screen.findByRole('button', { name: 'Load more' }));
    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent("We couldn't load more orders.");
    expect(rows()).toHaveLength(20);
    await expectNoA11yViolations(container);
    await user.click(within(alert).getByRole('button', { name: 'Try again' }));
    await waitFor(() => {
      expect(rows()).toHaveLength(21);
    });
  });

  it('should_show_the_reference_when_load_more_fails_with_one', async () => {
    const user = userEvent.setup();
    use(
      adminOrdersHandlers.sequence(
        adminOrdersAnswer(
          Array.from({ length: 20 }, (_, i) => adminRow(i + 1)),
          { totalCount: 21, hasNextPage: true },
        ),
        { status: 500 },
      ),
    );
    renderPage();
    await user.click(await screen.findByRole('button', { name: 'Load more' }));
    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent(`Reference: ${ORDERS_REQUEST_ID}`);
  });

  it('should_show_updating_while_pending_rows_are_checked', async () => {
    use(adminOrdersHandlers.allStatuses());
    renderPage();
    expect(await screen.findByText('Updating')).toBeInTheDocument();
  });

  it('should_show_the_failure_with_retry_and_reference', async () => {
    const user = userEvent.setup();
    const list = use(
      adminOrdersHandlers.sequence({ status: 500 }, adminOrdersAnswer([adminRow(2)])),
    );
    const { container } = renderPage();
    expect(
      await screen.findByText('Something went wrong loading this page. Try again.'),
    ).toBeInTheDocument();
    expect(screen.getByText('req-fake-orders-1')).toBeInTheDocument();
    expect(container.textContent).not.toMatch(/\b500\b/);
    await expectNoA11yViolations(container);
    await user.click(screen.getByRole('button', { name: 'Try again' }));
    await waitFor(() => {
      expect(rows()).toHaveLength(1);
    });
    expect(list.requests).toHaveLength(2);
  });

  it('should_show_you_do_not_have_access_when_the_service_answers_forbidden', async () => {
    use(adminOrdersHandlers.forbidden());
    const { container } = renderPage();
    expect(
      await screen.findByRole('heading', { level: 1, name: 'You do not have access' }),
    ).toBeInTheDocument();
    expect(document.title).toBe('No access | Parcel');
    expect(screen.queryByRole('heading', { name: 'All orders' })).not.toBeInTheDocument();
    expect(screen.getByRole('navigation', { name: 'Admin' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Go to the shop' })).toHaveAttribute('href', '/');
    expect(screen.queryByRole('button', { name: 'Try again' })).not.toBeInTheDocument();
    await expectNoA11yViolations(container);
  });

  it('should_not_show_earlier_data_after_a_forbidden_answer', async () => {
    const user = userEvent.setup();
    use(
      adminOrdersHandlers.sequence(
        adminOrdersAnswer(
          Array.from({ length: 20 }, (_, i) => adminRow(i + 1)),
          { totalCount: 21, hasNextPage: true },
        ),
        { code: 'FORBIDDEN' },
      ),
    );
    renderPage();
    await user.click(await screen.findByRole('button', { name: 'Load more' }));
    expect(
      await screen.findByRole('heading', { level: 1, name: 'You do not have access' }),
    ).toBeInTheDocument();
    expect(screen.queryByRole('table')).not.toBeInTheDocument();
    expect(screen.queryByText(/Showing/)).not.toBeInTheDocument();
  });

  it('should_offer_no_button_other_than_tabs_and_load_more', async () => {
    use(adminOrdersHandlers.paged(45));
    renderPage();
    await screen.findByText('Showing 20 of 45 orders');
    expect(
      screen
        .getAllByRole('button')
        .map((button) => button.textContent)
        .filter((text) => text !== 'Load more'),
    ).toEqual([]);
    expect(screen.getAllByRole('tab')).toHaveLength(4);
  });

  it('should_show_an_unknown_status_with_the_neutral_badge', async () => {
    use(adminOrdersHandlers.unknownStatus());
    const { container } = renderPage();
    await screen.findByRole('table');
    const [row] = rows();
    const badge = within(row as HTMLElement).getByText('Unknown');
    expect(badge.querySelector('svg')).not.toBeNull();
    await expectNoA11yViolations(container);
  });
});
