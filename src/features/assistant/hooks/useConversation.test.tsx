import { act, renderHook, waitFor } from '@testing-library/react';
import { focusManager } from '@tanstack/react-query';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { chatStore, conversationId, type ChatStore } from '@/shared/test/handlers/assistant';
import { createTestQueryClient, queryWrapper } from '@/shared/test/render';
import { server } from '@/shared/test/server';
import { resetSession, startTestSession } from '@/shared/test/session';
import { assistantKeys } from '../assistantKeys';
import { useConversation } from './useConversation';

let store: ChatStore;

beforeEach(() => {
  startTestSession();
  store = chatStore();
  store.addConversation();
  server.use(...store.handlers);
});

afterEach(() => {
  resetSession();
  focusManager.setFocused(undefined);
});

/** Lets a request that should not be sent have the chance to be sent. */
async function settle(): Promise<void> {
  await act(async () => {
    await new Promise((resolve) => {
      setTimeout(resolve, 20);
    });
  });
}

describe('useConversation', () => {
  it('should_send_no_request_while_no_conversation_is_open', async () => {
    const { result } = renderHook(() => useConversation(null), {
      wrapper: queryWrapper(createTestQueryClient()),
    });
    await settle();
    expect(store.requests).toHaveLength(0);
    expect(result.current.fetchStatus).toBe('idle');
  });

  it('should_read_the_conversation_under_its_key', async () => {
    const client = createTestQueryClient();
    const { result } = renderHook(() => useConversation(conversationId(1)), {
      wrapper: queryWrapper(client),
    });
    await waitFor(() => {
      expect(result.current.data?.id).toBe(conversationId(1));
    });
    expect(store.requests[0]?.path).toBe(`/api/ai/chat/conversations/${conversationId(1)}`);
    expect(client.getQueryData(assistantKeys.conversation(conversationId(1)))).toBe(
      result.current.data,
    );
  });

  it('should_read_again_on_mount_even_when_cached', async () => {
    const client = createTestQueryClient();
    const first = renderHook(() => useConversation(conversationId(1)), {
      wrapper: queryWrapper(client),
    });
    await waitFor(() => {
      expect(first.result.current.isSuccess).toBe(true);
    });
    const second = renderHook(() => useConversation(conversationId(1)), {
      wrapper: queryWrapper(client),
    });
    await waitFor(() => {
      expect(store.requests).toHaveLength(2);
    });
    second.unmount();
    first.unmount();
  });

  it('should_not_read_again_when_the_window_regains_focus', async () => {
    const { result } = renderHook(() => useConversation(conversationId(1)), {
      wrapper: queryWrapper(createTestQueryClient()),
    });
    await waitFor(() => {
      expect(result.current.isSuccess).toBe(true);
    });
    act(() => {
      focusManager.setFocused(false);
      focusManager.setFocused(true);
    });
    await settle();
    expect(store.requests).toHaveLength(1);
  });

  it('should_drop_the_conversation_from_the_cache_right_after_unmount', async () => {
    const client = createTestQueryClient();
    const { result, unmount } = renderHook(() => useConversation(conversationId(1)), {
      wrapper: queryWrapper(client),
    });
    await waitFor(() => {
      expect(result.current.isSuccess).toBe(true);
    });
    unmount();
    await waitFor(() => {
      expect(client.getQueryCache().find({ queryKey: assistantKeys.all })).toBeUndefined();
    });
  });
});
