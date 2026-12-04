import { describe, expect, it } from 'vitest';
import {
  buildOrderTimeline,
  cancellationOutcome,
  dedupeOrders,
  deriveOrderNotices,
  EXPLANATION_LABEL,
  isPendingStatus,
  itemCount,
  shortOrderId,
  statusChangeMessage,
  statusWord,
  type NoticeItem,
  uniqueOrders,
} from './orders';

const ORDER_ID = '2ef4c203-6a1b-4c1e-9d6f-0f0e0d0c0b0a';
const OTHER_ORDER_ID = '9a9a9a9a-1111-4222-8333-444455556666';
const CUSTOMER_ID = 'customer-fake-1';
const PLACED = '2026-12-02T10:00:00.000Z';
const CONFIRMED = '2026-12-02T10:00:04.000Z';
const CANCELLED = '2026-12-02T10:00:05.000Z';
const REFUNDED = '2026-12-02T10:00:09.000Z';

describe('shortOrderId', () => {
  it('should_take_the_first_eight_characters_in_upper_case', () => {
    expect(shortOrderId(ORDER_ID)).toBe('2EF4C203');
  });
});

describe('isPendingStatus', () => {
  it.each([
    ['PENDING', true],
    ['CONFIRMED', false],
    ['CANCELLED', false],
    ['ON_HOLD', false],
  ])('should_say_%s_is_pending_%s', (status, pending) => {
    expect(isPendingStatus(status)).toBe(pending);
  });
});

describe('statusWord', () => {
  it.each([
    ['PENDING', 'Pending'],
    ['CONFIRMED', 'Confirmed'],
    ['CANCELLED', 'Cancelled'],
    ['ON_HOLD', 'Unknown'],
    ['toString', 'Unknown'],
  ])('should_name_%s_as_%s', (status, word) => {
    expect(statusWord(status)).toBe(word);
  });
});

describe('itemCount', () => {
  it('should_sum_the_quantities', () => {
    expect(itemCount([{ quantity: 2 }, { quantity: 1 }, { quantity: 4 }])).toBe(7);
  });

  it('should_be_null_when_the_items_are_not_known_yet', () => {
    expect(itemCount(null)).toBeNull();
  });
});

describe('statusChangeMessage', () => {
  it.each([
    ['CONFIRMED', 'Order 2EF4C203 is now confirmed'],
    ['CANCELLED', 'Order 2EF4C203 is now cancelled'],
    ['PENDING', 'Order 2EF4C203 status changed'],
    ['ON_HOLD', 'Order 2EF4C203 status changed'],
  ])('should_announce_%s', (status, message) => {
    expect(statusChangeMessage(ORDER_ID, status)).toBe(message);
  });
});

