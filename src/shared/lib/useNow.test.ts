import { focusManager } from '@tanstack/react-query';
import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useNow } from './useNow';

const START = Date.parse('2026-12-02T12:00:00.000Z');

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(START);
});

afterEach(() => {
  act(() => {
    focusManager.setFocused(undefined);
  });
  vi.useRealTimers();
});

describe('useNow', () => {
  it('should_return_the_current_time_on_mount', () => {
    const { result } = renderHook(() => useNow(60_000));
    expect(result.current).toBe(START);
  });

  it('should_read_the_time_again_every_interval', () => {
    const { result } = renderHook(() => useNow(60_000));
    act(() => {
      vi.advanceTimersByTime(59_999);
    });
    expect(result.current).toBe(START);
    act(() => {
      vi.advanceTimersByTime(1);
    });
    expect(result.current).toBe(START + 60_000);
  });

  it('should_stop_ticking_while_the_tab_is_hidden_and_read_at_once_on_return', () => {
    const { result } = renderHook(() => useNow(60_000));
    act(() => {
      focusManager.setFocused(false);
    });
    act(() => {
      vi.advanceTimersByTime(180_000);
    });
    expect(result.current).toBe(START);
    act(() => {
      focusManager.setFocused(true);
    });
    expect(result.current).toBe(START + 180_000);
    act(() => {
      vi.advanceTimersByTime(60_000);
    });
    expect(result.current).toBe(START + 240_000);
  });

  it('should_clear_its_timer_on_unmount', () => {
    const { unmount } = renderHook(() => useNow(60_000));
    expect(vi.getTimerCount()).toBe(1);
    unmount();
    expect(vi.getTimerCount()).toBe(0);
  });
});
