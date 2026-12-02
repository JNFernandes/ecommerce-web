import { describe, expect, it } from 'vitest';
import {
  badgeLabel,
  badgeText,
  dedupeNotifications,
  isNewNotification,
  isOrderUpdate,
  kindWord,
  newNotificationsMessage,
  notificationKind,
  type NotificationKind,
  type SeenMarkerView,
} from './notifications';

const OWN = 'customer-fake-1';
const FOREIGN = 'customer-fake-2';

const item = (id: string, createdAt: string, customerId = OWN) => ({ id, createdAt, customerId });

const marker = (overrides: Partial<SeenMarkerView> = {}): SeenMarkerView => ({
  watermark: null,
  watermarkIds: new Set(),
  openedIds: new Set(),
  ...overrides,
});

describe('notificationKind', () => {
  it.each([
    ['ORDER_RECEIVED', 'received'],
    ['ORDER_CONFIRMED', 'confirmed'],
    ['ORDER_CANCELLED', 'cancelled'],
    ['PAYMENT_REFUNDED', 'refunded'],
    ['ORDER_FAILURE_EXPLANATION', 'explanation'],
  ])('should_map_the_documented_type_%s', (type, kind) => {
    expect(notificationKind(type)).toBe(kind);
  });

  it.each(['SOMETHING_NEW', '', '__proto__', 'constructor', 'toString', 'order_confirmed'])(
    'should_map_the_unknown_type_%j_to_unknown',
    (type) => {
      expect(notificationKind(type)).toBe('unknown');
    },
  );
});

describe('kindWord', () => {
  it.each([
    ['received', 'Order received'],
    ['confirmed', 'Order confirmed'],
    ['cancelled', 'Order cancelled'],
    ['refunded', 'Payment refunded'],
    ['explanation', 'Cancellation explained'],
    ['unknown', 'Update'],
  ] as const)('should_name_the_kind_%s', (kind, word) => {
    expect(kindWord(kind)).toBe(word);
  });
});

describe('isOrderUpdate', () => {
  it('should_count_only_order_status_changes_as_order_updates', () => {
    const kinds: NotificationKind[] = [
      'received',
      'confirmed',
      'cancelled',
      'refunded',
      'explanation',
      'unknown',
    ];
    expect(kinds.filter(isOrderUpdate)).toEqual(['received', 'confirmed', 'cancelled']);
  });
});

describe('newNotificationsMessage', () => {
  it('should_use_the_singular_for_one', () => {
    expect(newNotificationsMessage(1)).toBe('1 new notification');
  });

  it('should_use_the_plural_for_more_than_one', () => {
    expect(newNotificationsMessage(3)).toBe('3 new notifications');
  });
});

describe('badgeText', () => {
  it.each([
    [null, null],
    [0, null],
    [1, '1'],
    [9, '9'],
    [10, '9+'],
    [150, '9+'],
  ])('should_show_%j_as_%j', (count, text) => {
    expect(badgeText(count)).toBe(text);
  });
});

describe('badgeLabel', () => {
  it.each([
    [null, 'Notifications'],
    [0, 'Notifications'],
    [1, 'Notifications, 1 unread'],
    [3, 'Notifications, 3 unread'],
    [9, 'Notifications, 9 unread'],
    [10, 'Notifications, more than 9 unread'],
  ])('should_name_%j_as_%j', (count, label) => {
    expect(badgeLabel(count)).toBe(label);
  });
});

describe('dedupeNotifications', () => {
  it('should_flatten_pages_keeping_the_first_occurrence_of_each_id', () => {
    const first = item('a', '2026-12-02T10:00:00.000Z');
    const repeated = { ...item('a', '2026-12-02T09:00:00.000Z'), extra: true };
    const pages = [
      { items: [first, item('b', '2026-12-02T09:30:00.000Z')] },
      { items: [repeated, item('c', '2026-12-02T08:00:00.000Z')] },
    ];
    const rows = dedupeNotifications(pages, OWN);
    expect(rows.map((row) => row.id)).toEqual(['a', 'b', 'c']);
    expect(rows[0]).toBe(first);
  });

  it('should_drop_the_items_of_another_customer', () => {
    const pages = [
      { items: [item('a', '2026-12-02T10:00:00.000Z', FOREIGN), item('b', '2026-12-02T09:00Z')] },
    ];
    expect(dedupeNotifications(pages, OWN).map((row) => row.id)).toEqual(['b']);
  });

  it('should_return_nothing_for_no_pages', () => {
    expect(dedupeNotifications([], OWN)).toEqual([]);
  });
});

describe('isNewNotification', () => {
  const watermark = '2026-12-02T10:00:00.000Z';

  it('should_count_every_item_as_new_before_the_feed_was_opened', () => {
    expect(isNewNotification(item('a', '2020-01-01T00:00:00.000Z'), marker())).toBe(true);
  });

  it('should_count_an_item_recorded_after_the_watermark_as_new', () => {
    expect(isNewNotification(item('a', '2026-12-02T10:00:01.000Z'), marker({ watermark }))).toBe(
      true,
    );
  });

  it('should_not_count_an_item_recorded_before_the_watermark', () => {
    expect(isNewNotification(item('a', '2026-12-02T09:59:59.000Z'), marker({ watermark }))).toBe(
      false,
    );
  });

  it('should_compare_times_not_strings', () => {
    // 09:30Z written with an offset sorts after the watermark as text but is earlier in time.
    expect(isNewNotification(item('a', '2026-12-02T10:30:00+01:00'), marker({ watermark }))).toBe(
      false,
    );
  });

  it('should_count_an_item_at_the_watermark_as_new_only_when_it_was_not_seen_there', () => {
    const seen = marker({ watermark, watermarkIds: new Set(['a']) });
    expect(isNewNotification(item('a', watermark), seen)).toBe(false);
    expect(isNewNotification(item('b', watermark), seen)).toBe(true);
  });

  it('should_never_count_an_opened_item_as_new', () => {
    const opened = marker({ openedIds: new Set(['a']) });
    expect(isNewNotification(item('a', '2026-12-02T10:00:00.000Z'), opened)).toBe(false);
    expect(
      isNewNotification(
        item('a', '2026-12-02T11:00:00.000Z'),
        marker({ watermark, openedIds: new Set(['a']) }),
      ),
    ).toBe(false);
  });

  it('should_never_count_an_item_with_an_unparsable_time_as_new', () => {
    expect(isNewNotification(item('a', 'not-a-date'), marker())).toBe(false);
    expect(isNewNotification(item('a', ''), marker({ watermark }))).toBe(false);
  });
});
