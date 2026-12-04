import { act, renderHook } from '@testing-library/react';
import type { ReactNode } from 'react';
import { MemoryRouter, useLocation, useNavigationType } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useUsageQuery } from './useUsageQuery';

function renderQuery(path: string) {
  function Wrapper({ children }: { readonly children: ReactNode }) {
    return <MemoryRouter initialEntries={[path]}>{children}</MemoryRouter>;
  }
  return renderHook(
    () => ({ ...useUsageQuery(), location: useLocation(), navigationType: useNavigationType() }),
    { wrapper: Wrapper },
  );
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime('2026-12-04T10:00:00Z');
});

afterEach(() => {
  vi.useRealTimers();
});

describe('useUsageQuery', () => {
  it('should_default_to_the_last_7_utc_days_by_day', () => {
    const { result } = renderQuery('/admin/ai-usage');
    expect(result.current.query).toEqual({ from: '2026-11-28', to: '2026-12-04', groupBy: 'day' });
  });

  it('should_read_the_query_from_the_address', () => {
    const { result } = renderQuery('/admin/ai-usage?from=2026-11-01&to=2026-11-30&groupBy=kind');
    expect(result.current.query).toEqual({
      from: '2026-11-01',
      to: '2026-11-30',
      groupBy: 'kind',
    });
  });

  it('should_read_invalid_values_as_defaults_without_rewriting_history', () => {
    const { result } = renderQuery('/admin/ai-usage?from=2026-13-01&to=2026-12-04&groupBy=x');
    expect(result.current.query).toEqual({ from: '2026-11-28', to: '2026-12-04', groupBy: 'day' });
    expect(result.current.location.search).toBe('?from=2026-13-01&to=2026-12-04&groupBy=x');
    expect(result.current.navigationType).toBe('POP');
  });

  it('should_push_the_grouping_and_keep_the_range', () => {
    const { result } = renderQuery('/admin/ai-usage?from=2026-11-01&to=2026-11-30');
    act(() => {
      result.current.selectGrouping('model');
    });
    expect(result.current.location.search).toBe('?from=2026-11-01&to=2026-11-30&groupBy=model');
    expect(result.current.navigationType).toBe('PUSH');
    expect(result.current.query.groupBy).toBe('model');
  });

  it('should_leave_day_out_of_the_address', () => {
    const { result } = renderQuery('/admin/ai-usage?groupBy=kind');
    act(() => {
      result.current.selectGrouping('day');
    });
    expect(result.current.location.search).toBe('');
    expect(result.current.query.groupBy).toBe('day');
  });

  it('should_push_an_applied_range_and_keep_the_grouping', () => {
    const { result } = renderQuery('/admin/ai-usage?groupBy=model');
    act(() => {
      result.current.apply({ from: '2026-11-01', to: '2026-11-30' });
    });
    expect(result.current.location.search).toBe('?groupBy=model&from=2026-11-01&to=2026-11-30');
    expect(result.current.navigationType).toBe('PUSH');
    expect(result.current.query).toEqual({
      from: '2026-11-01',
      to: '2026-11-30',
      groupBy: 'model',
    });
  });

  it('should_do_nothing_when_the_same_range_is_applied', () => {
    const { result } = renderQuery('/admin/ai-usage');
    const before = result.current.location;
    act(() => {
      result.current.apply({ from: '2026-11-28', to: '2026-12-04' });
    });
    expect(result.current.location).toBe(before);
    expect(result.current.navigationType).toBe('POP');
  });

  it('should_show_the_same_range_after_a_reload', () => {
    const { result } = renderQuery('/admin/ai-usage');
    act(() => {
      result.current.apply({ from: '2026-10-01', to: '2026-10-31' });
    });
    const reloaded = renderQuery(
      `${result.current.location.pathname}${result.current.location.search}`,
    );
    expect(reloaded.result.current.query).toEqual({
      from: '2026-10-01',
      to: '2026-10-31',
      groupBy: 'day',
    });
  });
});
