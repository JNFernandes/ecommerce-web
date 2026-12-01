import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, renderHook, waitFor } from '@testing-library/react';
import type { ReactNode } from 'react';
import { MemoryRouter, useLocation, useNavigate, useNavigationType } from 'react-router';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { Product } from '@/shared/api/services/inventory';
import {
  inventoryError,
  inventoryPending,
  productsFixture,
} from '@/shared/test/handlers/inventory';
import { server } from '@/shared/test/server';
import { catalogKeys } from '../catalogKeys';
import { useShop } from './useShop';

/**
 * Renders `useShop` at `path` together with the router's location, the type of the last
 * navigation and `navigate`. With `catalog`, the list is already cached (no request).
 */
function renderShop(path: string, catalog: readonly Product[] | null = productsFixture) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  if (catalog) {
    client.setQueryData(catalogKeys.list(), {
      items: catalog,
      total: catalog.length,
      limit: 200,
      offset: 0,
    });
  }
  function Wrapper({ children }: { readonly children: ReactNode }) {
    return (
      <QueryClientProvider client={client}>
        <MemoryRouter initialEntries={[path]}>{children}</MemoryRouter>
      </QueryClientProvider>
    );
  }
  return renderHook(
    () => ({
      shop: useShop(),
      location: useLocation(),
      navigationType: useNavigationType(),
      navigate: useNavigate(),
    }),
    { wrapper: Wrapper },
  );
}

function generated(count: number): Product[] {
  return Array.from({ length: count }, (_, index) => ({
    id: `GEN-${String(index + 1).padStart(3, '0')}`,
    name: `Item ${index + 1}`,
    availableQuantity: 10,
  }));
}

afterEach(() => {
  vi.useRealTimers();
});

