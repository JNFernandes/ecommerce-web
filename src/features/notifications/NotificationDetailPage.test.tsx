import { act, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClientProvider } from '@tanstack/react-query';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { formatDateTime } from '@/shared/lib/time';
import { resetSeenMarker } from '@/shared/store/notificationsSeen';
import { expectNoA11yViolations } from '@/shared/test/axe';
import {
  explanationFixture,
  EXPLANATION_TEXT,
  LONG_MESSAGE,
  MARKUP_MESSAGE,
  notificationDetailHandlers,
  notificationFixture,
  NOTIFICATIONS_REQUEST_ID,
  type NotificationFixture,
} from '@/shared/test/handlers/notifications';
import { FOREIGN_CUSTOMER_ID, type RecordingHandler } from '@/shared/test/handlers/orders';
import { createTestQueryClient } from '@/shared/test/render';
import { server } from '@/shared/test/server';
import { resetSession, startTestSession } from '@/shared/test/session';
import { NotificationDetailPage } from './NotificationDetailPage';

function serveDetail(handler: RecordingHandler): RecordingHandler {
  server.use(handler.handler);
  return handler;
}

function renderDetail(id: string, options: { fromFeed?: boolean } = {}) {
  const path = `/notifications/${encodeURIComponent(id)}`;
  const router = createMemoryRouter(
    [
      { path: '/notifications', element: <h1>Feed page</h1> },
      { path: '/notifications/:notificationId', element: <NotificationDetailPage /> },
      { path: '/orders/:orderId', element: <h1>Order page</h1> },
    ],
    {
      initialEntries: options.fromFeed
        ? ['/notifications', { pathname: path, state: { fromFeed: true } }]
        : [path],
    },
  );
  const view = render(
    <QueryClientProvider client={createTestQueryClient()}>
      <RouterProvider router={router} />
    </QueryClientProvider>,
  );
  return { ...view, router };
}

async function shown(item: NotificationFixture, options?: { fromFeed?: boolean }) {
  serveDetail(notificationDetailHandlers.one([item]));
  const view = renderDetail(item.id, options);
  await screen.findByText(item.message);
  return view;
}

beforeEach(() => {
  startTestSession();
});

afterEach(() => {
  resetSession();
  resetSeenMarker();
  vi.useRealTimers();
});

