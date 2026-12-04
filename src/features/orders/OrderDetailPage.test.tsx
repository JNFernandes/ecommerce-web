import { focusManager, QueryClientProvider } from '@tanstack/react-query';
import { act, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { formatAmount } from '@/shared/lib/money';
import { formatDateTime } from '@/shared/lib/time';
import { expectNoA11yViolations } from '@/shared/test/axe';
import { inventoryHandlers } from '@/shared/test/handlers/inventory';
import {
  EXPLANATION_TEXT,
  notificationsHandlers,
  REFUNDED_AT,
} from '@/shared/test/handlers/notifications';
import {
  confirmedDetail,
  detailAnswer,
  orderDetailHandlers,
  orderIds,
  ORDERS_REQUEST_ID,
  pendingDetail,
  type RecordingHandler,
} from '@/shared/test/handlers/orders';
import { createTestQueryClient } from '@/shared/test/render';
import { server } from '@/shared/test/server';
import { clearCart, useCartStore } from '@/shared/store/cart';
import { resetSession, startTestSession } from '@/shared/test/session';
import { OrderDetailPage } from './OrderDetailPage';

function renderPage(orderId: string = orderIds.confirmed, state: unknown = null) {
  const router = createMemoryRouter(
    [
      { path: '/orders/:orderId', element: <OrderDetailPage /> },
      { path: '/orders', element: <p>The orders list</p> },
    ],
    { initialEntries: [{ pathname: `/orders/${orderId}`, state }] },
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

const section = (name: string) =>
  screen.getByRole('heading', { level: 2, name }).closest('section') as HTMLElement;

async function expectNotFound(): Promise<void> {
  expect(
    await screen.findByRole('heading', { level: 1, name: 'Order not found' }),
  ).toBeInTheDocument();
  expect(
    screen.getByText("We can't find this order. If you just placed it, try again in a moment."),
  ).toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'Try again' })).toBeInTheDocument();
  expect(screen.getByRole('link', { name: 'Back to orders' })).toHaveAttribute('href', '/orders');
}

beforeEach(() => {
  startTestSession();
  server.use(...inventoryHandlers);
});

afterEach(() => {
  vi.useRealTimers();
  resetSession();
});

