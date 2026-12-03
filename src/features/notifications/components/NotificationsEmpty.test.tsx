import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { expectNoA11yViolations } from '@/shared/test/axe';
import { renderWithRouter } from '@/shared/test/render';
import { NotificationsEmpty } from './NotificationsEmpty';

describe('NotificationsEmpty', () => {
  it('should_say_there_are_no_notifications_and_link_to_the_shop', async () => {
    const { container } = renderWithRouter(<NotificationsEmpty />);
    expect(screen.getByRole('heading', { level: 2, name: 'No notifications yet' })).toBeVisible();
    expect(screen.getByText('Updates about your orders appear here.')).toBeVisible();
    expect(screen.getByRole('link', { name: 'Go to the shop' })).toHaveAttribute('href', '/');
    await expectNoA11yViolations(container);
  });

  describe('filtered', () => {
    function renderFiltered(hasMore: boolean) {
      const onLoadMore = vi.fn();
      const onShowAll = vi.fn();
      const view = renderWithRouter(
        <NotificationsEmpty
          variant="filtered"
          hasMore={hasMore}
          isLoadingMore={false}
          onLoadMore={onLoadMore}
          onShowAll={onShowAll}
        />,
      );
      return { ...view, onLoadMore, onShowAll };
    }

    it('should_say_no_order_updates_were_loaded_and_offer_load_more', async () => {
      const { container, onLoadMore } = renderFiltered(true);
      expect(
        screen.getByRole('heading', {
          level: 2,
          name: 'No order updates in the notifications loaded so far.',
        }),
      ).toBeVisible();
      expect(screen.queryByRole('link', { name: 'Go to the shop' })).not.toBeInTheDocument();
      await userEvent.click(screen.getByRole('button', { name: 'Load more' }));
      expect(onLoadMore).toHaveBeenCalledOnce();
      await expectNoA11yViolations(container);
    });

    it('should_not_offer_load_more_when_everything_is_loaded', () => {
      renderFiltered(false);
      expect(screen.queryByRole('button', { name: 'Load more' })).not.toBeInTheDocument();
    });

    it('should_switch_to_all', async () => {
      const { onShowAll } = renderFiltered(false);
      await userEvent.click(screen.getByRole('button', { name: 'Show all notifications' }));
      expect(onShowAll).toHaveBeenCalledOnce();
    });
  });
});
