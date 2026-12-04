import { renderHook } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { useCanGoBack } from './useCanGoBack';

function withHistoryState(state: unknown) {
  window.history.replaceState(state, '');
}

afterEach(() => {
  window.history.replaceState(null, '');
});

describe('useCanGoBack', () => {
  it('should_be_false_without_router_history_state', () => {
    withHistoryState(null);
    expect(renderHook(() => useCanGoBack()).result.current).toBe(false);
  });

  it('should_be_false_on_the_first_entry_of_the_tab', () => {
    withHistoryState({ idx: 0, key: 'first' });
    expect(renderHook(() => useCanGoBack()).result.current).toBe(false);
  });

  it('should_be_true_when_an_earlier_entry_exists', () => {
    withHistoryState({ idx: 2, key: 'third' });
    expect(renderHook(() => useCanGoBack()).result.current).toBe(true);
  });

  it('should_be_false_when_the_index_is_not_a_number', () => {
    withHistoryState({ idx: '3' });
    expect(renderHook(() => useCanGoBack()).result.current).toBe(false);
  });
});
