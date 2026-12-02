import type { InfiniteData } from '@tanstack/react-query';
import { describe, expect, it } from 'vitest';
import type { OrderDetail, OrdersPage } from '@/shared/api/services/orders';
import {
  cancelledSummary,
  confirmedSummary,
  decided,
  FOREIGN_CUSTOMER_ID,
  OWN_CUSTOMER_ID,
  pendingDetail,
  pendingSummary,
  summaryRow,
} from '@/shared/test/handlers/orders';
import { createTestQueryClient } from '@/shared/test/render';
import { ordersKeys } from '../ordersKeys';
import { applyOrderUpdate } from './applyOrderUpdate';

type Pages = InfiniteData<OrdersPage, number>;

function pages(...rows: (typeof pendingSummary)[][]): Pages {
  return {
    pages: rows.map((items, index) => ({
      items,
      totalCount: 99,
      hasNextPage: index < rows.length - 1,
    })),
    pageParams: rows.map((_, index) => index * 20),
  };
}

function seed() {
  const client = createTestQueryClient();
  const all = pages([pendingSummary, confirmedSummary], [cancelledSummary]);
  const active = pages([summaryRow(1, { status: 'PENDING' }), pendingSummary]);
  const foreign = pages([{ ...pendingSummary, customerId: FOREIGN_CUSTOMER_ID }]);
  client.setQueryData(ordersKeys.list(OWN_CUSTOMER_ID, 'all'), all);
  client.setQueryData(ordersKeys.list(OWN_CUSTOMER_ID, 'active'), active);
  client.setQueryData(ordersKeys.list(FOREIGN_CUSTOMER_ID, 'all'), foreign);
  return { client, all, active, foreign };
}

const confirmed: OrderDetail = decided(pendingDetail, 'CONFIRMED');

describe('applyOrderUpdate', () => {
  it('should_patch_the_row_in_place_in_every_cached_tab_and_page', () => {
    const { client, all, active } = seed();
    applyOrderUpdate(client, confirmed);

    const nextAll = client.getQueryData<Pages>(ordersKeys.list(OWN_CUSTOMER_ID, 'all'));
    expect(nextAll?.pages[0]?.items.map((row) => row.orderId)).toEqual([
      pendingSummary.orderId,
      confirmedSummary.orderId,
    ]);
    expect(nextAll?.pages[0]?.items[0]).toEqual({
      ...pendingSummary,
      status: 'CONFIRMED',
      items: [{ quantity: 2 }],
    });
    // Other rows and pages keep their identity.
    expect(nextAll?.pages[0]?.items[1]).toBe(all.pages[0]?.items[1]);
    expect(nextAll?.pages[1]).toBe(all.pages[1]);
    expect(nextAll?.pageParams).toEqual(all.pageParams);

    // The row stays on the Active tab although it is no longer pending.
    const nextActive = client.getQueryData<Pages>(ordersKeys.list(OWN_CUSTOMER_ID, 'active'));
    expect(nextActive?.pages[0]?.items).toHaveLength(2);
    expect(nextActive?.pages[0]?.items[1]?.status).toBe('CONFIRMED');
    expect(nextActive?.pages[0]?.items[0]).toBe(active.pages[0]?.items[0]);
  });

  it('should_leave_other_customers_caches_untouched', () => {
    const { client, foreign } = seed();
    applyOrderUpdate(client, confirmed);
    expect(client.getQueryData(ordersKeys.list(FOREIGN_CUSTOMER_ID, 'all'))).toBe(foreign);
  });

  it('should_set_the_order_detail', () => {
    const { client } = seed();
    applyOrderUpdate(client, confirmed);
    expect(client.getQueryData(ordersKeys.detail(confirmed.orderId))).toEqual(confirmed);
  });

  it('should_not_touch_the_caches_when_nothing_changed', () => {
    const { client, all } = seed();
    client.setQueryData(ordersKeys.detail(pendingDetail.orderId), pendingDetail);
    const before = client.getQueryState(ordersKeys.detail(pendingDetail.orderId));
    applyOrderUpdate(client, { ...pendingDetail });
    expect(client.getQueryData(ordersKeys.list(OWN_CUSTOMER_ID, 'all'))).toBe(all);
    expect(client.getQueryState(ordersKeys.detail(pendingDetail.orderId))?.dataUpdateCount).toBe(
      before?.dataUpdateCount,
    );
  });

  it('should_keep_missing_items_as_null', () => {
    const { client } = seed();
    applyOrderUpdate(client, { ...confirmed, items: null, totalAmount: null });
    const nextAll = client.getQueryData<Pages>(ordersKeys.list(OWN_CUSTOMER_ID, 'all'));
    expect(nextAll?.pages[0]?.items[0]).toMatchObject({ items: null, totalAmount: null });
  });
});
