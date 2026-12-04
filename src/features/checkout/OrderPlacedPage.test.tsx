import { QueryClientProvider } from '@tanstack/react-query';
import { act, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { delay, http, HttpResponse } from 'msw';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { formatAmount, formatMoney } from '@/shared/lib/money';
import { shortOrderId } from '@/shared/lib/orders';
import { expectNoA11yViolations } from '@/shared/test/axe';
import {
  orderQueryHandlers,
  ordersUrls,
  PLACED_ORDER_ID,
  pendingOrderFixture,
  placeOrderHandlers,
  type RecordingHandler,
} from '@/shared/test/handlers/orders';
import { createTestQueryClient } from '@/shared/test/render';
import { server } from '@/shared/test/server';
import { startTestSession } from '@/shared/test/session';
import { OrderPlacedPage } from './OrderPlacedPage';

const EXPLANATION =
  'We are confirming payment and stock. This usually takes a few seconds. You can follow it under Orders.';

let placements: RecordingHandler;

function renderPage(orderId = PLACED_ORDER_ID, state: unknown = null) {
  const router = createMemoryRouter(
    [
      { path: '/orders/placed/:orderId', element: <OrderPlacedPage /> },
      { path: '*', element: <p>Elsewhere</p> },
    ],
    { initialEntries: [{ pathname: `/orders/placed/${orderId}`, state }] },
  );
  return render(
    <QueryClientProvider client={createTestQueryClient()}>
      <RouterProvider router={router} />
    </QueryClientProvider>,
  );
}

function use(handler: RecordingHandler): void {
  server.use(handler.handler);
}

async function expectLinks(orderId = PLACED_ORDER_ID): Promise<void> {
  expect(await screen.findByRole('link', { name: 'View order' })).toHaveAttribute(
    'href',
    `/orders/${encodeURIComponent(orderId)}`,
  );
  expect(screen.getByRole('link', { name: 'All orders' })).toHaveAttribute('href', '/orders');
  expect(screen.getByRole('link', { name: 'Go to the shop' })).toHaveAttribute('href', '/');
}

beforeEach(() => {
  startTestSession();
  placements = placeOrderHandlers.created();
  server.use(placements.handler);
});

afterEach(() => {
  vi.useRealTimers();
  // Reading the placed screen never places an order (SC-005).
  expect(placements.requests).toHaveLength(0);
});

describe('OrderPlacedPage', () => {
  it('should_show_the_loading_skeleton_only_after_300_ms', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    server.use(
      http.post(ordersUrls.graphql, async () => {
        await delay('infinite');
        return HttpResponse.json({});
      }),
    );
    const { container } = renderPage();
    await act(async () => {
      await Promise.resolve();
    });
    act(() => {
      vi.advanceTimersByTime(299);
    });
    expect(screen.queryByText('Loading your order')).not.toBeInTheDocument();
    act(() => {
      vi.advanceTimersByTime(1);
    });
    expect(screen.getByText('Loading your order')).toBeInTheDocument();
    expect(document.title).toBe('Order placed | Parcel');
    expect(screen.getByRole('heading', { level: 1, name: 'Order placed' })).toBeInTheDocument();
    vi.useRealTimers();
    await expectNoA11yViolations(container);
  });

  it('should_show_a_pending_order_with_its_total_and_the_explanation', async () => {
    use(orderQueryHandlers.pending());
    const { container } = renderPage();
    expect(await screen.findByText('Pending')).toBeInTheDocument();
    expect(document.title).toBe(`Order placed ${shortOrderId(PLACED_ORDER_ID)} | Parcel`);
    expect(screen.getByRole('heading', { level: 1, name: 'Order placed' })).toBeInTheDocument();
    expect(screen.getByText(PLACED_ORDER_ID).closest('p')).toHaveTextContent(
      `Order ${PLACED_ORDER_ID}`,
    );
    expect(screen.getByText(`Total ${formatAmount(39.98)}`)).toBeInTheDocument();
    expect(screen.getByText(EXPLANATION)).toBeInTheDocument();
    await expectLinks();
    await expectNoA11yViolations(container);
  });

  it.each([
    ['confirmed', 'Confirmed'],
    ['cancelled', 'Cancelled'],
    ['unknownStatus', 'Unknown'],
  ] as const)('should_show_the_%s_badge_in_the_same_layout', async (scenario, word) => {
    use(orderQueryHandlers[scenario]());
    const { container } = renderPage();
    expect(await screen.findByText(word)).toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 1, name: 'Order placed' })).toBeInTheDocument();
    expect(screen.getByText(EXPLANATION)).toBeInTheDocument();
    await expectNoA11yViolations(container);
  });

  it('should_show_the_total_in_the_currency_of_the_cart_just_placed', async () => {
    use(orderQueryHandlers.pending());
    const { container } = renderPage(PLACED_ORDER_ID, { justPlaced: true, currency: 'EUR' });
    expect(
      await screen.findByText(`Total ${formatMoney({ amount: 39.98, currency: 'EUR' })}`),
    ).toBeInTheDocument();
    await expectNoA11yViolations(container);
  });

  it('should_ignore_an_unsupported_currency_in_the_navigation_state', async () => {
    use(orderQueryHandlers.pending());
    renderPage(PLACED_ORDER_ID, { justPlaced: true, currency: 'XYZ' });
    expect(await screen.findByText(`Total ${formatAmount(39.98)}`)).toBeInTheDocument();
  });

  it('should_say_the_total_is_not_available_yet', async () => {
    use(orderQueryHandlers.order({ ...pendingOrderFixture, totalAmount: null }));
    const { container } = renderPage();
    expect(await screen.findByText('Total not available yet')).toBeInTheDocument();
    await expectNoA11yViolations(container);
  });

  it('should_show_recording_with_pending_when_just_placed', async () => {
    use(orderQueryHandlers.notProjected());
    const { container } = renderPage(PLACED_ORDER_ID, { justPlaced: true, currency: null });
    expect(await screen.findByText("We're recording your order.")).toBeInTheDocument();
    expect(screen.getByText('Pending')).toBeInTheDocument();
    expect(screen.getByText(EXPLANATION)).toBeInTheDocument();
    expect(screen.queryByText(/^Total/)).not.toBeInTheDocument();
    await expectLinks();
    await expectNoA11yViolations(container);
  });

  it('should_show_recording_without_a_badge_after_a_reload', async () => {
    use(orderQueryHandlers.notProjected());
    const { container } = renderPage();
    expect(await screen.findByText("We're recording your order.")).toBeInTheDocument();
    expect(screen.queryByText('Pending')).not.toBeInTheDocument();
    await expectNoA11yViolations(container);
  });

  it.each([
    ['a malformed id', 'not-an-order', 'pending'],
    ['an id the read model refuses', PLACED_ORDER_ID, 'badUserInput'],
  ] as const)('should_show_not_found_for_%s', async (_label, orderId, scenario) => {
    use(orderQueryHandlers[scenario]());
    const { container } = renderPage(orderId);
    expect(
      await screen.findByRole('heading', { level: 1, name: "We can't find this order yet" }),
    ).toBeInTheDocument();
    expect(
      screen.getByText('It may take a little longer to appear under Orders.'),
    ).toBeInTheDocument();
    await expectLinks(orderId);
    await expectNoA11yViolations(container);
  });

  it('should_show_an_error_with_retry_the_reference_and_the_order_id', async () => {
    server.use(
      http.post(ordersUrls.graphql, () =>
        HttpResponse.json({}, { status: 500, headers: { 'X-Request-Id': 'req-fake-3' } }),
      ),
    );
    const { container } = renderPage();
    const heading = await screen.findByRole('heading', {
      level: 2,
      name: "We couldn't load this order",
    });
    const error = heading.closest('section') as HTMLElement;
    expect(within(error).getByText(PLACED_ORDER_ID)).toBeInTheDocument();
    expect(error).toHaveTextContent('Reference: req-fake-3');
    expect(error).toHaveTextContent(
      'Your order was placed. Try again in a moment to see its status.',
    );
    await expectNoA11yViolations(container);
    use(orderQueryHandlers.pending());
    await userEvent.click(within(error).getByRole('button', { name: 'Try again' }));
    expect(await screen.findByText('Pending')).toBeInTheDocument();
  });

  it('should_have_one_polite_live_region', async () => {
    use(orderQueryHandlers.pending());
    renderPage();
    await screen.findByText('Pending');
    const regions = screen.getAllByRole('status');
    expect(regions).toHaveLength(1);
    expect(regions[0]).toHaveAttribute('aria-live', 'polite');
    expect(regions[0]).toBeEmptyDOMElement();
  });
});
