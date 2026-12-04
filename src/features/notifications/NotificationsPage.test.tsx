import { focusManager } from '@tanstack/react-query';
import { act, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { resetSeenMarker } from '@/shared/store/notificationsSeen';
import { expectNoA11yViolations } from '@/shared/test/axe';
import {
  everyType,
  feedHandler,
  LONG_MESSAGE,
  manyNotifications,
  minutesBefore,
  MARKUP_MESSAGE,
  NOTIFICATIONS_REQUEST_ID,
  notificationFixture,
  type NotificationFixture,
} from '@/shared/test/handlers/notifications';
import { renderWithRouter } from '@/shared/test/render';
import { server } from '@/shared/test/server';
import { resetSession, startTestSession, testAdminProfile } from '@/shared/test/session';
import { useNotificationBadge } from './hooks/useNotificationBadge';
import { NotificationsPage } from './NotificationsPage';

function serve(fixtures: readonly NotificationFixture[], options?: { scoped?: boolean }) {
  const feed = feedHandler(fixtures, options);
  server.use(feed.handler);
  return feed;
}

const renderPage = () => renderWithRouter(<NotificationsPage />, '/notifications');

beforeEach(() => {
  startTestSession();
});

afterEach(() => {
  resetSession();
  resetSeenMarker();
  vi.useRealTimers();
});

describe('NotificationsPage', () => {
  it('should_set_the_title_and_a_focusable_heading', () => {
    serve([]);
    renderPage();
    expect(document.title).toBe('Notifications | Parcel');
    expect(screen.getByRole('heading', { level: 1, name: 'Notifications' })).toHaveAttribute(
      'tabindex',
      '-1',
    );
  });

  it('should_list_every_type_with_new_markers_and_literal_text', async () => {
    serve(everyType(), { scoped: false });
    const { container } = renderPage();
    const list = await screen.findByRole('list');
    const items = within(list).getAllByRole('listitem');
    expect(items).toHaveLength(8);
    for (const word of [
      'Order received',
      'Order confirmed',
      'Order cancelled',
      'Payment refunded',
      'Cancellation explained',
      'Update',
    ]) {
      expect(screen.getAllByRole('link', { name: new RegExp(`^${word}, ?New$`) })[0]).toBeVisible();
    }
    expect(screen.queryByText('Fake: foreign.')).not.toBeInTheDocument();
    expect(screen.getByText(MARKUP_MESSAGE)).toBeVisible();
    expect(container.querySelector('script')).toBeNull();
    expect(screen.getByText(LONG_MESSAGE)).toHaveClass('break-words');
    expect(screen.getByText('Showing 8 of 9')).toBeVisible();
    expect(screen.getAllByRole('link', { name: 'View order' })).toHaveLength(7);
    await expectNoA11yViolations(container);
  });

  it('should_load_more_and_move_focus_to_the_first_added_entry', async () => {
    const fixtures = manyNotifications(25);
    serve(fixtures);
    renderPage();
    await screen.findByText('Showing 20 of 25');
    await userEvent.click(screen.getByRole('button', { name: 'Load more' }));
    await screen.findByText('Showing 25 of 25');
    expect(document.getElementById(`notification-${fixtures[20]?.id ?? ''}`)).toHaveFocus();
    expect(screen.queryByRole('button', { name: 'Load more' })).not.toBeInTheDocument();
  });

  it('should_show_skeletons_only_after_300_ms', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: false });
    serve([]).answerWith('timeout');
    renderPage();
    expect(screen.queryByText('Loading notifications')).not.toBeInTheDocument();
    await act(async () => {
      await vi.advanceTimersByTimeAsync(299);
    });
    expect(screen.queryByText('Loading notifications')).not.toBeInTheDocument();
    await act(async () => {
      await vi.advanceTimersByTimeAsync(1);
    });
    expect(screen.getByText('Loading notifications')).toBeInTheDocument();
  });

  it('should_show_the_empty_state', async () => {
    serve([]);
    const { container } = renderPage();
    expect(await screen.findByRole('heading', { name: 'No notifications yet' })).toBeVisible();
    expect(screen.getByRole('link', { name: 'Go to the shop' })).toHaveAttribute('href', '/');
    await expectNoA11yViolations(container);
  });

  it('should_say_notifications_are_for_customers_without_a_request', async () => {
    resetSession();
    startTestSession(testAdminProfile);
    const feed = serve([]);
    renderPage();
    expect(
      screen.getByRole('heading', { name: 'Notifications are available for customer accounts.' }),
    ).toBeVisible();
    await new Promise((resolve) => {
      setTimeout(resolve, 20);
    });
    expect(feed.requests).toHaveLength(0);
  });

  it('should_show_no_access_without_retry_on_403', async () => {
    serve([]).answerWith(403);
    renderPage();
    expect(
      await screen.findByRole('heading', { name: "You don't have access to notifications." }),
    ).toBeVisible();
    expect(screen.queryByRole('button', { name: 'Try again' })).not.toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Go to the shop' })).toHaveAttribute('href', '/');
    expect(screen.queryByRole('button', { name: 'Go back' })).not.toBeInTheDocument();
  });

  it('should_show_the_error_with_its_reference_and_recover_on_retry', async () => {
    const feed = serve(manyNotifications(2));
    feed.answerWith(500);
    const { container } = renderPage();
    expect(
      await screen.findByRole('heading', { name: "We couldn't load your notifications" }),
    ).toBeVisible();
    expect(screen.getByText(NOTIFICATIONS_REQUEST_ID)).toBeVisible();
    await expectNoA11yViolations(container);
    feed.answerWith('ok');
    await userEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(await screen.findByText('Showing 2 of 2')).toBeVisible();
  });

  it('should_show_the_error_for_an_invalid_answer', async () => {
    serve([]).answerWith('invalidBody');
    renderPage();
    expect(
      await screen.findByRole('heading', { name: "We couldn't load your notifications" }),
    ).toBeVisible();
  });

  it('should_keep_long_text_within_a_narrow_screen', async () => {
    serve(everyType());
    renderPage();
    const item = (await screen.findByText(LONG_MESSAGE)).closest('li');
    expect(item).toHaveClass('min-w-0');
    await waitFor(() => {
      expect(screen.getByText(LONG_MESSAGE)).toHaveClass('break-words');
    });
  });

  describe('with the header badge (US2)', () => {
    /** The badge as the header shows it, next to the open feed. */
    function BadgeProbe() {
      const { count } = useNotificationBadge();
      return <p>Badge: {count === null ? 'none' : String(count)}</p>;
    }

    afterEach(() => {
      act(() => {
        focusManager.setFocused(undefined);
      });
    });

    it('should_show_an_arrival_at_the_top_announced_while_the_badge_stays_clear', async () => {
      // The 30 s refresh runs on `setInterval`; requests keep real `setTimeout`.
      vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] });
      const feed = serve(manyNotifications(3));
      renderWithRouter(
        <>
          <BadgeProbe />
          <NotificationsPage />
        </>,
        '/notifications',
      );
      await screen.findByText('Showing 3 of 3');
      await waitFor(() => {
        expect(screen.getByText('Badge: 0')).toBeInTheDocument();
      });
      const arrival = notificationFixture({
        type: 'PAYMENT_REFUNDED',
        createdAt: minutesBefore(-1),
      });
      feed.push(arrival);
      await act(async () => {
        await vi.advanceTimersByTimeAsync(30_000);
      });
      await screen.findByText('Showing 4 of 4');
      const first = within(screen.getByRole('list')).getAllByRole('listitem')[0];
      expect(first).toHaveTextContent('Payment refunded');
      expect(within(first as HTMLElement).getByText('New')).toBeVisible();
      expect(
        screen.getAllByRole('status').some((region) => region.textContent === '1 new notification'),
      ).toBe(true);
      expect(screen.getByText('Badge: 0')).toBeInTheDocument();
    });
  });

  describe('filter (US5)', () => {
    it('should_offer_all_and_order_updates_as_tabs_with_one_tab_stop', async () => {
      const user = userEvent.setup();
      serve(everyType());
      const { container } = renderPage();
      await screen.findByText('Showing 8 of 8');
      const tablist = screen.getByRole('tablist', { name: 'Show' });
      const all = within(tablist).getByRole('tab', { name: 'All' });
      const orders = within(tablist).getByRole('tab', { name: 'Order updates' });
      expect(all).toHaveAttribute('aria-selected', 'true');
      expect(all).toHaveAttribute('tabindex', '0');
      expect(orders).toHaveAttribute('tabindex', '-1');
      all.focus();
      await user.keyboard('{ArrowRight}');
      expect(orders).toHaveFocus();
      expect(orders).toHaveAttribute('aria-selected', 'true');
      const list = screen.getByRole('list');
      expect(within(list).getAllByRole('listitem')).toHaveLength(5);
      for (const hidden of ['Payment refunded', 'Cancellation explained', 'Update']) {
        expect(within(list).queryByRole('link', { name: hidden })).not.toBeInTheDocument();
      }
      expect(screen.getByText('Showing 8 of 8')).toBeInTheDocument();
      await expectNoA11yViolations(container);
    });

    it('should_keep_the_filter_from_the_url', async () => {
      serve(everyType());
      renderWithRouter(<NotificationsPage />, '/notifications?filter=orders');
      const list = await screen.findByRole('list');
      expect(within(list).getAllByRole('listitem')).toHaveLength(5);
      expect(screen.getByRole('tab', { name: 'Order updates' })).toHaveAttribute(
        'aria-selected',
        'true',
      );
    });

    it('should_show_the_filtered_empty_state_and_switch_back_to_all', async () => {
      const user = userEvent.setup();
      serve([notificationFixture({ type: 'PAYMENT_REFUNDED' })]);
      const { container } = renderWithRouter(<NotificationsPage />, '/notifications?filter=orders');
      expect(
        await screen.findByRole('heading', {
          name: 'No order updates in the notifications loaded so far.',
        }),
      ).toBeVisible();
      expect(screen.queryByRole('button', { name: 'Load more' })).not.toBeInTheDocument();
      await expectNoA11yViolations(container);
      await user.click(screen.getByRole('button', { name: 'Show all notifications' }));
      expect(await screen.findByRole('link', { name: /Payment refunded/ })).toBeVisible();
      expect(screen.getByRole('tab', { name: 'All' })).toHaveAttribute('aria-selected', 'true');
    });
  });
});
