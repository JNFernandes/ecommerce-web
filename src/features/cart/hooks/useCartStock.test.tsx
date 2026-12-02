import { act, renderHook, waitFor } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  inventoryHandlers,
  inventoryUrls,
  withProductGone,
  withStock,
  withStockFailure,
} from '@/shared/test/handlers/inventory';
import { createTestQueryClient, queryWrapper } from '@/shared/test/render';
import { server } from '@/shared/test/server';
import { useCartStock } from './useCartStock';

/** Counts the product reads, by decoded path. */
function countProductRequests() {
  const seen: string[] = [];
  server.events.on('request:start', ({ request }) => {
    const { pathname } = new URL(request.url);
    if (pathname.startsWith('/api/inventory/products/')) seen.push(pathname);
  });
  return seen;
}

function renderStock(ids: readonly string[], client = createTestQueryClient()) {
  const view = renderHook(() => useCartStock(ids), { wrapper: queryWrapper(client) });
  return { ...view, client };
}

beforeEach(() => {
  server.use(...inventoryHandlers);
});

afterEach(() => {
  server.events.removeAllListeners();
});

describe('useCartStock', () => {
  it('should_read_each_line_once_with_the_id_encoded', async () => {
    const seen = countProductRequests();
    server.use(withStock('SKU/1 ?x', 4, 'Odd Product'));
    const { result } = renderStock(['SKU-001', 'SKU/1 ?x']);
    expect(result.current.snapshots.map((s) => s.kind)).toEqual(['pending', 'pending']);
    await waitFor(() => {
      expect(result.current.snapshots.map((s) => s.kind)).toEqual(['found', 'found']);
    });
    expect(seen.sort()).toEqual([
      '/api/inventory/products/SKU%2F1%20%3Fx',
      '/api/inventory/products/SKU-001',
    ]);
    expect(result.current.snapshots[1]).toEqual({
      productId: 'SKU/1 ?x',
      kind: 'found',
      product: {
        name: 'Odd Product',
        availableQuantity: 4,
        unitPrice: { amount: 1, currency: 'EUR' },
      },
    });
  });

  it('should_read_again_on_every_mount', async () => {
    const seen = countProductRequests();
    const client = createTestQueryClient();
    const first = renderStock(['SKU-001'], client);
    await waitFor(() => {
      expect(first.result.current.snapshots[0]?.kind).toBe('found');
    });
    first.unmount();
    const second = renderStock(['SKU-001'], client);
    expect(second.result.current.snapshots[0]?.kind).toBe('found');
    await waitFor(() => {
      expect(seen).toHaveLength(2);
    });
  });

  it('should_mark_a_404_as_gone_without_retrying', async () => {
    const seen = countProductRequests();
    server.use(withProductGone('SKU-001'));
    const { result } = renderStock(['SKU-001']);
    await waitFor(() => {
      expect(result.current.snapshots).toEqual([{ productId: 'SKU-001', kind: 'gone' }]);
    });
    expect(seen).toHaveLength(1);
  });

  it('should_mark_a_server_error_as_failed_with_its_reference', async () => {
    server.use(withStockFailure('SKU-001', 500, { 'X-Request-Id': 'req-fake-1' }));
    const { result } = renderStock(['SKU-001']);
    await waitFor(() => {
      expect(result.current.snapshots).toEqual([
        { productId: 'SKU-001', kind: 'failed', requestId: 'req-fake-1' },
      ]);
    });
  });

  it('should_mark_an_invalid_body_as_failed', async () => {
    server.use(
      http.get(inventoryUrls.product, () => HttpResponse.json({ id: 'SKU-001', name: 'Mouse' })),
    );
    const { result } = renderStock(['SKU-001']);
    await waitFor(() => {
      expect(result.current.snapshots[0]).toMatchObject({ kind: 'failed' });
    });
  });

  it('should_mark_a_network_error_as_failed', async () => {
    server.use(http.get(inventoryUrls.product, () => HttpResponse.error()));
    const { result } = renderStock(['SKU-001']);
    await waitFor(
      () => {
        expect(result.current.snapshots[0]).toMatchObject({ kind: 'failed' });
      },
      { timeout: 4000 },
    );
  });

  it('should_resolve_fresh_snapshots_from_refetch_all', async () => {
    const { result } = renderStock(['SKU-001', 'SKU-004']);
    await waitFor(() => {
      expect(result.current.snapshots.every((s) => s.kind === 'found')).toBe(true);
    });
    server.use(withStock('SKU-001', 2), withProductGone('SKU-004'));
    let fresh: readonly unknown[] = [];
    await act(async () => {
      fresh = await result.current.refetchAll();
    });
    expect(fresh).toEqual([
      {
        productId: 'SKU-001',
        kind: 'found',
        product: {
          name: 'Wireless Mouse',
          availableQuantity: 2,
          unitPrice: { amount: 24.99, currency: 'EUR' },
        },
      },
      { productId: 'SKU-004', kind: 'gone' },
    ]);
  });

  it('should_retry_only_the_failed_reads', async () => {
    server.use(withStockFailure('SKU-004', 500));
    const { result } = renderStock(['SKU-001', 'SKU-004']);
    await waitFor(() => {
      expect(result.current.snapshots.map((s) => s.kind)).toEqual(['found', 'failed']);
    });
    const seen = countProductRequests();
    server.use(withStock('SKU-004', 25));
    act(() => {
      result.current.retryFailed();
    });
    await waitFor(() => {
      expect(result.current.snapshots.map((s) => s.kind)).toEqual(['found', 'found']);
    });
    expect(seen).toEqual(['/api/inventory/products/SKU-004']);
  });
});
