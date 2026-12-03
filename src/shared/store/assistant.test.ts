import { afterEach, describe, expect, it, vi } from 'vitest';
import { resetAssistantConversation, useAssistantStore } from './assistant';

afterEach(() => {
  resetAssistantConversation();
  vi.restoreAllMocks();
});

describe('assistant store', () => {
  it('should_start_without_an_open_conversation', () => {
    expect(useAssistantStore.getState().conversationId).toBeNull();
  });

  it('should_open_a_conversation_by_id', () => {
    useAssistantStore.getState().openConversation('conversation-fake-1');
    expect(useAssistantStore.getState().conversationId).toBe('conversation-fake-1');
  });

  it('should_close_the_conversation', () => {
    useAssistantStore.getState().openConversation('conversation-fake-1');
    useAssistantStore.getState().closeConversation();
    expect(useAssistantStore.getState().conversationId).toBeNull();
  });

  it('should_forget_the_conversation_on_reset', () => {
    useAssistantStore.getState().openConversation('conversation-fake-1');
    resetAssistantConversation();
    expect(useAssistantStore.getState().conversationId).toBeNull();
  });

  it('should_never_touch_browser_storage', () => {
    const setItem = vi.spyOn(Storage.prototype, 'setItem');
    const getItem = vi.spyOn(Storage.prototype, 'getItem');
    useAssistantStore.getState().openConversation('conversation-fake-1');
    resetAssistantConversation();
    expect(setItem).not.toHaveBeenCalled();
    expect(getItem).not.toHaveBeenCalled();
    expect(window.localStorage.length).toBe(0);
    expect(window.sessionStorage.length).toBe(0);
  });
});
