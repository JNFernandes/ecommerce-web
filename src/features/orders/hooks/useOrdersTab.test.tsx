import { act, renderHook } from '@testing-library/react';
import type { ReactNode } from 'react';
import { MemoryRouter, useLocation, useNavigate } from 'react-router';
import { describe, expect, it } from 'vitest';
import { useOrdersTab } from './useOrdersTab';

function renderTab(path: string) {
  function Wrapper({ children }: { readonly children: ReactNode }) {
    return <MemoryRouter initialEntries={[path]}>{children}</MemoryRouter>;
  }
  return renderHook(
    () => ({ ...useOrdersTab(), location: useLocation(), navigate: useNavigate() }),
    { wrapper: Wrapper },
  );
}

describe('useOrdersTab', () => {
  it('should_be_all_without_a_tab_parameter', () => {
    const { result } = renderTab('/orders');
    expect(result.current.tab).toBe('all');
    expect(result.current.filter).toBeUndefined();
  });

  it.each([
    ['active', 'PENDING'],
    ['confirmed', 'CONFIRMED'],
    ['cancelled', 'CANCELLED'],
  ] as const)('should_read_%s_as_the_%s_filter', (tab, filter) => {
    const { result } = renderTab(`/orders?tab=${tab}`);
    expect(result.current.tab).toBe(tab);
    expect(result.current.filter).toBe(filter);
  });

  it.each(['shipped', 'ALL', 'all', ''])('should_treat_an_unknown_value_%j_as_all', (value) => {
    const { result } = renderTab(`/orders?tab=${value}`);
    expect(result.current.tab).toBe('all');
  });

  it('should_push_a_history_entry_when_a_tab_is_selected', () => {
    const { result } = renderTab('/orders?other=1');
    act(() => {
      result.current.selectTab('cancelled');
    });
    expect(result.current.location.search).toBe('?other=1&tab=cancelled');
    expect(result.current.tab).toBe('cancelled');
    act(() => {
      void result.current.navigate(-1);
    });
    expect(result.current.tab).toBe('all');
    expect(result.current.location.search).toBe('?other=1');
  });

  it('should_remove_the_parameter_for_all', () => {
    const { result } = renderTab('/orders?tab=active');
    act(() => {
      result.current.selectTab('all');
    });
    expect(result.current.location.search).toBe('');
    expect(result.current.tab).toBe('all');
  });
});
