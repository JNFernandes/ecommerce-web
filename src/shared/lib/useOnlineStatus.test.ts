import { act, renderHook } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { useOnlineStatus } from './useOnlineStatus';

function goOffline() {
  vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
  window.dispatchEvent(new Event('offline'));
}

function goOnline() {
  vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(true);
  window.dispatchEvent(new Event('online'));
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe('useOnlineStatus', () => {
  it('should_start_from_the_browser_online_signal', () => {
    vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
    expect(renderHook(() => useOnlineStatus()).result.current).toBe(false);
  });

  it('should_be_true_while_the_browser_is_online', () => {
    vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(true);
    expect(renderHook(() => useOnlineStatus()).result.current).toBe(true);
  });

  it('should_turn_false_on_offline_and_true_again_on_online', () => {
    vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(true);
    const { result } = renderHook(() => useOnlineStatus());
    act(() => {
      goOffline();
    });
    expect(result.current).toBe(false);
    act(() => {
      goOnline();
    });
    expect(result.current).toBe(true);
  });

  it('should_remove_its_listeners_on_unmount', () => {
    const remove = vi.spyOn(window, 'removeEventListener');
    renderHook(() => useOnlineStatus()).unmount();
    const removed = remove.mock.calls.map(([type]) => type);
    expect(removed).toEqual(expect.arrayContaining(['online', 'offline']));
  });
});
