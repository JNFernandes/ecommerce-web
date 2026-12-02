import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, renderHook, waitFor } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import type { ReactNode } from 'react';
import { afterEach, describe, expect, it } from 'vitest';
import { clearCart, useCartStore } from '@/shared/store/cart';
import {
  inventoryError,
  inventoryHandlers,
  inventoryUrls,
  productsFixture,
} from '@/shared/test/handlers/inventory';
import { server } from '@/shared/test/server';
import { catalogKeys } from '../catalogKeys';
import { useProduct } from './useProduct';

function renderProduct(id: string, { cachedList = false } = {}) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  if (cachedList) {
    client.setQueryData(catalogKeys.list(), {
      items: productsFixture,
      total: productsFixture.length,
      limit: 200,
      offset: 0,
    });
  }
  function Wrapper({ children }: { readonly children: ReactNode }) {
    return <QueryClientProvider client={client}>{children}</QueryClientProvider>;
  }
  return renderHook(() => useProduct(id), { wrapper: Wrapper });
}

/** Counts requests to the product endpoint while serving the happy path. */
function countProductRequests() {
  const seen = { count: 0 };
  server.events.on('request:start', ({ request }) => {
    if (/\/api\/inventory\/products\/[^/?]+/.test(new URL(request.url).pathname)) seen.count++;
  });
  return seen;
}

function addToCart(productId: string, available: number, quantity: number) {
  act(() => {
    useCartStore.getState().add({ productId, name: 'Fake', available, unitPrice: null }, quantity);
  });
}

afterEach(() => {
  clearCart();
  server.events.removeAllListeners();
});

describe('useProduct', () => {
  it('should_render_instantly_from_the_cached_list_without_a_request', async () => {
    server.use(...inventoryHandlers);
    const seen = countProductRequests();
    const { result } = renderProduct('SKU-004', { cachedList: true });
    expect(result.current).toMatchObject({
      status: 'success',
      product: { id: 'SKU-004', name: '27-inch Monitor', availableQuantity: 5 },
      stock: { kind: 'low', count: 5 },
    });
    await act(async () => {
      await Promise.resolve();
    });
    expect(seen.count).toBe(0);
  });

  it('should_fetch_a_deep_link_by_id', async () => {
    server.use(...inventoryHandlers);
    const { result } = renderProduct('SKU-001');
    expect(result.current.status).toBe('loading');
    await waitFor(() => {
      expect(result.current.status).toBe('success');
    });
    expect(result.current).toMatchObject({ product: { name: 'Wireless Mouse' } });
  });

  it.each([404, 400])('should_be_not_found_for_a_%s_without_retrying', async (status) => {
    server.use(inventoryError('product', status));
    const seen = countProductRequests();
    const { result } = renderProduct('SKU-999');
    await waitFor(() => {
      expect(result.current).toEqual({ status: 'notFound' });
    });
    expect(seen.count).toBe(1);
  });

  it('should_be_an_error_with_the_request_reference_and_retry_for_a_server_error', async () => {
    let calls = 0;
    server.use(
      http.get(inventoryUrls.product, () => {
        calls++;
        return calls === 1
          ? HttpResponse.json(
              { status: 500 },
              { status: 500, headers: { 'X-Request-Id': 'req-fake-1' } },
            )
          : HttpResponse.json(productsFixture[0]);
      }),
    );
    const { result } = renderProduct('SKU-001');
    await waitFor(() => {
      expect(result.current.status).toBe('error');
    });
    const view = result.current;
    if (view.status !== 'error') throw new Error('expected the error state');
    expect(view.requestId).toBe('req-fake-1');
    act(() => {
      view.retry();
    });
    await waitFor(() => {
      expect(result.current.status).toBe('success');
    });
  });

  describe('success', () => {
    it('should_allow_every_available_unit_when_none_are_in_the_cart', () => {
      const { result } = renderProduct('SKU-004', { cachedList: true });
      expect(result.current).toMatchObject({ inCart: 0, addable: 5, blockedReason: null });
    });

    it('should_subtract_the_units_already_in_the_cart', () => {
      const { result } = renderProduct('SKU-004', { cachedList: true });
      addToCart('SKU-004', 5, 3);
      expect(result.current).toMatchObject({ inCart: 3, addable: 2, blockedReason: null });
    });

    it('should_be_blocked_when_all_units_are_in_the_cart', () => {
      const { result } = renderProduct('SKU-004', { cachedList: true });
      addToCart('SKU-004', 5, 5);
      expect(result.current).toMatchObject({ inCart: 5, addable: 0, blockedReason: 'allInCart' });
    });

    it('should_be_blocked_when_sold_out', () => {
      const { result } = renderProduct('SKU-005', { cachedList: true });
      expect(result.current).toMatchObject({
        stock: { kind: 'soldOut' },
        addable: 0,
        blockedReason: 'soldOut',
      });
    });

    it('should_be_blocked_when_availability_is_unknown', async () => {
      server.use(
        http.get(inventoryUrls.product, () =>
          HttpResponse.json({ id: 'SKU-777', name: 'Mystery Box', availableQuantity: 2.5 }),
        ),
      );
      const { result } = renderProduct('SKU-777');
      await waitFor(() => {
        expect(result.current.status).toBe('success');
      });
      expect(result.current).toMatchObject({
        stock: { kind: 'unknown' },
        addable: 0,
        blockedReason: 'unknown',
      });
    });
  });
});
