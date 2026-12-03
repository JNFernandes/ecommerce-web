import { describe, expect, it } from 'vitest';
import { FILTER_PARAM, isValidFilterParam, parseFilter } from './feedFilter';

describe('parseFilter', () => {
  it('should_read_order_updates_from_filter_orders', () => {
    expect(parseFilter(new URLSearchParams('?filter=orders'))).toBe('orders');
    expect(parseFilter(new URLSearchParams('other=1&filter=orders'))).toBe('orders');
  });

  it('should_be_all_without_a_filter', () => {
    expect(parseFilter(new URLSearchParams(''))).toBe('all');
  });

  it.each(['all', 'ORDERS', 'refunds', '', '__proto__'])(
    'should_be_all_for_the_unknown_value_%j',
    (value) => {
      expect(parseFilter(new URLSearchParams({ [FILTER_PARAM]: value }))).toBe('all');
    },
  );

  it('should_be_all_for_repeated_filters', () => {
    expect(parseFilter(new URLSearchParams('filter=orders&filter=orders'))).toBe('all');
  });
});

describe('isValidFilterParam', () => {
  it('should_accept_an_absent_filter_and_filter_orders_only', () => {
    expect(isValidFilterParam(new URLSearchParams(''))).toBe(true);
    expect(isValidFilterParam(new URLSearchParams('filter=orders'))).toBe(true);
    expect(isValidFilterParam(new URLSearchParams('filter=all'))).toBe(false);
    expect(isValidFilterParam(new URLSearchParams('filter=orders&filter=orders'))).toBe(false);
  });
});
