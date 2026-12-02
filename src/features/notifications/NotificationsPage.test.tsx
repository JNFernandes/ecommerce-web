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
  MARKUP_MESSAGE,
  NOTIFICATIONS_REQUEST_ID,
  type NotificationFixture,
} from '@/shared/test/handlers/notifications';
import { renderWithRouter } from '@/shared/test/render';
import { server } from '@/shared/test/server';
import { resetSession, startTestSession, testAdminProfile } from '@/shared/test/session';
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
    expect(document.title).toBe('Notifications');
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
      expect(screen.getAllByRole('link', { name: `${word}, new` })[0]).toBeVisible();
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
    expect(screen.queryByRole('button', { name: 'Retry' })).not.toBeInTheDocument();
  });

  it('should_show_the_error_with_its_reference_and_recover_on_retry', async () => {
    const feed = serve(manyNotifications(2));
    feed.answerWith(500);
    const { container } = renderPage();
    expect(
      await screen.findByRole('heading', { name: "We couldn't load your notifications." }),
    ).toBeVisible();
    expect(screen.getByText(NOTIFICATIONS_REQUEST_ID)).toBeVisible();
    await expectNoA11yViolations(container);
    feed.answerWith('ok');
    await userEvent.click(screen.getByRole('button', { name: 'Retry' }));
    expect(await screen.findByText('Showing 2 of 2')).toBeVisible();
  });

  it('should_show_the_error_for_an_invalid_answer', async () => {
    serve([]).answerWith('invalidBody');
    renderPage();
    expect(
      await screen.findByRole('heading', { name: "We couldn't load your notifications." }),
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
});
