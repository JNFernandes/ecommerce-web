import { renderHook } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { orderIds } from '@/shared/test/handlers/orders';
import { useStatusAnnouncements } from './useStatusAnnouncements';

type Seen = { readonly orderId: string; readonly status: string };

function renderAnnouncements(initial: readonly Seen[]) {
  return renderHook(({ orders }: { orders: readonly Seen[] }) => useStatusAnnouncements(orders), {
    initialProps: { orders: initial },
  });
}

const pendingA = { orderId: orderIds.pending, status: 'PENDING' };
const pendingB = { orderId: orderIds.missing, status: 'PENDING' };

describe('useStatusAnnouncements', () => {
  it('should_not_announce_orders_seen_for_the_first_time', () => {
    const { result, rerender } = renderAnnouncements([pendingA]);
    expect(result.current).toBe('');
    rerender({ orders: [pendingA, { orderId: orderIds.confirmed, status: 'CONFIRMED' }] });
    expect(result.current).toBe('');
  });

  it.each([
    ['CONFIRMED', 'Order AAAAAAAA is now confirmed'],
    ['CANCELLED', 'Order AAAAAAAA is now cancelled'],
    ['ON_HOLD', 'Order AAAAAAAA status changed'],
  ])('should_announce_a_change_to_%s', (status, message) => {
    const { result, rerender } = renderAnnouncements([pendingA]);
    rerender({ orders: [{ ...pendingA, status }] });
    expect(result.current).toBe(message);
  });

  it('should_announce_each_change_once', () => {
    const { result, rerender } = renderAnnouncements([pendingA, pendingB]);
    const confirmedA = { ...pendingA, status: 'CONFIRMED' };
    rerender({ orders: [confirmedA, pendingB] });
    expect(result.current).toBe('Order AAAAAAAA is now confirmed');
    // A re-render with the same statuses keeps the same text: nothing new is announced.
    rerender({ orders: [confirmedA, pendingB] });
    expect(result.current).toBe('Order AAAAAAAA is now confirmed');
    rerender({ orders: [confirmedA, { ...pendingB, status: 'CANCELLED' }] });
    expect(result.current).toBe('Order DDDDDDDD is now cancelled');
  });

  it('should_not_announce_a_repeated_equal_status', () => {
    const { result, rerender } = renderAnnouncements([pendingA]);
    rerender({ orders: [{ ...pendingA }] });
    rerender({ orders: [{ ...pendingA }] });
    expect(result.current).toBe('');
  });

  it('should_join_two_changes_of_one_render_into_one_message', () => {
    const { result, rerender } = renderAnnouncements([pendingA, pendingB]);
    rerender({
      orders: [
        { ...pendingA, status: 'CONFIRMED' },
        { ...pendingB, status: 'CANCELLED' },
      ],
    });
    expect(result.current).toBe('Order AAAAAAAA is now confirmed. Order DDDDDDDD is now cancelled');
  });

  it('should_remember_orders_by_id_across_paging_and_tab_changes', () => {
    const { result, rerender } = renderAnnouncements([pendingA, pendingB]);
    // Another tab shows only B; then A comes back already confirmed.
    rerender({ orders: [pendingB] });
    expect(result.current).toBe('');
    rerender({ orders: [{ ...pendingA, status: 'CONFIRMED' }, pendingB] });
    expect(result.current).toBe('Order AAAAAAAA is now confirmed');
    // B moves to a later page position: same status, nothing to announce.
    rerender({ orders: [pendingB, { ...pendingA, status: 'CONFIRMED' }] });
    expect(result.current).toBe('Order AAAAAAAA is now confirmed');
  });
});
