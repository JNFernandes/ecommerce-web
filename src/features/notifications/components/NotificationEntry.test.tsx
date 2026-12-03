import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createMemoryRouter, RouterProvider, useLocation } from 'react-router';
import { describe, expect, it } from 'vitest';
import { expectNoA11yViolations } from '@/shared/test/axe';
import { renderWithRouter } from '@/shared/test/render';
import type { NotificationRow } from '../hooks/useNotificationsFeed';
import { NotificationEntry } from './NotificationEntry';

const ID = '00000000-0000-4000-8000-000000000001';
const ORDER_ID = 'bbbbbbbb-0000-4000-8000-000000000002';

const row = (overrides: Partial<NotificationRow> = {}): NotificationRow => ({
  id: ID,
  kind: 'confirmed',
  word: 'Order confirmed',
  message: 'Fake: your order was confirmed.',
  createdAt: '2026-12-02T11:55:00.000Z',
  orderId: ORDER_ID,
  isNew: false,
  ...overrides,
});

function renderEntry(value: NotificationRow) {
  return renderWithRouter(
    <ul>
      <NotificationEntry row={value} />
    </ul>,
    '/notifications',
  );
}

describe('NotificationEntry', () => {
  it('should_link_the_heading_to_the_detail', async () => {
    const { container } = renderEntry(row());
    const heading = screen.getByRole('heading', { level: 2, name: 'Order confirmed' });
    const link = screen.getByRole('link', { name: 'Order confirmed' });
    expect(heading).toContainElement(link);
    expect(link).toHaveAttribute('href', `/notifications/${ID}`);
    expect(link).toHaveAttribute('id', `notification-${ID}`);
    expect(link).toHaveClass('min-h-11');
    expect(screen.getByRole('listitem')).toHaveTextContent('Fake: your order was confirmed.');
    await expectNoA11yViolations(container);
  });

  it('should_mark_a_new_entry_with_the_word_new_in_its_name', async () => {
    const { container } = renderEntry(row({ isNew: true }));
    expect(
      screen.getByRole('link', {
        // jsdom trims the space after the comma; browsers keep it.
        name: /^Order confirmed, ?New$/,
      }),
    ).toBeVisible();
    expect(screen.getByText('New')).toBeVisible();
    await expectNoA11yViolations(container);
  });

  it('should_not_mark_a_seen_entry', () => {
    renderEntry(row());
    expect(screen.queryByText('New')).not.toBeInTheDocument();
  });

  it('should_show_markup_in_the_message_as_text_shortened_to_two_lines', () => {
    const { container } = renderEntry(row({ message: '<b>card</b> declined <script>x</script>' }));
    const message = screen.getByText('<b>card</b> declined <script>x</script>');
    expect(message).toHaveClass('line-clamp-2', 'break-words');
    expect(container.querySelector('b')).toBeNull();
    expect(container.querySelector('script')).toBeNull();
  });

  it('should_link_view_order_described_by_the_heading', () => {
    renderEntry(row({ orderId: 'weird id/1' }));
    const view = screen.getByRole('link', { name: 'View order' });
    expect(view).toHaveAttribute('href', '/orders/weird%20id%2F1');
    expect(view).toHaveAccessibleDescription('Order confirmed');
    expect(view).toHaveClass('min-h-11');
  });

  it('should_have_no_view_order_without_an_order', () => {
    renderEntry(row({ orderId: null }));
    expect(screen.queryByRole('link', { name: 'View order' })).not.toBeInTheDocument();
  });

  it('should_show_update_for_an_unknown_type', () => {
    renderEntry(row({ kind: 'unknown', word: 'Update' }));
    expect(screen.getByRole('link', { name: 'Update' })).toBeVisible();
  });

  it('should_encode_the_id_in_the_detail_link', () => {
    renderEntry(row({ id: 'a b' }));
    expect(screen.getByRole('link', { name: 'Order confirmed' })).toHaveAttribute(
      'href',
      '/notifications/a%20b',
    );
  });

  it('should_open_the_detail_from_the_feed_and_note_the_entry_for_back', async () => {
    const user = userEvent.setup();
    function Detail() {
      const location = useLocation();
      return <p>Detail state: {JSON.stringify(location.state)}</p>;
    }
    const router = createMemoryRouter(
      [
        {
          path: '/notifications',
          element: (
            <ul>
              <NotificationEntry row={row()} />
            </ul>
          ),
        },
        { path: '/notifications/:notificationId', element: <Detail /> },
      ],
      { initialEntries: ['/notifications?filter=orders'] },
    );
    render(<RouterProvider router={router} />);
    await user.click(screen.getByRole('link', { name: 'Order confirmed' }));
    expect(await screen.findByText('Detail state: {"fromFeed":true}')).toBeInTheDocument();
    expect(router.state.location.pathname).toBe(`/notifications/${ID}`);
    await router.navigate(-1);
    expect(router.state.location.search).toBe('?filter=orders');
    expect(router.state.location.state).toStrictEqual({ focusTarget: `notification-${ID}` });
  });
});
