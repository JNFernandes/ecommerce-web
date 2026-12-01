import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { renderHook, waitFor } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import type { ReactNode } from 'react';
import { describe, expect, it } from 'vitest';
import { ApiError } from '@/shared/api/errors';
import { inventoryError, inventoryUrls, productsFixture } from '@/shared/test/handlers/inventory';
import { server } from '@/shared/test/server';
import { useCatalog } from './useCatalog';

function setup() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  function wrapper({ children }: { readonly children: ReactNode }) {
    return <QueryClientProvider client={client}>{children}</QueryClientProvider>;
  }
  return { client, wrapper };
}

function countingList() {
  const seen: string[] = [];
  server.use(
    http.get(inventoryUrls.list, ({ request }) => {
      seen.push(new URL(request.url).search);
      return HttpResponse.json({ items: productsFixture, total: 5, limit: 200, offset: 0 });
    }),
  );
  return seen;
}

describe('useCatalog', () => {
  it('should_load_the_first_200_products', async () => {
    const seen = countingList();
    const { wrapper } = setup();
    const { result } = renderHook(() => useCatalog(), { wrapper });
    await waitFor(() => {
      expect(result.current.isSuccess).toBe(true);
    });
    expect(result.current.data?.items.map((p) => p.id)).toEqual([
      'SKU-001',
      'SKU-002',
      'SKU-003',
      'SKU-004',
      'SKU-005',
    ]);
    expect(seen).toEqual(['?limit=200&offset=0']);
  });

  it('should_reuse_the_list_within_a_minute_without_a_second_request', async () => {
    const seen = countingList();
    const { wrapper } = setup();
    const first = renderHook(() => useCatalog(), { wrapper });
    await waitFor(() => {
      expect(first.result.current.isSuccess).toBe(true);
    });
    first.unmount();
    const second = renderHook(() => useCatalog(), { wrapper });
    expect(second.result.current.data?.total).toBe(5);
    expect(seen).toHaveLength(1);
  });

  it('should_expose_the_api_error_on_failure', async () => {
    server.use(inventoryError('list', 500, { 'X-Request-Id': 'req-fake-1' }));
    const { wrapper } = setup();
    const { result } = renderHook(() => useCatalog(), { wrapper });
    await waitFor(() => {
      expect(result.current.isError).toBe(true);
    });
    expect(result.current.error).toBeInstanceOf(ApiError);
    expect(result.current.error).toMatchObject({ requestId: 'req-fake-1' });
  });
});