describe('OrderDetailPage', () => {
  it('should_show_a_confirmed_order_with_items_total_and_timeline', async () => {
    use(orderDetailHandlers.confirmed());
    const { container } = renderPage();
    await screen.findByRole('heading', { level: 2, name: 'Summary' });
    const heading = screen.getByRole('heading', { level: 1, name: 'Order BBBBBBBB' });
    expect(heading).toHaveAttribute('tabindex', '-1');
    expect(document.title).toBe('Order BBBBBBBB | Parcel');
    expect(heading.parentElement).toHaveTextContent('Confirmed');

    expect(section('Summary')).toHaveTextContent(
      `Placed ${formatDateTime(confirmedDetail.placedAt)}`,
    );
    expect(await within(section('Items')).findByText('USB-C Hub')).toBeInTheDocument();
    expect(section('Items')).toHaveTextContent(`Total ${formatAmount(19.99)}`);

    const rail = within(section('Timeline')).getByRole('list', { name: 'Order timeline' });
    const steps = within(rail).getAllByRole('listitem');
    expect(steps.map((step) => step.textContent)).toEqual([
      expect.stringContaining('Order placed, Done'),
      expect.stringContaining('Confirmed, Done'),
    ]);
    expect(rail.querySelectorAll('time')).toHaveLength(2);
    expect(screen.queryByRole('button', { name: /cancel/i })).not.toBeInTheDocument();
    await expectNoA11yViolations(container);
  });

  it('should_show_only_the_waiting_step_after_placement_for_a_pending_order', async () => {
    use(orderDetailHandlers.pending());
    const { container } = renderPage(orderIds.pending);
    const rail = await screen.findByRole('list', { name: 'Order timeline' });
    const steps = within(rail).getAllByRole('listitem');
    expect(steps).toHaveLength(2);
    expect(steps[1]).toHaveTextContent('Confirming payment and stock, Waiting');
    expect(steps[1]).toHaveTextContent('We are confirming payment and stock');
    expect(
      screen.getByRole('heading', { level: 1, name: 'Order AAAAAAAA' }).parentElement,
    ).toHaveTextContent('Pending');
    await expectNoA11yViolations(container);
  });

  it('should_keep_status_and_timeline_when_the_details_are_not_filled_in', async () => {
    use(orderDetailHandlers.missingDetails());
    const { container } = renderPage(orderIds.missing);
    await screen.findByRole('heading', { level: 2, name: 'Summary' });
    expect(screen.getByRole('heading', { level: 1, name: 'Order DDDDDDDD' })).toBeInTheDocument();
    expect(section('Summary')).toHaveTextContent('Not available yet');
    expect(within(section('Items')).getByRole('status')).toHaveTextContent(
      'Order details will appear shortly',
    );
    expect(screen.queryByText(/^Total/)).not.toBeInTheDocument();
    expect(screen.getByRole('list', { name: 'Order timeline' })).toHaveTextContent('—');
    await expectNoA11yViolations(container);
  });

  it('should_show_the_skeleton_only_after_300_ms', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    use(orderDetailHandlers.never());
    const { container } = renderPage();
    await act(async () => {
      await Promise.resolve();
    });
    act(() => {
      vi.advanceTimersByTime(299);
    });
    expect(screen.queryByText('Loading this order')).not.toBeInTheDocument();
    act(() => {
      vi.advanceTimersByTime(1);
    });
    expect(screen.getByText('Loading this order')).toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 1, name: 'Order BBBBBBBB' })).toBeInTheDocument();
    vi.useRealTimers();
    await expectNoA11yViolations(container);
  });

  it('should_show_not_found_for_an_unknown_order', async () => {
    use(orderDetailHandlers.notFound());
    const { container } = renderPage(orderIds.missing);
    await expectNotFound();
    await expectNoA11yViolations(container);
  });

  it('should_show_not_found_for_a_malformed_id_without_a_request', async () => {
    const detail = use(orderDetailHandlers.confirmed());
    renderPage('not-a-uuid');
    await expectNotFound();
    expect(detail.requests).toHaveLength(0);
  });

  it('should_show_the_same_not_found_for_another_customers_order', async () => {
    use(orderDetailHandlers.foreign());
    renderPage(orderIds.foreign);
    await expectNotFound();
    expect(screen.queryByText('Confirmed')).not.toBeInTheDocument();
  });

  it('should_read_again_from_not_found_on_retry', async () => {
    use(orderDetailHandlers.notFound());
    renderPage();
    await expectNotFound();
    use(orderDetailHandlers.confirmed());
    await userEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(await screen.findByRole('heading', { level: 2, name: 'Summary' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 1, name: 'Order BBBBBBBB' })).toBeInTheDocument();
  });

  it('should_show_an_error_with_retry_and_the_reference', async () => {
    use(orderDetailHandlers.server());
    const { container } = renderPage();
    const heading = await screen.findByRole('heading', {
      level: 2,
      name: "We couldn't load this order",
    });
    const error = heading.closest('section') as HTMLElement;
    expect(error).toHaveTextContent(`Reference: ${ORDERS_REQUEST_ID}`);
    expect(document.title).toBe('Order | Parcel');
    await expectNoA11yViolations(container);
    use(orderDetailHandlers.confirmed());
    await userEvent.click(within(error).getByRole('button', { name: 'Try again' }));
    expect(await screen.findByRole('list', { name: 'Order timeline' })).toBeInTheDocument();
  });

  it('should_explain_a_forbidden_account_without_retry', async () => {
    use(orderDetailHandlers.forbidden());
    renderPage();
    const heading = await screen.findByRole('heading', {
      level: 2,
      name: "We couldn't load this order",
    });
    const error = heading.closest('section') as HTMLElement;
    expect(error).toHaveTextContent(
      "This account can't view orders. Sign in with a customer account to see them.",
    );
    expect(within(error).queryByRole('button')).not.toBeInTheDocument();
  });

  it('should_go_back_to_the_tab_the_order_was_opened_from', async () => {
    use(orderDetailHandlers.confirmed());
    renderPage(orderIds.confirmed, { fromTab: 'cancelled' });
    expect(await screen.findByRole('link', { name: 'Back to orders' })).toHaveAttribute(
      'href',
      '/orders?tab=cancelled',
    );
  });

  it.each([null, { fromTab: 'all' }, { fromTab: 'shipped' }, 'cancelled'])(
    'should_go_back_to_all_orders_without_a_known_tab_%#',
    async (state) => {
      use(orderDetailHandlers.confirmed());
      renderPage(orderIds.confirmed, state);
      expect(await screen.findByRole('link', { name: 'Back to orders' })).toHaveAttribute(
        'href',
        '/orders',
      );
    },
  );

  it('should_lay_out_one_column_on_narrow_screens_and_two_from_768_px', async () => {
    use(orderDetailHandlers.confirmed());
    renderPage();
    await screen.findByRole('list', { name: 'Order timeline' });
    const layout = section('Items').parentElement?.parentElement;
    expect(layout).toHaveClass('grid', 'md:grid-cols-2');
    expect(pendingDetail.status).toBe('PENDING');
  });

  it('should_show_an_unknown_status_with_the_neutral_badge', async () => {
    use(orderDetailHandlers.unknownStatus());
    const { container } = renderPage(orderIds.unknown);
    const badge = await screen.findByText('Unknown', { selector: 'span' });
    expect(badge.querySelector('svg')).not.toBeNull();
    expect(screen.getByRole('list', { name: 'Order timeline' })).toHaveTextContent(
      'Status: Unknown',
    );
    await expectNoA11yViolations(container);
  });
});