describe('buildOrderTimeline', () => {
  const base = { placedAt: PLACED, confirmedAt: null, cancelledAt: null };

  it('should_show_the_placed_step_and_the_waiting_step_for_a_pending_order', () => {
    expect(buildOrderTimeline({ ...base, status: 'PENDING' }, null)).toEqual([
      { id: 'placed', at: PLACED, title: 'Order placed', source: 'Orders', state: 'done' },
      {
        id: 'waiting',
        at: null,
        title: 'Confirming payment and stock',
        source: 'We are confirming payment and stock',
        state: 'pending',
      },
    ]);
  });

  it('should_show_the_confirmed_step_with_its_time', () => {
    expect(
      buildOrderTimeline({ ...base, status: 'CONFIRMED', confirmedAt: CONFIRMED }, null),
    ).toEqual([
      { id: 'placed', at: PLACED, title: 'Order placed', source: 'Orders', state: 'done' },
      { id: 'confirmed', at: CONFIRMED, title: 'Confirmed', source: 'Orders', state: 'done' },
    ]);
  });

  it('should_show_the_cancelled_step_without_a_refund', () => {
    expect(
      buildOrderTimeline({ ...base, status: 'CANCELLED', cancelledAt: CANCELLED }, null),
    ).toEqual([
      { id: 'placed', at: PLACED, title: 'Order placed', source: 'Orders', state: 'done' },
      { id: 'cancelled', at: CANCELLED, title: 'Cancelled', source: 'Orders', state: 'failed' },
    ]);
  });

  it('should_add_the_refund_step_after_the_cancelled_step', () => {
    const steps = buildOrderTimeline(
      { ...base, status: 'CANCELLED', cancelledAt: CANCELLED },
      REFUNDED,
    );
    expect(steps.map((step) => step.id)).toEqual(['placed', 'cancelled', 'refunded']);
    expect(steps[2]).toEqual({
      id: 'refunded',
      at: REFUNDED,
      title: 'Payment refunded',
      source: 'Payments',
      state: 'done',
    });
  });

  it('should_ignore_a_refund_for_an_order_that_is_not_cancelled', () => {
    const steps = buildOrderTimeline({ ...base, status: 'CONFIRMED' }, REFUNDED);
    expect(steps.map((step) => step.id)).toEqual(['placed', 'confirmed']);
  });

  it('should_end_an_unknown_status_with_a_neutral_final_step', () => {
    expect(buildOrderTimeline({ ...base, status: 'ON_HOLD' }, null)).toEqual([
      { id: 'placed', at: PLACED, title: 'Order placed', source: 'Orders', state: 'done' },
      { id: 'unknown', at: null, title: 'Status: Unknown', source: 'Orders', state: 'terminal' },
    ]);
  });

  it('should_keep_the_placed_step_without_a_time_when_placed_at_is_missing', () => {
    const [placed] = buildOrderTimeline({ ...base, placedAt: null, status: 'PENDING' }, null);
    expect(placed).toMatchObject({ id: 'placed', at: null, state: 'done' });
  });

  it('should_never_produce_any_other_step', () => {
    const ids = new Set(
      ['PENDING', 'CONFIRMED', 'CANCELLED', 'ON_HOLD'].flatMap((status) =>
        buildOrderTimeline(
          { status, placedAt: PLACED, confirmedAt: CONFIRMED, cancelledAt: CANCELLED },
          REFUNDED,
        ).map((step) => step.id),
      ),
    );
    expect([...ids].sort()).toEqual([
      'cancelled',
      'confirmed',
      'placed',
      'refunded',
      'unknown',
      'waiting',
    ]);
  });
});

function notice(overrides: Partial<NoticeItem>): NoticeItem {
  return {
    customerId: CUSTOMER_ID,
    orderId: ORDER_ID,
    type: 'ORDER_CANCELLED',
    message: 'Fake message',
    createdAt: CANCELLED,
    ...overrides,
  };
}

describe('deriveOrderNotices', () => {
  const scope = { customerId: CUSTOMER_ID, orderId: ORDER_ID };

  it('should_take_the_first_explanation_and_the_first_refund', () => {
    const items = [
      notice({ type: 'ORDER_FAILURE_EXPLANATION', message: 'Newest', createdAt: REFUNDED }),
      notice({ type: 'PAYMENT_REFUNDED', createdAt: REFUNDED }),
      notice({ type: 'ORDER_FAILURE_EXPLANATION', message: 'Older', createdAt: CANCELLED }),
      notice({ type: 'PAYMENT_REFUNDED', createdAt: CANCELLED }),
    ];
    expect(deriveOrderNotices(items, scope)).toEqual({
      explanation: { message: 'Newest', createdAt: REFUNDED },
      refundedAt: REFUNDED,
    });
  });

  it('should_ignore_items_of_another_customer_or_another_order', () => {
    const items = [
      notice({ type: 'ORDER_FAILURE_EXPLANATION', customerId: 'customer-fake-2' }),
      notice({ type: 'PAYMENT_REFUNDED', orderId: OTHER_ORDER_ID }),
      notice({ type: 'ORDER_FAILURE_EXPLANATION', orderId: null }),
    ];
    expect(deriveOrderNotices(items, scope)).toEqual({ explanation: null, refundedAt: null });
  });

  it('should_ignore_unknown_types', () => {
    const items = [notice({ type: 'SOMETHING_NEW' }), notice({ type: 'ORDER_CANCELLED' })];
    expect(deriveOrderNotices(items, scope)).toEqual({ explanation: null, refundedAt: null });
  });
});

