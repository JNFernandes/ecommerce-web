import { afterEach, describe, expect, it } from 'vitest';
import { useUiStore } from './ui';

afterEach(() => {
  useUiStore.setState({ assistantOpen: false, toasts: [] });
});

describe('ui store', () => {
  it('should_toggle_the_assistant_panel', () => {
    useUiStore.getState().setAssistantOpen(true);
    expect(useUiStore.getState().assistantOpen).toBe(true);
  });

  it('should_queue_and_dismiss_toasts_by_id', () => {
    const { pushToast, dismissToast } = useUiStore.getState();
    const first = pushToast({ tone: 'success', title: 'Order placed' });
    const second = pushToast({ tone: 'danger', title: 'Could not save' });
    expect(second).not.toBe(first);
    dismissToast(first);
    expect(useUiStore.getState().toasts.map((t) => t.title)).toEqual(['Could not save']);
  });

  it('should_ignore_dismissing_an_unknown_toast', () => {
    useUiStore.getState().pushToast({ tone: 'neutral', title: 'Saved' });
    useUiStore.getState().dismissToast(9999);
    expect(useUiStore.getState().toasts).toHaveLength(1);
  });
});