describe('OrderDetailPage live status', () => {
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
    screen.getAllByRole('status').find((region) => region.dataset.live === 'order');
  const headingRow = () =>
    screen.getByRole('heading', { level: 1, name: 'Order AAAAAAAA' }).parentElement;

  beforeEach(() => {
    // Polling runs on `setInterval` and ages on `Date`; requests keep real `setTimeout`.
    vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval', 'Date'] });
  });

  afterEach(() => {
    act(() => {
      focusManager.setFocused(undefined);
    });
  });

  it('should_show_updating_while_the_order_is_pending', async () => {
    use(orderDetailHandlers.pending());
    const { container } = renderPage(orderIds.pending);
    await screen.findByRole('list', { name: 'Order timeline' });
    await settle();
    expect(headingRow()).toHaveTextContent('Updating');
    await expectNoA11yViolations(container);
  });

  it('should_show_the_decision_announce_it_once_and_stop_checking', async () => {
    const detail = use(orderDetailHandlers.flipsAfter(1, 'CONFIRMED'));
    const { container } = renderPage(orderIds.pending);
    await screen.findByRole('list', { name: 'Order timeline' });
    await settle();
    expect(statusRegion()).toHaveTextContent('');

    await advance(3_000);
    expect(headingRow()).toHaveTextContent('Confirmed');
    expect(headingRow()).not.toHaveTextContent('Updating');
    const rail = screen.getByRole('list', { name: 'Order timeline' });
    const steps = within(rail).getAllByRole('listitem');
    expect(steps[1]).toHaveTextContent('Confirmed, Done');
    expect(steps[1]?.querySelector('time')).not.toBeNull();
    expect(statusRegion()).toHaveTextContent('Order AAAAAAAA is now confirmed');

    await advance(60_000);
    expect(detail.requests).toHaveLength(2);
    expect(statusRegion()).toHaveTextContent('Order AAAAAAAA is now confirmed');
    await expectNoA11yViolations(container);
  });

  it('should_keep_the_order_and_offer_retry_when_a_check_fails', async () => {
    const detail = use(
      orderDetailHandlers.sequence(
        detailAnswer(pendingDetail),
        { status: 500 },
        detailAnswer(pendingDetail),
      ),
    );
    const { container } = renderPage(orderIds.pending);
    await screen.findByRole('list', { name: 'Order timeline' });
    await settle();
    await advance(3_000);
    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent("We couldn't check for updates");
    expect(alert).toHaveTextContent(`Reference: ${ORDERS_REQUEST_ID}`);
    expect(headingRow()).toHaveTextContent('Pending');
    expect(headingRow()).not.toHaveTextContent('Updating');
    await expectNoA11yViolations(container);

    await act(async () => {
      within(alert).getByRole('button', { name: 'Try again' }).click();
      await Promise.resolve();
    });
    await settle();
    expect(detail.requests).toHaveLength(3);
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    expect(headingRow()).toHaveTextContent('Updating');
  });

  it('should_animate_only_when_motion_is_allowed', async () => {
    use(orderDetailHandlers.pending());
    const { container } = renderPage(orderIds.pending);
    await screen.findByRole('list', { name: 'Order timeline' });
    await settle();
    const animated = [...container.querySelectorAll('[class*="animate-"]')];
    expect(animated.length).toBeGreaterThan(0);
    for (const element of animated) {
      const tokens = [...element.classList].filter((token) => token.includes('animate-'));
      for (const token of tokens) expect(token.startsWith('motion-safe:')).toBe(true);
    }
  });
});

