import { describe, expect, it } from 'vitest';
import {
  chartTitle,
  groupingWord,
  newestSample,
  noFilteredOrders,
  orderDocumentTitle,
  orderTitle,
  showingCount,
  usageAnnouncement,
  usageEmptyDescription,
  usageTableCaption,
} from './copy';

describe('admin copy', () => {
  it('should_say_how_many_orders_are_shown', () => {
    expect(showingCount(40, 132)).toBe('Showing 40 of 132 orders');
    expect(showingCount(1, 1)).toBe('Showing 1 of 1 order');
  });

  it.each([
    ['PENDING', 'No pending orders.'],
    ['CONFIRMED', 'No confirmed orders.'],
    ['CANCELLED', 'No cancelled orders.'],
  ] as const)('should_name_the_empty_%s_filter', (status, text) => {
    expect(noFilteredOrders(status)).toBe(text);
  });

  it('should_title_an_order_by_its_short_id', () => {
    expect(orderTitle('2EF4C203')).toBe('Order 2EF4C203');
    expect(orderDocumentTitle('2EF4C203')).toBe('Order 2EF4C203 · Admin');
  });

  it('should_describe_an_empty_usage_range', () => {
    expect(usageEmptyDescription('28 Nov 2026', '4 Dec 2026')).toBe(
      "The assistant wasn't used between 28 Nov 2026 and 4 Dec 2026.",
    );
  });

  it('should_announce_the_loaded_usage', () => {
    expect(usageAnnouncement(7, 'day')).toBe('Usage for 7 days, grouped by day');
    expect(usageAnnouncement(1, 'model')).toBe('Usage for 1 day, grouped by model');
  });

  it('should_state_the_overview_sample', () => {
    expect(newestSample(20, 132)).toBe('On the newest 20 orders · 132 orders in total');
    expect(newestSample(1, 1)).toBe('On the newest 1 order · 1 order in total');
  });

  it('should_name_the_chart_and_table_by_grouping', () => {
    expect(chartTitle('kind')).toBe('Calls per kind');
    expect(usageTableCaption('model')).toBe('Usage by model');
  });

  it.each([
    ['day', 'Day'],
    ['model', 'Model'],
    ['kind', 'Kind'],
    ['region', 'Group'],
    ['__proto__', 'Group'],
  ])('should_name_the_grouping_%s', (grouping, word) => {
    expect(groupingWord(grouping)).toBe(word);
  });
});
