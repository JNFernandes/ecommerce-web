import { focusManager, QueryClientProvider } from '@tanstack/react-query';
import { act, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { expectNoA11yViolations } from '@/shared/test/axe';
import {
  confirmedSummary,
  decided,
  mixedSummaries,
  myOrdersHandlers,
  orderDetailHandlers,
  orderIds,
  ORDERS_REQUEST_ID,
  pendingAnswer,
  pendingDetail,
  pendingOrdersHandlers,
  pendingSummary,
  summaryRow,
  variablesOf,
  type RecordingHandler,
} from '@/shared/test/handlers/orders';
import { createTestQueryClient } from '@/shared/test/render';
import { server } from '@/shared/test/server';
import { resetSession, startTestSession } from '@/shared/test/session';
import { OrdersPage } from './OrdersPage';

function renderPage(path = '/orders') {
  const router = createMemoryRouter(
    [
      { path: '/orders', element: <OrdersPage /> },
      { path: '*', element: <p>Elsewhere</p> },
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
const rowLinks = () => within(panel()).queryAllByRole('link', { name: /^Order / });

beforeEach(() => {
  startTestSession();
});

afterEach(() => {
  vi.useRealTimers();
  resetSession();
});

describe('OrdersPage', () => {
  it('should_have_the_title_and_a_focusable_heading', async () => {
    use(myOrdersHandlers.mixed());
    renderPage();
    expect(document.title).toBe('Orders | Parcel');
    expect(screen.getByRole('heading', { level: 1, name: 'Your orders' })).toHaveAttribute(
      'tabindex',
      '-1',
    );
    await screen.findAllByRole('link', { name: /^Order / });
  });

  it('should_put_the_list_in_the_panel_of_the_filter_tabs', async () => {
    use(myOrdersHandlers.mixed());
    const { container } = renderPage();
    const tabs = screen.getByRole('tablist', { name: 'Filter orders' });
    expect(
      within(tabs)
        .getAllByRole('tab')
        .map((tab) => tab.textContent),
    ).toEqual(['All', 'Active', 'Confirmed', 'Cancelled']);
    expect(within(tabs).getByRole('tab', { name: 'All' })).toHaveAttribute('aria-selected', 'true');
    expect(await screen.findAllByRole('link', { name: /^Order / })).toHaveLength(3);
    expect(panel()).toHaveAccessibleName('All');
    expect(within(panel()).getByRole('list')).toBeInTheDocument();
    await expectNoA11yViolations(container);
  });

  it('should_show_the_rows_newest_first_in_api_order', async () => {
    use(myOrdersHandlers.mixed());
    renderPage();
    await screen.findAllByRole('link', { name: /^Order / });
    expect(rowLinks().map((link) => link.getAttribute('href'))).toEqual(
      mixedSummaries.map((order) => `/orders/${order.orderId}`),
    );
  });

  it('should_show_the_skeleton_only_after_300_ms', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    use(myOrdersHandlers.never());
    const { container } = renderPage();
    await act(async () => {
      await Promise.resolve();
    });
    act(() => {
      vi.advanceTimersByTime(299);
    });
    expect(screen.queryByText('Loading your orders')).not.toBeInTheDocument();
    act(() => {
      vi.advanceTimersByTime(1);
    });
    expect(within(panel()).getByText('Loading your orders')).toBeInTheDocument();
    expect(screen.getByRole('tab', { name: 'Active' })).toBeEnabled();
    vi.useRealTimers();
    await expectNoA11yViolations(container);
  });

  it('should_show_the_empty_state_of_the_all_tab', async () => {
    use(myOrdersHandlers.empty());
    const { container } = renderPage();
    expect(
      await screen.findByRole('heading', { level: 2, name: 'No orders yet' }),
    ).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Go to the shop' })).toHaveAttribute('href', '/');
    await expectNoA11yViolations(container);
  });

  it('should_show_the_empty_state_of_a_filtered_tab', async () => {
    use(myOrdersHandlers.page([mixedSummaries[1] ?? summaryRow(1)]));
    const { container } = renderPage('/orders?tab=active');
    expect(
      await screen.findByRole('heading', { level: 2, name: 'No active orders' }),
    ).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Show all orders' })).toHaveAttribute(
      'href',
      '/orders',
    );
    await expectNoA11yViolations(container);
  });

  it('should_show_an_error_with_retry_and_the_reference', async () => {
    use(myOrdersHandlers.server());
    const { container } = renderPage();
    const heading = await screen.findByRole('heading', {
      level: 2,
      name: "We couldn't load your orders",
    });
    const error = heading.closest('section') as HTMLElement;
    expect(error).toHaveTextContent(`Reference: ${ORDERS_REQUEST_ID}`);
    await expectNoA11yViolations(container);
    use(myOrdersHandlers.mixed());
    await userEvent.click(within(error).getByRole('button', { name: 'Try again' }));
    expect(await screen.findAllByRole('link', { name: /^Order / })).toHaveLength(3);
  });

  it('should_explain_a_forbidden_account_without_retry', async () => {
    use(myOrdersHandlers.forbidden());
    const { container } = renderPage();
    const heading = await screen.findByRole('heading', {
      level: 2,
      name: "We couldn't load your orders",
    });
    const error = heading.closest('section') as HTMLElement;
    expect(error).toHaveTextContent(
      "This account can't view orders. Sign in with a customer account to see them.",
    );
    expect(within(error).queryByRole('button')).not.toBeInTheDocument();
    await expectNoA11yViolations(container);
  });

  it('should_show_the_error_state_for_an_invalid_body', async () => {
    use(myOrdersHandlers.invalid());
    renderPage();
    expect(
      await screen.findByRole('heading', { level: 2, name: "We couldn't load your orders" }),
    ).toBeInTheDocument();
  });

  it('should_keep_the_tab_from_the_url', async () => {
    const list = use(myOrdersHandlers.mixed());
    renderPage('/orders?tab=cancelled');
    expect(screen.getByRole('tab', { name: 'Cancelled' })).toHaveAttribute('aria-selected', 'true');
    expect(await screen.findAllByRole('link', { name: /^Order / })).toHaveLength(1);
    expect(variablesOf(list.requests[0])).toMatchObject({ status: 'CANCELLED' });
  });

  it('should_change_the_tab_in_the_url_and_the_list', async () => {
    use(myOrdersHandlers.mixed());
    const { router } = renderPage();
    await screen.findAllByRole('link', { name: /^Order / });
    await userEvent.click(screen.getByRole('tab', { name: 'Confirmed' }));
    expect(router.state.location.search).toBe('?tab=confirmed');
    await waitFor(() => {
      expect(rowLinks()).toHaveLength(1);
    });
    expect(panel()).toHaveAccessibleName('Confirmed');
  });

  it('should_load_more_orders_and_move_focus_to_the_first_new_row', async () => {
    use(myOrdersHandlers.shiftedSecondPage());
    const { container } = renderPage();
    const more = await screen.findByRole('button', { name: 'Load more orders' });
    expect(rowLinks()).toHaveLength(20);
    await userEvent.click(more);
    await waitFor(() => {
      expect(rowLinks()).toHaveLength(21);
    });
    const first = rowLinks()[20];
    await waitFor(() => {
      expect(first).toHaveFocus();
    });
    expect(first).toHaveAttribute('href', `/orders/${summaryRow(21).orderId}`);
    expect(screen.queryByRole('button', { name: 'Load more orders' })).not.toBeInTheDocument();
    await expectNoA11yViolations(container);
  });

  it('should_mark_load_more_busy_while_the_page_loads', async () => {
    use(
      myOrdersHandlers.sequence(
        {
          data: {
            orders: {
              items: Array.from({ length: 20 }, (_, i) => summaryRow(i + 1)),
              totalCount: 40,
              hasNextPage: true,
            },
          },
        },
        { never: true },
      ),
    );
    renderPage();
    const more = await screen.findByRole('button', { name: 'Load more orders' });
    expect(more).not.toHaveAttribute('aria-busy', 'true');
    await userEvent.click(more);
    await waitFor(() => {
      expect(more).toHaveAttribute('aria-busy', 'true');
    });
  });

  it('should_keep_the_rows_and_offer_retry_when_a_later_page_fails', async () => {
    use(myOrdersHandlers.secondPageFails());
    const { container } = renderPage();
    await userEvent.click(await screen.findByRole('button', { name: 'Load more orders' }));
    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent("We couldn't load more orders");
    expect(rowLinks()).toHaveLength(20);
    await expectNoA11yViolations(container);
    use(myOrdersHandlers.twoPages());
    await userEvent.click(within(alert).getByRole('button', { name: 'Try again' }));
    await waitFor(() => {
      expect(rowLinks()).toHaveLength(22);
    });
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('should_let_long_content_wrap_at_narrow_widths', async () => {
    use(myOrdersHandlers.mixed());
    renderPage();
    await screen.findAllByRole('link', { name: /^Order / });
    expect(panel()).toHaveClass('min-w-0');
    for (const link of rowLinks()) expect(link).toHaveClass('flex-wrap');
  });

  it('should_show_an_unknown_status_with_the_neutral_badge', async () => {
    use(myOrdersHandlers.unknownStatus());
    const { container } = renderPage();
    const [link] = await screen.findAllByRole('link', { name: /^Order .*, Unknown,/ });
    const badge = within(link as HTMLElement).getByText('Unknown');
    expect(badge.querySelector('svg')).not.toBeNull();
    await expectNoA11yViolations(container);
  });
});

describe('OrdersPage live status', () => {
  /** Lets in-flight requests answer: a few real macrotask turns (`setTimeout` is not faked). */
  async function settle(): Promise<void> {
    await act(async () => {
      for (let turn = 0; turn < 10; turn++) {
        await new Promise((resolve) => {
          setTimeout(resolve, 0);
        });
      }
    });
  }

  /** Moves the polling clock (`setInterval` and `Date`) forward, then lets requests answer. */
  async function advance(ms: number): Promise<void> {
    await act(async () => {
      await vi.advanceTimersByTimeAsync(ms);
    });
    await settle();
  }

  const statusRegion = () =>
    screen.getAllByRole('status').find((region) => region.dataset.live === 'orders');

  beforeEach(() => {
    // Polling runs on `setInterval` and ages on `Date`; requests keep real `setTimeout`.
    vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval', 'Date'] });
  });

  afterEach(() => {
    act(() => {
      focusManager.setFocused(undefined);
    });
  });

  it('should_show_updating_only_while_a_shown_row_is_pending', async () => {
    use(myOrdersHandlers.page([pendingSummary, confirmedSummary]));
    use(pendingOrdersHandlers.ids([orderIds.pending]));
    const { container } = renderPage();
    await screen.findAllByRole('link', { name: /^Order / });
    await settle();
    expect(screen.getByText('Updating')).toBeInTheDocument();
    await expectNoA11yViolations(container);
  });

  it('should_not_show_updating_when_no_shown_row_is_pending', async () => {
    use(myOrdersHandlers.page([confirmedSummary]));
    const watch = use(pendingOrdersHandlers.ids([]));
    renderPage();
    await screen.findAllByRole('link', { name: /^Order / });
    await advance(30_000);
    expect(screen.queryByText('Updating')).not.toBeInTheDocument();
    expect(watch.requests).toHaveLength(0);
  });

  it('should_update_a_row_in_place_and_announce_the_change_once', async () => {
    use(myOrdersHandlers.page([pendingSummary, confirmedSummary]));
    use(pendingOrdersHandlers.thenWithout([orderIds.pending], 1, []));
    use(orderDetailHandlers.byId([decided(pendingDetail, 'CONFIRMED')]));
    const { container } = renderPage();
    await screen.findAllByRole('link', { name: /^Order / });
    await settle();
    expect(statusRegion()).toHaveTextContent('');
    const order = rowLinks().map((link) => link.getAttribute('href'));

    await advance(3_000);
    expect(rowLinks()[0]).toHaveAccessibleName(/^Order AAAAAAAA, Confirmed,/);
    expect(rowLinks().map((link) => link.getAttribute('href'))).toEqual(order);
    expect(statusRegion()).toHaveTextContent('Order AAAAAAAA is now confirmed');
    expect(screen.queryByText('Updating')).not.toBeInTheDocument();
    await advance(30_000);
    expect(statusRegion()).toHaveTextContent('Order AAAAAAAA is now confirmed');
    await expectNoA11yViolations(container);
  });

  it('should_keep_the_list_and_offer_retry_when_a_check_fails', async () => {
    use(myOrdersHandlers.page([pendingSummary]));
    const watch = use(
      pendingOrdersHandlers.sequence(
        pendingAnswer([orderIds.pending]),
        { status: 500 },
        pendingAnswer([orderIds.pending]),
      ),
    );
    const { container } = renderPage();
    await screen.findAllByRole('link', { name: /^Order / });
    await settle();
    await advance(3_000);
    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent("We couldn't check for updates");
    expect(alert).toHaveTextContent(`Reference: ${ORDERS_REQUEST_ID}`);
    expect(rowLinks()).toHaveLength(1);
    expect(screen.queryByText('Updating')).not.toBeInTheDocument();
    await expectNoA11yViolations(container);

    await act(async () => {
      within(alert).getByRole('button', { name: 'Try again' }).click();
      await Promise.resolve();
    });
    await settle();
    expect(watch.requests).toHaveLength(3);
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    expect(screen.getByText('Updating')).toBeInTheDocument();
  });
});
