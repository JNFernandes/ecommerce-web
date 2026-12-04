import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { logger } from './logger';
import { COPIED_MS, useCopyToClipboard } from './useCopyToClipboard';

const TEXT = 'Fake prompt to copy';

function withClipboard(writeText: ((text: string) => Promise<void>) | undefined) {
  Object.defineProperty(navigator, 'clipboard', {
    configurable: true,
    value: writeText === undefined ? undefined : { writeText },
  });
}

beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(() => {
  vi.useRealTimers();
  withClipboard(undefined);
});

describe('useCopyToClipboard', () => {
  it('should_copy_and_return_to_idle_after_two_seconds', async () => {
    const writeText = vi.fn(() => Promise.resolve());
    withClipboard(writeText);
    const { result } = renderHook(() => useCopyToClipboard());
    expect(result.current.state).toBe('idle');

    await act(() => result.current.copy(TEXT));
    expect(writeText).toHaveBeenCalledExactlyOnceWith(TEXT);
    expect(result.current.state).toBe('copied');

    act(() => {
      vi.advanceTimersByTime(COPIED_MS - 1);
    });
    expect(result.current.state).toBe('copied');
    act(() => {
      vi.advanceTimersByTime(1);
    });
    expect(result.current.state).toBe('idle');
    expect(COPIED_MS).toBe(2_000);
  });

  it('should_restart_the_timer_on_a_second_copy', async () => {
    withClipboard(() => Promise.resolve());
    const { result } = renderHook(() => useCopyToClipboard());
    await act(() => result.current.copy(TEXT));
    act(() => {
      vi.advanceTimersByTime(1_500);
    });
    await act(() => result.current.copy(TEXT));
    act(() => {
      vi.advanceTimersByTime(1_500);
    });
    expect(result.current.state).toBe('copied');
    act(() => {
      vi.advanceTimersByTime(500);
    });
    expect(result.current.state).toBe('idle');
  });

  it('should_fail_and_log_only_the_error_name_when_writing_is_refused', async () => {
    const warn = vi.spyOn(logger, 'warn').mockImplementation(() => undefined);
    withClipboard(() => Promise.reject(new DOMException(`denied ${TEXT}`, 'NotAllowedError')));
    const { result } = renderHook(() => useCopyToClipboard());
    await act(() => result.current.copy(TEXT));
    expect(result.current.state).toBe('failed');
    expect(warn).toHaveBeenCalledExactlyOnceWith('clipboard write failed', {
      name: 'NotAllowedError',
    });
    expect(JSON.stringify(warn.mock.calls)).not.toContain(TEXT);
  });

  it('should_fail_without_a_clipboard', async () => {
    const warn = vi.spyOn(logger, 'warn').mockImplementation(() => undefined);
    withClipboard(undefined);
    const { result } = renderHook(() => useCopyToClipboard());
    await expect(act(() => result.current.copy(TEXT))).resolves.toBeUndefined();
    expect(result.current.state).toBe('failed');
    expect(warn).toHaveBeenCalledExactlyOnceWith('clipboard write failed', {
      name: 'NoClipboard',
    });
  });

  it('should_turn_a_failure_into_copied_on_a_later_success', async () => {
    vi.spyOn(logger, 'warn').mockImplementation(() => undefined);
    const writeText = vi
      .fn<(text: string) => Promise<void>>()
      .mockRejectedValueOnce(new Error('fake'))
      .mockResolvedValueOnce(undefined);
    withClipboard(writeText);
    const { result } = renderHook(() => useCopyToClipboard());
    await act(() => result.current.copy(TEXT));
    expect(result.current.state).toBe('failed');
    await act(() => result.current.copy(TEXT));
    expect(result.current.state).toBe('copied');
  });

  it('should_clear_the_timer_on_unmount', async () => {
    withClipboard(() => Promise.resolve());
    const { result, unmount } = renderHook(() => useCopyToClipboard());
    await act(() => result.current.copy(TEXT));
    unmount();
    expect(vi.getTimerCount()).toBe(0);
  });
});
