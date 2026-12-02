import { afterEach, describe, expect, it, vi } from 'vitest';
import { useUiStore } from './ui';

afterEach(() => {
  useUiStore.setState({
    assistantOpen: false,
    toasts: [],
    signInNotice: null,
    checkoutNotice: null,
  });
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

  it('should_keep_the_toast_action', () => {
    const onAction = vi.fn();
    useUiStore
      .getState()
      .pushToast({ tone: 'success', title: 'Added to cart', action: { label: 'Undo', onAction } });
    expect(useUiStore.getState().toasts[0]?.action).toEqual({ label: 'Undo', onAction });
  });

  it('should_replace_queued_toasts_of_the_same_group_and_keep_others', () => {
    const { pushToast } = useUiStore.getState();
    pushToast({ tone: 'neutral', title: 'Saved' });
    pushToast({ tone: 'success', title: 'Added to cart', group: 'cart-add' });
    pushToast({ tone: 'danger', title: 'Could not save', group: 'other' });
    const latest = pushToast({ tone: 'success', title: 'Added again', group: 'cart-add' });
    const { toasts } = useUiStore.getState();
    expect(toasts.map((t) => t.title)).toEqual(['Saved', 'Could not save', 'Added again']);
    expect(toasts[2]?.id).toBe(latest);
  });
});

describe('sign-in notice', () => {
  it('should_start_without_a_notice', () => {
    expect(useUiStore.getState().signInNotice).toBeNull();
  });

  it('should_hold_the_session_ended_notice', () => {
    useUiStore.getState().setSignInNotice({ kind: 'sessionEnded' });
    expect(useUiStore.getState().signInNotice).toEqual({ kind: 'sessionEnded' });
  });

  it('should_hold_the_account_ready_notice_with_the_email', () => {
    useUiStore.getState().setSignInNotice({ kind: 'accountReady', email: 'customer@example.test' });
    expect(useUiStore.getState().signInNotice).toEqual({
      kind: 'accountReady',
      email: 'customer@example.test',
    });
  });

  it('should_clear_the_notice', () => {
    useUiStore.getState().setSignInNotice({ kind: 'sessionEnded' });
    useUiStore.getState().clearSignInNotice();
    expect(useUiStore.getState().signInNotice).toBeNull();
  });

  it('should_never_write_the_notice_to_browser_storage', () => {
    useUiStore.getState().setSignInNotice({ kind: 'accountReady', email: 'customer@example.test' });
    expect(window.localStorage.length).toBe(0);
    expect(window.sessionStorage.length).toBe(0);
  });
});

describe('checkout notice', () => {
  it('should_start_without_a_checkout_notice', () => {
    expect(useUiStore.getState().checkoutNotice).toBeNull();
  });

  it('should_hold_the_unconfirmed_notice_until_cleared', () => {
    useUiStore.getState().setCheckoutNotice({ kind: 'unconfirmed' });
    expect(useUiStore.getState().checkoutNotice).toEqual({ kind: 'unconfirmed' });
    useUiStore.getState().clearCheckoutNotice();
    expect(useUiStore.getState().checkoutNotice).toBeNull();
  });

  it('should_never_write_the_checkout_notice_to_browser_storage', () => {
    useUiStore.getState().setCheckoutNotice({ kind: 'unconfirmed' });
    expect(window.localStorage.length).toBe(0);
    expect(window.sessionStorage.length).toBe(0);
  });
});
