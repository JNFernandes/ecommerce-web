import { act, renderHook } from '@testing-library/react';
import type { ReactNode } from 'react';
import { createMemoryRouter, RouterProvider, useLocation } from 'react-router';
import { describe, expect, it } from 'vitest';
import { useFeedFilter } from './useFeedFilter';

function renderFilter(path: string) {
  let router: ReturnType<typeof createMemoryRouter> | undefined;
  function Wrapper({ children }: { readonly children: ReactNode }) {
    router ??= createMemoryRouter([{ path: '*', element: children }], {
      initialEntries: ['/', path],
    });
    return <RouterProvider router={router} />;
  }
  const view = renderHook(() => ({ ...useFeedFilter(), location: useLocation() }), {
    wrapper: Wrapper,
  });
  return { ...view, router: () => router as ReturnType<typeof createMemoryRouter> };
}

describe('useFeedFilter', () => {
  it('should_be_all_without_a_filter', () => {
    const { result } = renderFilter('/notifications');
    expect(result.current.filter).toBe('all');
  });

  it('should_read_order_updates_from_the_url', () => {
    const { result } = renderFilter('/notifications?filter=orders');
    expect(result.current.filter).toBe('orders');
  });

  it('should_push_the_filter_and_remove_it_for_all', async () => {
    const { result, router } = renderFilter('/notifications?other=1');
    act(() => {
      result.current.setFilter('orders');
    });
    expect(result.current.location.search).toBe('?other=1&filter=orders');
    expect(result.current.filter).toBe('orders');
    act(() => {
      result.current.setFilter('all');
    });
    expect(result.current.location.search).toBe('?other=1');
    await act(async () => {
      await router().navigate(-1);
    });
    expect(result.current.filter).toBe('orders');
  });

  it('should_replace_an_invalid_filter_with_all_without_a_history_entry', async () => {
    const { result, router } = renderFilter('/notifications?filter=refunds&other=1');
    await act(async () => {
      await Promise.resolve();
    });
    expect(result.current.filter).toBe('all');
    expect(result.current.location.search).toBe('?other=1');
    await act(async () => {
      await router().navigate(-1);
    });
    expect(result.current.location.pathname).toBe('/');
  });
});