describe('useShop', () => {
  it('should_read_the_view_from_the_address_and_seed_the_search_text', () => {
    const { result } = renderShop('/?q=key&stock=in&sort=name-desc');
    expect(result.current.shop.view).toEqual({
      q: 'key',
      inStockOnly: true,
      sort: 'name-desc',
      page: 1,
    });
    expect(result.current.shop.searchText).toBe('key');
    expect(result.current.location.search).toBe('?q=key&stock=in&sort=name-desc');
  });

  it('should_write_the_search_to_the_address_once_the_input_settles_with_replace', () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    const { result } = renderShop('/?page=2');
    act(() => {
      result.current.shop.setSearchText('k');
    });
    act(() => {
      result.current.shop.setSearchText('key');
    });
    expect(result.current.shop.searchText).toBe('key');
    act(() => {
      vi.advanceTimersByTime(249);
    });
    expect(result.current.location.search).toBe('?page=2');
    expect(result.current.shop.view.q).toBe('');
    act(() => {
      vi.advanceTimersByTime(1);
    });
    expect(result.current.location.search).toBe('?q=key');
    expect(result.current.navigationType).toBe('REPLACE');
    expect(result.current.shop.view.q).toBe('key');
    expect(result.current.shop.searchText).toBe('key');
  });

  it('should_push_the_stock_filter_and_drop_the_page', () => {
    const { result } = renderShop('/?q=key&page=2');
    act(() => {
      result.current.shop.setInStockOnly(true);
    });
    expect(result.current.location.search).toBe('?q=key&stock=in');
    expect(result.current.navigationType).toBe('PUSH');
    act(() => {
      result.current.shop.setInStockOnly(false);
    });
    expect(result.current.location.search).toBe('?q=key');
  });

  it('should_push_the_sort_and_drop_the_page', () => {
    const { result } = renderShop('/?page=2');
    act(() => {
      result.current.shop.setSort('name-desc');
    });
    expect(result.current.location.search).toBe('?sort=name-desc');
    expect(result.current.navigationType).toBe('PUSH');
    act(() => {
      result.current.shop.setSort('featured');
    });
    expect(result.current.location.search).toBe('');
  });

  it('should_rewrite_a_non_canonical_address_once_with_replace', () => {
    const { result } = renderShop('/?sort=price&page=abc&stock=yes&x=1');
    expect(result.current.location.pathname).toBe('/');
    expect(result.current.location.search).toBe('');
    expect(result.current.navigationType).toBe('REPLACE');
    expect(result.current.shop.view).toEqual({
      q: '',
      inStockOnly: false,
      sort: 'featured',
      page: 1,
    });
  });

  it('should_leave_a_canonical_address_alone', () => {
    const { result } = renderShop('/?q=key&stock=in');
    expect(result.current.navigationType).toBe('POP');
  });

  it('should_reseed_the_search_text_when_back_or_forward_changes_q', () => {
    const { result } = renderShop('/?q=mouse');
    act(() => {
      void result.current.navigate('/?q=key');
    });
    expect(result.current.shop.searchText).toBe('key');
    act(() => {
      void result.current.navigate(-1);
    });
    expect(result.current.location.search).toBe('?q=mouse');
    expect(result.current.shop.searchText).toBe('mouse');
  });

  it('should_clear_the_filters_empty_the_text_and_focus_search', () => {
    const { result } = renderShop('/?q=key&stock=in&sort=name-asc');
    const input = document.createElement('input');
    document.body.append(input);
    result.current.shop.searchRef.current = input;
    act(() => {
      result.current.shop.clearFilters();
    });
    expect(result.current.location.search).toBe('');
    expect(result.current.navigationType).toBe('PUSH');
    expect(result.current.shop.searchText).toBe('');
    expect(input).toHaveFocus();
    input.remove();
  });

  it('should_build_page_links_that_keep_the_other_params', () => {
    const { result } = renderShop('/?q=item&stock=in', generated(60));
    expect(result.current.shop.pageHref(2)).toBe('/?q=item&stock=in&page=2');
    expect(result.current.shop.pageHref(1)).toBe('/?q=item&stock=in');
  });

  it('should_pass_the_canonical_query_string_as_link_state', () => {
    expect(renderShop('/?stock=in&q=key').result.current.shop.linkState).toEqual({
      shopSearch: '?q=key&stock=in',
    });
    expect(renderShop('/').result.current.shop.linkState).toEqual({ shopSearch: '' });
  });

  describe('state', () => {
    it('should_be_loading_while_the_catalog_loads', () => {
      server.use(inventoryPending('list'));
      const { result } = renderShop('/', null);
      expect(result.current.shop.state).toEqual({ status: 'loading' });
    });

    it('should_be_an_error_with_the_request_reference_and_retry', async () => {
      server.use(inventoryError('list', 500, { 'X-Request-Id': 'req-fake-1' }));
      const { result } = renderShop('/', null);
      await waitFor(() => {
        expect(result.current.shop.state.status).toBe('error');
      });
      const { state } = result.current.shop;
      if (state.status !== 'error') throw new Error('expected the error state');
      expect(state.requestId).toBe('req-fake-1');
      expect(state.retry).toEqual(expect.any(Function));
    });

    it('should_be_an_empty_catalog_for_no_products', () => {
      const { result } = renderShop('/?q=key', []);
      expect(result.current.shop.state).toEqual({ status: 'emptyCatalog' });
    });

    it('should_be_no_matches_when_search_and_filter_leave_nothing', () => {
      const { result } = renderShop('/?q=zzz');
      const { state } = result.current.shop;
      expect(state.status).toBe('noMatches');
      if (state.status !== 'noMatches') throw new Error('expected no matches');
      expect(state.results.matchCount).toBe(0);
    });

    it('should_be_success_with_the_current_page_of_results', () => {
      const { result } = renderShop('/?page=2', generated(30));
      const { state } = result.current.shop;
      if (state.status !== 'success') throw new Error('expected success');
      expect(state.results.page).toBe(2);
      expect(state.results.products).toHaveLength(6);
      expect(state.results.matchCount).toBe(30);
    });
  });
});