describe('NotificationDetailPage', () => {
  it('should_show_the_type_time_full_message_and_view_order', async () => {
    const item = notificationFixture({
      type: 'ORDER_CONFIRMED',
      message: LONG_MESSAGE,
      orderId: 'weird id/1',
    });
    serveDetail(notificationDetailHandlers.one([item]));
    const { container } = renderDetail(item.id);
    const heading = await screen.findByRole('heading', { level: 1, name: 'Order confirmed' });
    expect(heading).toHaveAttribute('tabindex', '-1');
    expect(document.title).toBe('Order confirmed | Parcel');
    expect(heading.querySelector('svg')).not.toBeNull();
    const time = screen.getByText(formatDateTime(item.createdAt));
    expect(time.tagName).toBe('TIME');
    expect(time).toHaveAttribute('datetime', item.createdAt);
    expect(screen.getByText(LONG_MESSAGE)).toHaveClass('break-words');
    expect(screen.getByRole('link', { name: 'View order' })).toHaveAttribute(
      'href',
      '/orders/weird%20id%2F1',
    );
    await expectNoA11yViolations(container);
  });

  it('should_show_an_explanation_inside_the_assistant_block_with_view_order', async () => {
    const item = explanationFixture({ message: `${EXPLANATION_TEXT} ${MARKUP_MESSAGE}` });
    const { container } = await shown(item);
    expect(
      screen.getByRole('heading', { level: 1, name: 'Cancellation explained' }),
    ).toBeInTheDocument();
    const label = screen.getByText('Written by the assistant from the order events');
    const block = label.parentElement as HTMLElement;
    expect(within(block).getByText(`${EXPLANATION_TEXT} ${MARKUP_MESSAGE}`)).toBeInTheDocument();
    expect(within(block).getByRole('link', { name: 'View order' })).toBeInTheDocument();
    expect(container.querySelector('b')).toBeNull();
    expect(container.querySelector('script')).toBeNull();
    const text = document.body.textContent;
    for (const advisory of ['Fake suggested action', 'fake-model', '0.9', 'fake-prompt-v1']) {
      expect(text).not.toContain(advisory);
    }
    await expectNoA11yViolations(container);
  });

  it('should_show_update_for_an_unknown_type_without_view_order_when_there_is_no_order', async () => {
    await shown(notificationFixture({ type: 'SOMETHING_NEW', orderId: null }));
    expect(screen.getByRole('heading', { level: 1, name: 'Update' })).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'View order' })).not.toBeInTheDocument();
  });

  it.each([
    ['an unknown id', () => notificationFixture().id, () => notificationDetailHandlers.one([])],
    [
      'another customer',
      () => 'aaaaaaaa-0000-4000-8000-000000000001',
      () =>
        notificationDetailHandlers.one([
          notificationFixture({
            id: 'aaaaaaaa-0000-4000-8000-000000000001',
            customerId: FOREIGN_CUSTOMER_ID,
          }),
        ]),
    ],
    ['a malformed id', () => 'not-a-uuid', () => notificationDetailHandlers.one([])],
  ])('should_show_the_same_not_found_for_%s', async (_label, id, handler) => {
    serveDetail(handler());
    const { container } = renderDetail(id());
    expect(
      await screen.findByRole('heading', { level: 1, name: 'Notification not found' }),
    ).toBeInTheDocument();
    expect(document.title).toBe('Notification | Parcel');
    expect(screen.getByText('It may have been removed, or the link is wrong.')).toBeVisible();
    expect(screen.getByRole('link', { name: 'Back to notifications' })).toHaveAttribute(
      'href',
      '/notifications',
    );
    expect(screen.queryByText('Fake notification message')).not.toBeInTheDocument();
    await expectNoA11yViolations(container);
  });

  it('should_show_no_access_without_retry_on_403', async () => {
    serveDetail(notificationDetailHandlers.failure(403));
    renderDetail(notificationFixture().id);
    expect(
      await screen.findByRole('heading', { name: "You don't have access to notifications." }),
    ).toBeVisible();
    expect(screen.queryByRole('button', { name: 'Try again' })).not.toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Go to the shop' })).toHaveAttribute('href', '/');
    expect(screen.queryByRole('button', { name: 'Go back' })).not.toBeInTheDocument();
  });

  it('should_show_the_error_with_its_reference_and_recover_on_retry', async () => {
    const item = notificationFixture({ type: 'ORDER_CONFIRMED' });
    serveDetail(notificationDetailHandlers.failure(500));
    const { container } = renderDetail(item.id);
    expect(
      await screen.findByRole('heading', { name: "We couldn't load this notification" }),
    ).toBeVisible();
    expect(screen.getByText(NOTIFICATIONS_REQUEST_ID)).toBeInTheDocument();
    await expectNoA11yViolations(container);
    serveDetail(notificationDetailHandlers.one([item]));
    await userEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(
      await screen.findByRole('heading', { level: 1, name: 'Order confirmed' }),
    ).toBeInTheDocument();
  });

  it('should_show_skeletons_only_after_300_ms', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: false });
    serveDetail(notificationDetailHandlers.timeout());
    renderDetail(notificationFixture().id);
    expect(screen.queryByText('Loading this notification')).not.toBeInTheDocument();
    await act(async () => {
      await vi.advanceTimersByTimeAsync(299);
    });
    expect(screen.queryByText('Loading this notification')).not.toBeInTheDocument();
    await act(async () => {
      await vi.advanceTimersByTimeAsync(1);
    });
    expect(screen.getByText('Loading this notification')).toBeInTheDocument();
  });

  it('should_go_back_in_history_when_opened_from_the_feed', async () => {
    const user = userEvent.setup();
    const { router } = await shown(notificationFixture(), { fromFeed: true });
    await user.click(screen.getByRole('link', { name: 'Back to notifications' }));
    expect(await screen.findByRole('heading', { name: 'Feed page' })).toBeInTheDocument();
    expect(router.state.historyAction).toBe('POP');
  });

  it('should_link_to_the_feed_when_opened_directly', async () => {
    const user = userEvent.setup();
    const { router } = await shown(notificationFixture());
    const back = screen.getByRole('link', { name: 'Back to notifications' });
    expect(back).toHaveAttribute('href', '/notifications');
    await user.click(back);
    expect(await screen.findByRole('heading', { name: 'Feed page' })).toBeInTheDocument();
    expect(router.state.historyAction).toBe('PUSH');
  });
});
