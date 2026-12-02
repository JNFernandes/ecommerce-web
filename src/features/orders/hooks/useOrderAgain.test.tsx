import { act, renderHook, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { OrderDetail } from '@/shared/api/services/orders';
import { clearCart, useCartStore } from '@/shared/store/cart';
import {
  inventoryHandlers,
  withPrice,
  withProductGone,
  withStockFailure,
} from '@/shared/test/handlers/inventory';
import {
  cancelledDetail,
  confirmedDetail,
  placeOrderHandlers,
  type RecordingHandler,
} from '@/shared/test/handlers/orders';
import { createTestQueryClient, queryWrapper } from '@/shared/test/render';
import { server } from '@/shared/test/server';
import { ordersKeys } from '../ordersKeys';
import { useOrderAgain } from './useOrderAgain';

function renderOrderAgain(order: OrderDetail) {
  const client = createTestQueryClient();
  const view = renderHook(() => useOrderAgain(order), { wrapper: queryWrapper(client) });
  return { ...view, client };
}

async function runToEnd(result: { current: ReturnType<typeof useOrderAgain> }): Promise<void> {
  act(() => {
    result.current.run();
  });
  await waitFor(() => {
    expect(result.current.phase).toBe('done');
  });
}

const lines = () => useCartStore.getState().lines;

let placed: RecordingHandler;

beforeEach(() => {
  clearCart();
  placed = placeOrderHandlers.created();
  server.use(...inventoryHandlers, placed.handler);
});

afterEach(() => {
  clearCart();
});

describe('useOrderAgain', () => {
  it('should_add_available_items_at_the_current_catalog_price_and_skip_sold_out_ones', async () => {
    const { result } = renderOrderAgain(cancelledDetail);
    expect(result.current.phase).toBe('idle');
    act(() => {
      result.current.run();
    });
    expect(result.current.phase).toBe('running');
    await waitFor(() => {
      expect(result.current.phase).toBe('done');
    });
    expect(result.current.result).toEqual({ added: 1, skipped: ['Webcam HD'] });
    expect(lines()).toEqual([
      {
        productId: 'SKU-004',
        name: '27-inch Monitor',
        quantity: 1,
        available: 5,
        unitPrice: { amount: 229, currency: 'EUR' },
      },
    ]);
    expect(placed.requests).toHaveLength(0);
  });

  it('should_use_the_current_price_not_the_ordered_one', async () => {
    server.use(withPrice('SKU-003', { amount: 17.5, currency: 'EUR' }));
    const { result } = renderOrderAgain(confirmedDetail);
    await runToEnd(result);
    expect(lines()[0]?.unitPrice).toEqual({ amount: 17.5, currency: 'EUR' });
  });

  it('should_read_each_product_fresh', async () => {
    const { result, client } = renderOrderAgain(confirmedDetail);
    client.setQueryData(ordersKeys.product('SKU-003'), {
      id: 'SKU-003',
      name: 'Stale name',
      availableQuantity: 1,
      price: { amount: 1, currency: 'EUR' },
    });
    await runToEnd(result);
    expect(lines()[0]).toMatchObject({ name: 'USB-C Hub', unitPrice: { amount: 19.99 } });
  });

  it('should_cap_the_quantity_at_the_stock', async () => {
    const order = {
      ...cancelledDetail,
      items: [{ productId: 'SKU-004', quantity: 9, unitPrice: 229, subtotal: 2061 }],
    };
    const { result } = renderOrderAgain(order);
    await runToEnd(result);
    expect(lines()[0]?.quantity).toBe(5);
    expect(result.current.result).toEqual({ added: 5, skipped: [] });
  });

  it.each([
    ['gone', withProductGone('SKU-003'), 'Product SKU-003'],
    ['unpriced', withPrice('SKU-003', null), 'USB-C Hub'],
    ['failed', withStockFailure('SKU-003', 500), 'Product SKU-003'],
  ])('should_skip_a_product_that_is_%s', async (_label, handler, skipped) => {
    server.use(handler);
    const { result } = renderOrderAgain(confirmedDetail);
    await runToEnd(result);
    expect(result.current.result).toEqual({ added: 0, skipped: [skipped] });
    expect(lines()).toEqual([]);
  });

  it('should_add_nothing_when_every_item_is_skipped', async () => {
    const order = {
      ...cancelledDetail,
      items: [{ productId: 'SKU-005', quantity: 1, unitPrice: 49.5, subtotal: 49.5 }],
    };
    const { result } = renderOrderAgain(order);
    await runToEnd(result);
    expect(result.current.result).toEqual({ added: 0, skipped: ['Webcam HD'] });
    expect(lines()).toEqual([]);
    expect(placed.requests).toHaveLength(0);
  });

  it('should_not_start_again_while_running', async () => {
    const { result } = renderOrderAgain(confirmedDetail);
    act(() => {
      result.current.run();
      result.current.run();
    });
    await waitFor(() => {
      expect(result.current.phase).toBe('done');
    });
    expect(lines()[0]?.quantity).toBe(1);
  });
});
