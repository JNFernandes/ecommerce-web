import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { ApiError } from '@/shared/api/errors';
import { expectNoA11yViolations } from '@/shared/test/axe';
import { renderWithRouter } from '@/shared/test/render';
import type { NotificationRow } from '../hooks/useNotificationsFeed';
import { NotificationList, type NotificationListProps } from './NotificationList';

const rowAt = (n: number): NotificationRow => ({
  id: `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`,
  kind: n % 2 === 0 ? 'confirmed' : 'cancelled',
  word: n % 2 === 0 ? 'Order confirmed' : 'Order cancelled',
  message: `Fake notification ${String(n)}`,
  createdAt: '2026-12-02T11:55:00.000Z',
  orderId: null,
  isNew: false,
});

const rows = [1, 2, 3].map(rowAt);

function renderList(overrides: Partial<NotificationListProps> = {}) {
  const props: NotificationListProps = {
    rows,
    loadedCount: rows.length,
    total: 45,
    hasMore: true,
    isLoadingMore: false,
    onLoadMore: vi.fn(),
    moreError: null,
    onRetryMore: vi.fn(),
    focusRowId: null,
    ...overrides,
  };
  return { ...renderWithRouter(<NotificationList {...props} />, '/notifications'), props };
}

describe('NotificationList', () => {
  it('should_list_one_item_per_row_in_order_with_the_count', async () => {
    const { container } = renderList();
    const items = screen.getAllByRole('listitem');
    expect(items).toHaveLength(3);
    expect(items[0]).toHaveTextContent('Fake notification 1');
    expect(items[2]).toHaveTextContent('Fake notification 3');
    expect(screen.getByText('Showing 3 of 45')).toBeVisible();
    await expectNoA11yViolations(container);
  });

  it('should_load_more_on_request', async () => {
    const { props } = renderList();
    await userEvent.click(screen.getByRole('button', { name: 'Load more' }));
    expect(props.onLoadMore).toHaveBeenCalledOnce();
  });

  it('should_mark_load_more_busy_while_a_page_loads', () => {
    renderList({ isLoadingMore: true });
    expect(screen.getByRole('button', { name: 'Load more' })).toHaveAttribute('aria-busy', 'true');
  });

  it('should_hide_load_more_when_everything_is_loaded', () => {
    renderList({ hasMore: false, total: 3 });
    expect(screen.queryByRole('button', { name: 'Load more' })).not.toBeInTheDocument();
    expect(screen.getByText('Showing 3 of 3')).toBeVisible();
  });

  it('should_move_focus_to_the_first_added_entry', () => {
    renderList({ focusRowId: rowAt(3).id });
    expect(screen.getAllByRole('link')[2]).toHaveFocus();
  });

  it('should_keep_the_entries_and_offer_retry_when_more_fails', async () => {
    const moreError = new ApiError({
      status: 500,
      code: 'HTTP_500',
      messageKey: 'server',
      requestId: 'req-fake-notifications-1',
    });
    const { container, props } = renderList({ moreError });
    expect(screen.getAllByRole('listitem')).toHaveLength(3);
    expect(screen.getByRole('alert')).toHaveTextContent("We couldn't load more notifications.");
    expect(screen.getByText('req-fake-notifications-1')).toBeVisible();
    await userEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(props.onRetryMore).toHaveBeenCalledOnce();
    await expectNoA11yViolations(container);
  });
});
