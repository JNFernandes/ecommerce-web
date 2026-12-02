import { renderHook, waitFor } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { describe, expect, it } from 'vitest';
import { productsFixture } from '@/shared/test/handlers/inventory';
import { createTestQueryClient, queryWrapper } from '@/shared/test/render';
import { server } from '@/shared/test/server';
import { ordersKeys } from '../ordersKeys';
import { useProductNames } from './useProductNames';

/** Serves the seeded products, `404` for unknown ids and `500` for `SKU-FAIL`, counting reads. */
function catalog() {
  const reads: string[] = [];
  server.use(
    http.get('*/api/inventory/products/:id', ({ params }) => {
      const id = String(params.id);
      reads.push(id);
      if (id === 'SKU-FAIL') return HttpResponse.json({ status: 500 }, { status: 500 });
      const product = productsFixture.find((item) => item.id === id);
      return product
        ? HttpResponse.json(product)
        : HttpResponse.json({ status: 404, title: 'Not Found' }, { status: 404 });
    }),
  );
  return reads;
}

function renderNames(ids: readonly string[]) {
  const client = createTestQueryClient();
  const view = renderHook(() => useProductNames(ids), { wrapper: queryWrapper(client) });
  return { ...view, client };
}

describe('useProductNames', () => {
  it('should_read_each_distinct_product_once_and_show_its_name', async () => {
    const reads = catalog();
    const { result, client } = renderNames(['SKU-001', 'SKU-004', 'SKU-001']);
    await waitFor(() => {
      expect(result.current.labelOf('SKU-004')).toBe('27-inch Monitor');
    });
    expect(result.current.labelOf('SKU-001')).toBe('Wireless Mouse');
    expect(reads.sort()).toEqual(['SKU-001', 'SKU-004']);
    expect(client.getQueryData(ordersKeys.product('SKU-001'))).toMatchObject({
      name: 'Wireless Mouse',
    });
  });

  it('should_show_a_neutral_reference_while_loading', () => {
    catalog();
    const { result } = renderNames(['3f2a9c1e-7b4d-4e5f-8a6b-1c2d3e4f5a6b']);
    expect(result.current.labelOf('3f2a9c1e-7b4d-4e5f-8a6b-1c2d3e4f5a6b')).toBe('Product 3F2A9C1E');
  });

  it('should_keep_the_neutral_reference_for_a_product_that_is_gone_without_retrying', async () => {
    const reads = catalog();
    const { result, client } = renderNames(['gone-product-1']);
    await waitFor(() => {
      expect(client.getQueryState(ordersKeys.product('gone-product-1'))?.status).toBe('error');
    });
    expect(result.current.labelOf('gone-product-1')).toBe('Product GONE-PRO');
    expect(reads).toEqual(['gone-product-1']);
  });

  it('should_keep_the_neutral_reference_when_the_read_fails', async () => {
    catalog();
    const { result, client } = renderNames(['SKU-FAIL']);
    await waitFor(() => {
      expect(client.getQueryState(ordersKeys.product('SKU-FAIL'))?.status).toBe('error');
    });
    expect(result.current.labelOf('SKU-FAIL')).toBe('Product SKU-FAIL');
  });

  it('should_give_a_neutral_reference_for_an_id_it_was_not_asked_about', () => {
    const { result } = renderNames([]);
    expect(result.current.labelOf('abcdefghij')).toBe('Product ABCDEFGH');
  });
});
