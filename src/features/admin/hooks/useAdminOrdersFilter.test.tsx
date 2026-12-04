import { act, renderHook } from '@testing-library/react';
import type { ReactNode } from 'react';
import { MemoryRouter, useLocation, useNavigationType } from 'react-router';
import { describe, expect, it } from 'vitest';
import { useAdminOrdersFilter } from './useAdminOrdersFilter';

function renderFilter(path: string) {
  function Wrapper({ children }: { readonly children: ReactNode }) {
    return <MemoryRouter initialEntries={[path]}>{children}</MemoryRouter>;
  }
  return renderHook(
    () => ({
      ...useAdminOrdersFilter(),
      location: useLocation(),
      navigationType: useNavigationType(),
    }),
    { wrapper: Wrapper },
  );
}

describe('useAdminOrdersFilter', () => {
  it('should_read_all_without_a_status', () => {
    const { result } = renderFilter('/admin/orders');
    expect(result.current.status).toBeUndefined();
  });

  it('should_read_the_status_from_the_address', () => {
    const { result } = renderFilter('/admin/orders?status=CANCELLED');
    expect(result.current.status).toBe('CANCELLED');
  });

  it.each(['cancelled', 'ON_HOLD', '__proto__'])('should_read_%s_as_all', (value) => {
    const { result } = renderFilter(`/admin/orders?status=${value}`);
    expect(result.current.status).toBeUndefined();
  });

  it('should_push_the_selected_status_and_keep_other_parameters', () => {
    const { result } = renderFilter('/admin/orders?x=1');
    act(() => {
      result.current.selectStatus('PENDING');
    });
    expect(result.current.location.search).toBe('?x=1&status=PENDING');
    expect(result.current.navigationType).toBe('PUSH');
    expect(result.current.status).toBe('PENDING');
  });

  it('should_remove_the_status_for_all', () => {
    const { result } = renderFilter('/admin/orders?status=CONFIRMED');
    act(() => {
      result.current.selectStatus(undefined);
    });
    expect(result.current.location.search).toBe('');
    expect(result.current.status).toBeUndefined();
  });
});