describe('OrderDetailPage cancellation', () => {
  it('should_show_the_assistant_explanation_with_its_label', async () => {
    use(orderDetailHandlers.cancelled());
    use(notificationsHandlers.withExplanation());
    const { container } = renderPage(orderIds.cancelled);
    expect(await screen.findByText(EXPLANATION_TEXT)).toBeInTheDocument();
    const outcome = section('Outcome');
    expect(outcome).toHaveTextContent('This order was cancelled');
    expect(outcome).toHaveTextContent('Written by the assistant from the order events');
    expect(outcome).not.toHaveTextContent('Fake suggested action');
    await expectNoA11yViolations(container);
  });

  it('should_show_the_cancellation_reason_for_a_cancelled_order', async () => {
    const list = use(notificationsHandlers.reasonOnly());
    use(orderDetailHandlers.cancelled());
    const { container } = renderPage(orderIds.cancelled);
    await screen.findByRole('heading', { level: 2, name: 'Outcome' });
    await vi.waitFor(() => {
      expect(list.requests).toHaveLength(1);
    });
    const outcome = section('Outcome');
    expect(outcome).toHaveTextContent('This order was cancelled');
    expect(outcome).toHaveTextContent('payment failed: card declined');
    expect(outcome).not.toHaveTextContent('Written by the assistant');
    await expectNoA11yViolations(container);
  });

  it('should_show_a_plain_message_without_reason_or_explanation', async () => {
    use(notificationsHandlers.reasonOnly());
    use(orderDetailHandlers.cancelledWithoutReason());
    renderPage(orderIds.cancelled);
    await screen.findByRole('heading', { level: 2, name: 'Outcome' });
    expect(section('Outcome').textContent).toBe('OutcomeThis order was cancelled');
  });

  it('should_keep_the_order_page_when_notifications_fail', async () => {
    const list = use(notificationsHandlers.failure(500));
    use(orderDetailHandlers.cancelled());
    renderPage(orderIds.cancelled);
    await screen.findByRole('heading', { level: 2, name: 'Outcome' });
    await vi.waitFor(() => {
      expect(list.requests).toHaveLength(1);
    });
    expect(section('Outcome')).toHaveTextContent('payment failed: card declined');
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    expect(screen.getByRole('list', { name: 'Order timeline' })).toBeInTheDocument();
  });

  it('should_add_the_refund_to_the_timeline', async () => {
    use(notificationsHandlers.withRefund());
    use(orderDetailHandlers.cancelled());
    const { container } = renderPage(orderIds.cancelled);
    const rail = await screen.findByRole('list', { name: 'Order timeline' });
    await vi.waitFor(() => {
      expect(within(rail).getAllByRole('listitem')).toHaveLength(3);
    });
    const refund = within(rail).getAllByRole('listitem')[2];
    expect(refund).toHaveTextContent('Payment refunded');
    expect(refund?.querySelector('time')).toHaveAttribute('datetime', REFUNDED_AT);
    await expectNoA11yViolations(container);
  });

  it('should_pick_up_the_explanation_when_a_shown_order_turns_cancelled', async () => {
    vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval', 'Date'] });
    const settle = async () => {
      await act(async () => {
        for (let turn = 0; turn < 10; turn++) {
          await new Promise((resolve) => {
            setTimeout(resolve, 0);
          });
        }
      });
    };
    const advance = async (ms: number) => {
      await act(async () => {
        await vi.advanceTimersByTimeAsync(ms);
      });
      await settle();
    };
    use(orderDetailHandlers.flipsAfter(1, 'CANCELLED'));
    const list = use(notificationsHandlers.explanationAfter(2, orderIds.pending));
    const { container } = renderPage(orderIds.pending);
    await screen.findByRole('list', { name: 'Order timeline' });
    await settle();
    await advance(3_000);
    expect(section('Outcome')).toHaveTextContent('payment failed: card declined');
    await advance(5_000);
    expect(screen.queryByText(EXPLANATION_TEXT)).not.toBeInTheDocument();
    await advance(5_000);
    expect(list.requests).toHaveLength(3);
    expect(section('Outcome')).toHaveTextContent(EXPLANATION_TEXT);
    await expectNoA11yViolations(container);
  });
});

describe('OrderDetailPage order again', () => {
  afterEach(() => {
    clearCart();
  });

  it('should_put_the_items_of_a_confirmed_order_in_the_cart', async () => {
    use(orderDetailHandlers.confirmed());
    const { container } = renderPage();
    const again = await screen.findByRole('heading', { level: 2, name: 'Order again' });
    const area = again.closest('section') as HTMLElement;
    await userEvent.click(within(area).getByRole('button', { name: 'Order again' }));
    expect(await within(area).findByRole('status')).toHaveTextContent('Added 1 item to your cart');
    expect(useCartStore.getState().lines).toMatchObject([{ productId: 'SKU-003', quantity: 1 }]);
    await expectNoA11yViolations(container);
  });

  it('should_not_offer_order_again_for_a_pending_order', async () => {
    use(orderDetailHandlers.pending());
    renderPage(orderIds.pending);
    await screen.findByRole('list', { name: 'Order timeline' });
    expect(screen.queryByRole('button', { name: 'Order again' })).not.toBeInTheDocument();
  });
});
