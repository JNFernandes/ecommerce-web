import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useDebouncedValue } from './useDebouncedValue';

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
});

afterEach(() => {
  vi.useRealTimers();
});

describe('useDebouncedValue', () => {
  it('should_return_the_initial_value_immediately', () => {
    const { result } = renderHook(() => useDebouncedValue('mouse'));
    expect(result.current).toBe('mouse');
  });

  it('should_return_a_new_value_only_after_250_ms_without_change', () => {
    const { result, rerender } = renderHook(({ value }) => useDebouncedValue(value), {
      initialProps: { value: 'm' },
    });
    rerender({ value: 'mo' });
    act(() => {
      vi.advanceTimersByTime(200);
    });
    rerender({ value: 'mou' });
    act(() => {
      vi.advanceTimersByTime(200);
    });
    expect(result.current).toBe('m');
    act(() => {
      vi.advanceTimersByTime(49);
    });
    expect(result.current).toBe('m');
    act(() => {
      vi.advanceTimersByTime(1);
    });
    expect(result.current).toBe('mou');
  });

  it('should_honour_a_custom_delay', () => {
    const { result, rerender } = renderHook(({ value }) => useDebouncedValue(value, 1_000), {
      initialProps: { value: 1 },
    });
    rerender({ value: 2 });
    act(() => {
      vi.advanceTimersByTime(999);
    });
    expect(result.current).toBe(1);
    act(() => {
      vi.advanceTimersByTime(1);
    });
    expect(result.current).toBe(2);
  });

  it('should_clear_its_timer_on_unmount', () => {
    const { rerender, unmount } = renderHook(({ value }) => useDebouncedValue(value), {
      initialProps: { value: 'a' },
    });
    rerender({ value: 'b' });
    unmount();
    expect(vi.getTimerCount()).toBe(0);
  });
});