describe('cancellationOutcome', () => {
  const explanation = { message: 'The card was declined.', createdAt: REFUNDED };

  it('should_prefer_the_assistant_explanation_with_its_label', () => {
    expect(cancellationOutcome({ cancellationReason: 'payment failed' }, explanation)).toEqual({
      kind: 'explained',
      text: 'The card was declined.',
      label: 'Written by the assistant from the order events',
    });
    expect(EXPLANATION_LABEL).toBe('Written by the assistant from the order events');
  });

  it('should_fall_back_to_the_reason', () => {
    expect(
      cancellationOutcome({ cancellationReason: 'payment failed: card declined' }, null),
    ).toEqual({ kind: 'reason', text: 'payment failed: card declined' });
  });

  it.each([null, ''])('should_be_plain_for_reason_%j', (cancellationReason) => {
    expect(cancellationOutcome({ cancellationReason }, null)).toEqual({ kind: 'plain' });
  });
});

describe('dedupeOrders', () => {
  const row = (orderId: string, customerId = CUSTOMER_ID, status = 'PENDING') => ({
    orderId,
    customerId,
    status,
  });

  it('should_flatten_pages_keeping_the_first_occurrence_of_each_order', () => {
    const pages = [
      { items: [row('a'), row('b', CUSTOMER_ID, 'CONFIRMED')] },
      { items: [row('b', CUSTOMER_ID, 'PENDING'), row('c')] },
    ];
    expect(dedupeOrders(pages, CUSTOMER_ID)).toEqual([
      row('a'),
      row('b', CUSTOMER_ID, 'CONFIRMED'),
      row('c'),
    ]);
  });

  it('should_drop_orders_of_another_customer', () => {
    const pages = [{ items: [row('a'), row('x', 'customer-fake-2'), row('b')] }];
    expect(dedupeOrders(pages, CUSTOMER_ID).map((order) => order.orderId)).toEqual(['a', 'b']);
  });

  it('should_be_empty_without_pages', () => {
    expect(dedupeOrders([], CUSTOMER_ID)).toEqual([]);
  });
});

describe('uniqueOrders', () => {
  const row = (orderId: string, customerId: string, status = 'PENDING') => ({
    orderId,
    customerId,
    status,
  });

  it('should_flatten_pages_in_order_keeping_the_first_occurrence_of_each_order', () => {
    const pages = [
      { items: [row('a', 'customer-fake-1'), row('b', 'customer-fake-2', 'CONFIRMED')] },
      { items: [row('b', 'customer-fake-2', 'PENDING'), row('c', 'customer-fake-3')] },
      { items: [row('a', 'customer-fake-1', 'CANCELLED'), row('d', 'customer-fake-1')] },
    ];
    expect(uniqueOrders(pages)).toEqual([
      row('a', 'customer-fake-1'),
      row('b', 'customer-fake-2', 'CONFIRMED'),
      row('c', 'customer-fake-3'),
      row('d', 'customer-fake-1'),
    ]);
  });

  it('should_keep_orders_of_every_customer', () => {
    const pages = [{ items: [row('a', 'customer-fake-1'), row('x', 'customer-fake-2')] }];
    expect(uniqueOrders(pages).map((order) => order.customerId)).toEqual([
      'customer-fake-1',
      'customer-fake-2',
    ]);
  });

  it('should_work_on_rows_without_a_customer_id', () => {
    expect(uniqueOrders([{ items: [{ orderId: 'a' }, { orderId: 'a' }] }])).toEqual([
      { orderId: 'a' },
    ]);
  });

  it('should_be_empty_without_pages', () => {
    expect(uniqueOrders([])).toEqual([]);
  });
});
