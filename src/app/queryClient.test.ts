import { focusManager } from '@tanstack/react-query';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { setupFocusEvents } from './queryClient';

function setVisibility(state: DocumentVisibilityState) {
  Object.defineProperty(document, 'visibilityState', { value: state, configurable: true });
  window.dispatchEvent(new Event('visibilitychange'));
}

let cleanup: () => void = () => undefined;

afterEach(() => {
  cleanup();
  setVisibility('visible');
  focusManager.setFocused(undefined);
});

describe('setupFocusEvents', () => {
  it('should_tell_queries_the_window_regained_focus', () => {
    cleanup = setupFocusEvents();
    const listener = vi.fn();
    const unsubscribe = focusManager.subscribe(listener);
    window.dispatchEvent(new Event('focus'));
    expect(listener).toHaveBeenCalledWith(true);
    unsubscribe();
  });

  it('should_follow_the_tab_visibility', () => {
    cleanup = setupFocusEvents();
    const listener = vi.fn();
    const unsubscribe = focusManager.subscribe(listener);
    setVisibility('hidden');
    expect(listener).toHaveBeenLastCalledWith(false);
    expect(focusManager.isFocused()).toBe(false);
    setVisibility('visible');
    expect(listener).toHaveBeenLastCalledWith(true);
    expect(focusManager.isFocused()).toBe(true);
    unsubscribe();
  });

  it('should_keep_refreshing_when_the_window_only_loses_focus', () => {
    cleanup = setupFocusEvents();
    window.dispatchEvent(new Event('blur'));
    expect(focusManager.isFocused()).toBe(true);
  });

  it('should_stop_listening_to_window_focus_after_cleanup', () => {
    setupFocusEvents()();
    const listener = vi.fn();
    const unsubscribe = focusManager.subscribe(listener);
    window.dispatchEvent(new Event('focus'));
    expect(listener).not.toHaveBeenCalled();
    unsubscribe();
  });
});
