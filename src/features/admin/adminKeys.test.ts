import { describe, expect, it } from 'vitest';
import { AI_USAGE_QUERY_ROOT } from '@/shared/api/services/aiUsage';
import { ORDERS_QUERY_ROOT } from '@/shared/api/services/orders';
import { adminKeys } from './adminKeys';

const ORDER_ID = '00000001-0000-4000-8000-000000000001';
const range = { from: '2026-11-28', to: '2026-12-04', groupBy: 'model' } as const;

describe('adminKeys', () => {
  it('should_key_the_orders_list_by_status_with_all_for_no_filter', () => {
    expect(adminKeys.orders()).toEqual(['orders', 'admin', 'list', 'all']);
    expect(adminKeys.orders(undefined)).toEqual(['orders', 'admin', 'list', 'all']);
    expect(adminKeys.orders('CANCELLED')).toEqual(['orders', 'admin', 'list', 'CANCELLED']);
  });

  it('should_key_the_overview_and_one_order', () => {
    expect(adminKeys.ordersOverview()).toEqual(['orders', 'admin', 'overview']);
    expect(adminKeys.order(ORDER_ID)).toEqual(['orders', 'admin', 'detail', ORDER_ID]);
  });

  it('should_key_the_usage_summary_by_range_and_grouping', () => {
    expect(adminKeys.usage(range)).toEqual([
      'ai-usage',
      'summary',
      '2026-11-28',
      '2026-12-04',
      'model',
    ]);
  });

  it('should_build_order_keys_on_the_orders_root_and_usage_keys_on_the_usage_root', () => {
    for (const key of [adminKeys.orders(), adminKeys.ordersOverview(), adminKeys.order('x')]) {
      expect(key.slice(0, ORDERS_QUERY_ROOT.length)).toEqual([...ORDERS_QUERY_ROOT]);
    }
    expect(adminKeys.usage(range).slice(0, AI_USAGE_QUERY_ROOT.length)).toEqual([
      ...AI_USAGE_QUERY_ROOT,
    ]);
  });

  it('should_never_share_an_entry_with_a_customer_orders_key', () => {
    // Customer keys (features/orders `ordersKeys`) are `['orders', <list|detail|…>, …]`; every
    // admin order key has `'admin'` second, so an admin view never reads a customer's entry.
    for (const key of [adminKeys.orders(), adminKeys.ordersOverview(), adminKeys.order(ORDER_ID)]) {
      expect(key[1]).toBe('admin');
    }
    expect(adminKeys.order(ORDER_ID)).not.toEqual([...ORDERS_QUERY_ROOT, 'detail', ORDER_ID]);
  });
});
