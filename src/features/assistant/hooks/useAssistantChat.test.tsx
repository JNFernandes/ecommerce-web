import { act, renderHook, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { NOTIFICATIONS_QUERY_ROOT } from '@/shared/api/services/notifications';
import { ORDERS_QUERY_ROOT } from '@/shared/api/services/orders';
import { logger } from '@/shared/lib/logger';
import { resetAssistantConversation, useAssistantStore } from '@/shared/store/assistant';
import {
  approvalId,
  approvalRequest,
  approvalRequired,
  ASSISTANT_REQUEST_ID,
  assistantOrderId,
  chatStore,
  conversationId,
  cutStream,
  decisionStream,
  failedAnswer,
  frames,
  groundedAnswer,
  liveStream,
  messageId,
  refusal,
  replacedAnswer,
  type ChatStore,
} from '@/shared/test/handlers/assistant';
import { createTestQueryClient, queryWrapper } from '@/shared/test/render';
import { server } from '@/shared/test/server';
import { resetSession, startTestSession } from '@/shared/test/session';
import type { ApprovalState, AssistantTurn } from '../lib/turn';
import { useAssistantChat, type SendResult } from './useAssistantChat';

const QUESTION = 'What is the status of my last order?';

let store: ChatStore;

beforeEach(() => {
  startTestSession();
  store = chatStore();
  server.use(...store.handlers);
});

afterEach(() => {
  vi.useRealTimers();
  resetSession();
  resetAssistantConversation();
  document.body.innerHTML = '';
});

function renderChat(client = createTestQueryClient()) {
  return { ...renderHook(() => useAssistantChat(), { wrapper: queryWrapper(client) }), client };
}

type Chat = ReturnType<typeof renderChat>['result'];

/**
 * Sends `text` and resolves with what `send` resolved (once the stream opens). With MSW the
 * response arrives with its first chunk, so a `liveStream` must have `message.start` pushed first,
 * as the service sends it at once.
 */
async function sendFrom(result: Chat, text = QUESTION): Promise<SendResult> {
  let outcome: SendResult = 'blocked';
  await act(async () => {
    outcome = await result.current.send(text);
  });
  return outcome;
}

function assistantTurn(result: Chat): AssistantTurn {
  const turn = result.current.turns.findLast((t) => t.kind === 'assistant');
  if (turn?.kind !== 'assistant') throw new Error('no assistant turn');
  return turn;
}

/** With fake timers: lets the request and its stream make progress without moving the clock. */
async function untilFake(condition: () => boolean, turns = 1000): Promise<void> {
  if (condition() || turns === 0) return;
  await act(async () => {
    await vi.advanceTimersByTimeAsync(0);
    await new Promise<void>((resolve) => {
      setImmediate(resolve);
    });
  });
  return untilFake(condition, turns - 1);
}

describe('useAssistantChat (US1)', () => {
  it('should_create_the_conversation_on_the_first_message_and_remember_its_id', async () => {
    const { result } = renderChat();
    expect(result.current.view).toBe('empty');
    expect(await sendFrom(result)).toBe('sent');
    await waitFor(() => {
      expect(result.current.streaming).toBe(false);
    });
    expect(store.requests.map((r) => `${r.method} ${r.path}`)).toEqual([
      'POST /api/ai/chat/conversations',
      `POST /api/ai/chat/conversations/${conversationId(1)}/messages`,
    ]);
    expect(store.requests[0]?.body).toEqual({});
    expect(store.requests[1]?.body).toEqual({ content: QUESTION });
    expect(useAssistantStore.getState().conversationId).toBe(conversationId(1));
    expect(result.current.view).toBe('conversation');
    expect(result.current.turns.map((t) => t.kind)).toEqual(['user', 'assistant']);
    expect(result.current.turns[0]).toMatchObject({ text: QUESTION });

    await sendFrom(result, 'And the one before?');
    await waitFor(() => {
      expect(result.current.streaming).toBe(false);
    });
    expect(store.requestsTo('/conversations', 'POST')).toHaveLength(1);
    expect(store.requestsTo('/messages')).toHaveLength(2);
  });

  it('should_assemble_an_answer_from_split_frames_and_ignore_unknown_events', async () => {
    vi.spyOn(logger, 'warn').mockImplementation(() => undefined);
    store.nextReply({
      frames: [
        frames.messageStart(),
        frames.toolCall('list_my_orders'),
        frames.token('Your last order '),
        frames.unknownEvent(),
        frames.malformedFrame(),
        frames.token('is SHIPPED. ✓'),
        frames.messageEnd(),
      ],
      options: { split: 'byte', keepAlive: true },
    });
    const { result } = renderChat();
    await sendFrom(result);
    await waitFor(() => {
      expect(assistantTurn(result).status).toBe('finished');
    });
    expect(assistantTurn(result)).toMatchObject({
      text: 'Your last order is SHIPPED. ✓',
      chips: [{ callId: 'toolu_fake_01', label: 'orders' }],
    });
  });

  it('should_show_the_typing_indicator_only_after_300_ms_without_text', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    const stream = liveStream();
    store.nextReply(stream);
    const { result } = renderChat();
    let sent = false;
    act(() => {
      void result.current.send(QUESTION).then(() => {
        sent = true;
      });
    });
    stream.push(frames.messageStart());
    await untilFake(() => sent);
    expect(result.current.streaming).toBe(true);
    await act(async () => {
      await vi.advanceTimersByTimeAsync(299);
    });
    expect(result.current.showTyping).toBe(false);
    await act(async () => {
      await vi.advanceTimersByTimeAsync(1);
    });
    expect(result.current.showTyping).toBe(true);
    stream.push(frames.token('Your order'));
    await untilFake(() => assistantTurn(result).text !== '');
    expect(result.current.showTyping).toBe(false);
    stream.close();
  });

  it('should_announce_the_finished_answer_once', async () => {
    const stream = liveStream();
    store.nextReply(stream);
    stream.push(frames.messageStart());
    const { result } = renderChat();
    await sendFrom(result);
    const seen: string[] = [];
    stream.push(frames.token('Your order '));
    await waitFor(() => {
      expect(assistantTurn(result).text).toBe('Your order ');
    });
    seen.push(result.current.announcement);
    stream.push(frames.token('is SHIPPED.'));
    await waitFor(() => {
      expect(assistantTurn(result).text).toBe('Your order is SHIPPED.');
    });
    seen.push(result.current.announcement);
    expect(seen).toEqual(['', '']);
    stream.push(frames.messageEnd());
    stream.close();
    await waitFor(() => {
      expect(result.current.announcement).toBe('Your order is SHIPPED.');
    });
  });

  it('should_stop_the_answer_and_keep_the_partial_text', async () => {
    const stream = liveStream();
    store.nextReply(stream);
    stream.push(frames.messageStart());
    const { result } = renderChat();
    await sendFrom(result);
    stream.push(frames.token('Partial answer'));
    await waitFor(() => {
      expect(assistantTurn(result).text).toBe('Partial answer');
    });
    act(() => {
      result.current.stop();
    });
    expect(result.current.streaming).toBe(false);
    expect(assistantTurn(result)).toMatchObject({ status: 'stopped', text: 'Partial answer' });
    await waitFor(() => {
      expect(stream.aborted()).toBe(true);
    });
    await waitFor(() => {
      expect(result.current.announcement).toBe('Answer stopped.');
    });
    expect(assistantTurn(result).status).toBe('stopped');
  });

  it('should_ignore_stop_after_the_answer_finished', async () => {
    const { result } = renderChat();
    await sendFrom(result);
    await waitFor(() => {
      expect(assistantTurn(result).status).toBe('finished');
    });
    const before = result.current.turns;
    act(() => {
      result.current.stop();
    });
    expect(result.current.turns).toBe(before);
    expect(assistantTurn(result).status).toBe('finished');
  });

  it('should_mark_an_answer_cut_without_an_end_as_incomplete', async () => {
    store.nextReply(cutStream('Fake partial'));
    const { result } = renderChat();
    await sendFrom(result);
    await waitFor(() => {
      expect(assistantTurn(result).status).toBe('incomplete');
    });
    expect(assistantTurn(result).text).toBe('Fake partial');
    await waitFor(() => {
      expect(result.current.announcement).toBe('Connection lost.');
    });
  });

  it.each(['', '   ', '\n\t '])(
    'should_not_send_an_empty_or_whitespace_message_%j',
    async (text) => {
      const { result } = renderChat();
      expect(await sendFrom(result, text)).toBe('blocked');
      expect(store.requests).toHaveLength(0);
      expect(result.current.turns).toEqual([]);
    },
  );

  it('should_not_send_a_message_over_2000_characters', async () => {
    const { result } = renderChat();
    expect(await sendFrom(result, 'a'.repeat(2001))).toBe('blocked');
    expect(store.requests).toHaveLength(0);
    expect(await sendFrom(result, ` ${'a'.repeat(2000)} `)).toBe('sent');
  });

  it('should_not_send_while_an_answer_is_being_written', async () => {
    const stream = liveStream();
    stream.push(frames.messageStart());
    store.nextReply(stream);
    const { result } = renderChat();
    await sendFrom(result);
    expect(await sendFrom(result, 'Another question')).toBe('blocked');
    expect(store.requestsTo('/messages')).toHaveLength(1);
    stream.close();
  });

  it('should_abort_the_stream_on_unmount', async () => {
    const stream = liveStream();
    store.nextReply(stream);
    stream.push(frames.messageStart());
    const { result, unmount } = renderChat();
    await sendFrom(result);
    unmount();
    await waitFor(() => {
      expect(stream.aborted()).toBe(true);
    });
  });

  it('should_never_retry_a_message', async () => {
    vi.spyOn(logger, 'warn').mockImplementation(() => undefined);
    useAssistantStore.getState().openConversation(store.addConversation().id);
    store.nextReply(refusal(503, 'UNAVAILABLE'));
    const { result } = renderChat();
    expect(await sendFrom(result)).toBe('refused');
    expect(store.requestsTo('/messages')).toHaveLength(1);
    expect(result.current.turns).toEqual([]);
    expect(result.current.streaming).toBe(false);
  });

  it('should_keep_the_text_when_creating_the_conversation_fails', async () => {
    const warn = vi.spyOn(logger, 'warn').mockImplementation(() => undefined);
    store.nextCreate(refusal(503, 'UNAVAILABLE'));
    const { result } = renderChat();
    expect(await sendFrom(result)).toBe('refused');
    expect(store.requestsTo('/conversations', 'POST')).toHaveLength(1);
    expect(store.requestsTo('/messages')).toHaveLength(0);
    expect(useAssistantStore.getState().conversationId).toBeNull();
    expect(warn).toHaveBeenCalledWith('assistant message failed', {
      status: 503,
      code: 'UNAVAILABLE',
    });
    expect(JSON.stringify(warn.mock.calls)).not.toContain(QUESTION);
  });

  it('should_focus_the_composer_when_the_reply_finishes', async () => {
    const textarea = document.createElement('textarea');
    document.body.append(textarea);
    const { result } = renderChat();
    result.current.composerRef.current = textarea;
    await sendFrom(result);
    await waitFor(() => {
      expect(textarea).toHaveFocus();
    });
  });

  it('should_send_the_token_only_in_the_authorization_header', async () => {
    store.nextReply(groundedAnswer());
    const { result } = renderChat();
    await sendFrom(result);
    await waitFor(() => {
      expect(result.current.streaming).toBe(false);
    });
    for (const request of store.requests) {
      expect(request.headers.get('Authorization')).toBe('Bearer fake-access-token-1');
      expect(request.path).not.toContain('fake-access-token');
      expect(JSON.stringify(request.body)).not.toContain('fake-access-token');
    }
  });
});

const APPROVAL = approvalId(1);

function card(result: Chat): ApprovalState {
  const found = [...result.current.cards.values()].find((c) => c.request.approvalId === APPROVAL);
  if (!found) throw new Error('no approval card');
  return found;
}

/** Asks a question whose answer proposes the cancellation, and waits for the card. */
async function withCard(client = createTestQueryClient()) {
  store.nextReply(approvalRequired());
  const view = renderChat(client);
  await sendFrom(view.result, 'Cancel my pending order');
  await waitFor(() => {
    expect(view.result.current.streaming).toBe(false);
  });
  expect(card(view.result).phase).toBe('waiting');
  return view;
}

async function decideFrom(result: Chat, decision: 'approve' | 'reject' = 'approve') {
  act(() => {
    result.current.decide(APPROVAL, decision);
  });
  await waitFor(() => {
    expect(['closed', 'failed', 'waiting']).toContain(card(result).phase);
  });
}

describe('useAssistantChat (US2)', () => {
  it('should_show_an_approval_card_without_changing_the_order', async () => {
    const { result } = await withCard();
    expect(card(result).request).toMatchObject({
      action: 'cancel_order',
      orderId: assistantOrderId(1),
    });
    expect(result.current.approvalOpen).toBe(true);
    expect(store.requestsTo(`/approvals/${APPROVAL}`)).toHaveLength(0);
  });

  it('should_not_send_a_typed_message_while_an_approval_is_waiting', async () => {
    const { result } = await withCard();
    const before = store.requests.length;
    expect(await sendFrom(result, 'yes')).toBe('blocked');
    expect(await sendFrom(result, "what's my order?")).toBe('blocked');
    expect(store.requests).toHaveLength(before);
    expect(result.current.composerNote).toBe('useCard');
  });

  it('should_send_exactly_one_decision_for_a_double_click', async () => {
    const { result } = await withCard();
    act(() => {
      result.current.decide(APPROVAL, 'approve');
      result.current.decide(APPROVAL, 'approve');
      result.current.decide(APPROVAL, 'reject');
    });
    await waitFor(() => {
      expect(card(result).phase).toBe('closed');
    });
    act(() => {
      result.current.decide(APPROVAL, 'approve');
    });
    const decisions = store.requestsTo(`/approvals/${APPROVAL}`);
    expect(decisions).toHaveLength(1);
    expect(decisions[0]?.path).toBe(
      `/api/ai/chat/conversations/${conversationId(1)}/approvals/${APPROVAL}`,
    );
    expect(decisions[0]?.body).toEqual({ decision: 'approve' });
  });

  it('should_keep_the_order_with_a_neutral_outcome_and_stream_the_follow_up', async () => {
    const { result, client } = await withCard();
    const invalidate = vi.spyOn(client, 'invalidateQueries');
    await decideFrom(result, 'reject');
    expect(card(result).outcome).toEqual({
      tone: 'neutral',
      text: 'Not approved. Nothing was changed.',
    });
    await waitFor(() => {
      expect(assistantTurn(result)).toMatchObject({
        source: 'decision',
        status: 'finished',
        text: 'Fake follow-up answer.',
      });
    });
    expect(invalidate).not.toHaveBeenCalled();
    expect(result.current.approvalOpen).toBe(false);
  });

  it('should_invalidate_orders_and_notifications_after_a_cancellation', async () => {
    const { result, client } = await withCard();
    const invalidate = vi.spyOn(client, 'invalidateQueries');
    await decideFrom(result);
    expect(card(result).outcome).toEqual({ tone: 'done', text: 'Order cancelled.' });
    expect(invalidate).toHaveBeenCalledWith({ queryKey: ORDERS_QUERY_ROOT });
    expect(invalidate).toHaveBeenCalledWith({ queryKey: NOTIFICATIONS_QUERY_ROOT });
  });

  it('should_invalidate_when_the_cancellation_could_not_be_confirmed', async () => {
    const { result, client } = await withCard();
    store.nextDecision(decisionStream('failed'));
    const invalidate = vi.spyOn(client, 'invalidateQueries');
    await decideFrom(result);
    expect(card(result).outcome).toEqual({
      tone: 'warning',
      text: 'We could not confirm the cancellation. Check the Orders page.',
    });
    expect(invalidate).toHaveBeenCalledWith({ queryKey: ORDERS_QUERY_ROOT });
  });

  it('should_close_as_not_cancellable', async () => {
    const { result } = await withCard();
    store.nextDecision(decisionStream('not_cancellable'));
    await decideFrom(result);
    expect(card(result).outcome).toEqual({
      tone: 'neutral',
      text: 'This order can no longer be cancelled. Nothing was changed.',
    });
  });

  it('should_close_neutral_when_the_service_says_expired', async () => {
    vi.spyOn(logger, 'warn').mockImplementation(() => undefined);
    const { result, client } = await withCard();
    store.nextDecision(refusal(410, 'APPROVAL_EXPIRED'));
    const invalidate = vi.spyOn(client, 'invalidateQueries');
    await decideFrom(result);
    expect(card(result)).toMatchObject({
      phase: 'closed',
      outcome: { tone: 'neutral', text: 'Not approved. Nothing was changed.' },
    });
    expect(invalidate).not.toHaveBeenCalled();
  });

  it('should_close_neutral_when_already_decided', async () => {
    vi.spyOn(logger, 'warn').mockImplementation(() => undefined);
    const { result, client } = await withCard();
    store.nextDecision(refusal(409, 'APPROVAL_ALREADY_DECIDED'));
    const invalidate = vi.spyOn(client, 'invalidateQueries');
    await decideFrom(result);
    expect(card(result).outcome).toEqual({
      tone: 'neutral',
      text: 'This action was already decided.',
    });
    expect(invalidate).toHaveBeenCalledWith({ queryKey: ORDERS_QUERY_ROOT });
  });

  it('should_close_neutral_on_local_expiry_without_a_request', async () => {
    const { result } = await withCard();
    act(() => {
      result.current.expire(APPROVAL);
    });
    expect(card(result)).toMatchObject({
      phase: 'closed',
      outcome: { tone: 'neutral', text: 'Not approved. Nothing was changed.' },
    });
    expect(store.requestsTo(`/approvals/${APPROVAL}`)).toHaveLength(0);
    expect(result.current.outcomeApprovalId).toBeNull();
    // The service expired it at the same time.
    const stored = store.conversations.get(conversationId(1));
    if (stored) stored.pendingApproval = null;
    expect(await sendFrom(result, 'Another question')).toBe('sent');
  });

  it('should_show_retry_and_no_outcome_when_the_decision_is_refused', async () => {
    vi.spyOn(logger, 'warn').mockImplementation(() => undefined);
    const { result } = await withCard();
    store.nextDecision(refusal(503, 'UNAVAILABLE'));
    await decideFrom(result, 'reject');
    expect(card(result)).toMatchObject({
      phase: 'failed',
      outcome: null,
      error: { kind: 'unavailable', reference: ASSISTANT_REQUEST_ID },
      pendingDecision: 'reject',
    });
    expect(result.current.approvalOpen).toBe(false);
    act(() => {
      result.current.retryDecision(APPROVAL);
    });
    await waitFor(() => {
      expect(card(result).phase).toBe('closed');
    });
    const decisions = store.requestsTo(`/approvals/${APPROVAL}`);
    expect(decisions.map((r) => r.body)).toEqual([{ decision: 'reject' }, { decision: 'reject' }]);
  });

  it('should_read_back_and_reopen_when_a_cut_decision_did_not_land', async () => {
    const { result } = await withCard();
    const stream = liveStream();
    stream.push(frames.messageStart(messageId(2)));
    store.nextDecision(stream);
    act(() => {
      result.current.decide(APPROVAL, 'approve');
    });
    await waitFor(() => {
      expect(card(result).phase).toBe('sending');
    });
    // The service did not take the decision: the approval is still pending.
    const stored = store.conversations.get(conversationId(1));
    if (stored) stored.pendingApproval = approvalRequest();
    store.decided.delete(APPROVAL);
    stream.close();
    await waitFor(() => {
      expect(card(result)).toMatchObject({
        phase: 'waiting',
        note: "We couldn't send your decision. Try again.",
      });
    });
    expect(store.requestsTo(`/conversations/${conversationId(1)}`, 'GET')).toHaveLength(1);
    await decideFrom(result);
    expect(store.requestsTo(`/approvals/${APPROVAL}`)).toHaveLength(2);
  });

  it('should_warn_and_invalidate_when_a_cut_decision_is_gone_on_read_back', async () => {
    const { result, client } = await withCard();
    store.nextDecision(cutStream('Fake partial follow-up'));
    const invalidate = vi.spyOn(client, 'invalidateQueries');
    await decideFrom(result);
    await waitFor(() => {
      expect(card(result).outcome).toEqual({
        tone: 'warning',
        text: 'This action was decided. Check the Orders page for the result.',
      });
    });
    expect(invalidate).toHaveBeenCalledWith({ queryKey: ORDERS_QUERY_ROOT });
    expect(invalidate).toHaveBeenCalledWith({ queryKey: NOTIFICATIONS_QUERY_ROOT });
  });

  it('should_reread_without_deciding_again_when_the_read_back_fails', async () => {
    vi.spyOn(logger, 'warn').mockImplementation(() => undefined);
    const { result } = await withCard();
    store.nextDecision(cutStream('Fake partial follow-up'));
    store.nextRead(refusal(404, 'NOT_FOUND'));
    act(() => {
      result.current.decide(APPROVAL, 'approve');
    });
    await waitFor(() => {
      expect(card(result)).toMatchObject({ phase: 'failed', retry: 'reread' });
    });
    act(() => {
      result.current.retryDecision(APPROVAL);
    });
    await waitFor(() => {
      expect(card(result).phase).toBe('closed');
    });
    expect(card(result).outcome?.tone).toBe('warning');
    expect(store.requestsTo(`/approvals/${APPROVAL}`)).toHaveLength(1);
    expect(store.requestsTo(`/conversations/${conversationId(1)}`, 'GET')).toHaveLength(2);
  });

  it('should_reconcile_when_stop_is_pressed_during_a_decision', async () => {
    const { result } = await withCard();
    const stream = liveStream();
    stream.push(frames.messageStart(messageId(2)));
    store.nextDecision(stream);
    act(() => {
      result.current.decide(APPROVAL, 'approve');
    });
    await waitFor(() => {
      expect(result.current.streaming).toBe(true);
    });
    act(() => {
      result.current.stop();
    });
    await waitFor(() => {
      expect(card(result).phase).toBe('closed');
    });
    expect(card(result).outcome?.tone).toBe('warning');
    expect(stream.aborted()).toBe(true);
    expect(store.requestsTo(`/conversations/${conversationId(1)}`, 'GET')).toHaveLength(1);
  });

  it('should_show_the_note_and_resync_on_approval_pending', async () => {
    vi.spyOn(logger, 'warn').mockImplementation(() => undefined);
    const stored = store.addConversation();
    useAssistantStore.getState().openConversation(stored.id);
    const { result } = renderChat();
    await waitFor(() => {
      expect(result.current.view).toBe('empty');
    });
    // Another tab left a card this page does not know about.
    stored.pendingApproval = approvalRequest();
    store.nextReply(refusal(409, 'APPROVAL_PENDING'));
    expect(await sendFrom(result, 'Where is my order?')).toBe('refused');
    await waitFor(() => {
      expect(card(result).phase).toBe('waiting');
    });
    expect(result.current.composerNote).toBe('useCard');
    expect(result.current.pendingFailure).toBeNull();
  });

  it('should_move_focus_to_the_outcome_after_a_decision', async () => {
    const textarea = document.createElement('textarea');
    const outcome = document.createElement('p');
    outcome.tabIndex = -1;
    document.body.append(textarea, outcome);
    const { result } = await withCard();
    result.current.composerRef.current = textarea;
    result.current.outcomeRef.current = outcome;
    await decideFrom(result);
    await waitFor(() => {
      expect(assistantTurn(result).status).toBe('finished');
    });
    await waitFor(() => {
      expect(outcome).toHaveFocus();
    });
    expect(result.current.outcomeApprovalId).toBe(APPROVAL);
  });

  it('should_not_move_focus_on_expiry', async () => {
    const outcome = document.createElement('p');
    outcome.tabIndex = -1;
    document.body.append(outcome);
    const { result } = await withCard();
    result.current.outcomeRef.current = outcome;
    act(() => {
      result.current.expire(APPROVAL);
    });
    expect(outcome).not.toHaveFocus();
  });

  it('should_never_log_approval_or_order_ids', async () => {
    const calls = [
      vi.spyOn(logger, 'warn').mockImplementation(() => undefined),
      vi.spyOn(logger, 'info').mockImplementation(() => undefined),
      vi.spyOn(logger, 'error').mockImplementation(() => undefined),
    ];
    const { result } = await withCard();
    store.nextDecision(refusal(503, 'UNAVAILABLE'));
    await decideFrom(result);
    store.nextDecision(cutStream('Fake partial'));
    act(() => {
      result.current.retryDecision(APPROVAL);
    });
    await waitFor(() => {
      expect(card(result).phase).toBe('closed');
    });
    const logged = JSON.stringify(calls.map((spy) => spy.mock.calls));
    expect(logged).not.toContain(APPROVAL);
    expect(logged).not.toContain(assistantOrderId(1));
    expect(logged).not.toContain('Cancel my pending order');
  });
});

describe('useAssistantChat (US3)', () => {
  beforeEach(() => {
    vi.spyOn(logger, 'warn').mockImplementation(() => undefined);
    useAssistantStore.getState().openConversation(store.addConversation().id);
  });

  async function loaded() {
    const view = renderChat();
    await waitFor(() => {
      expect(view.result.current.view).toBe('empty');
    });
    return view;
  }

  it('should_keep_the_text_and_show_the_retry_time_when_rate_limited', async () => {
    store.nextReply(refusal(429, 'RATE_LIMITED', 45));
    const { result } = await loaded();
    expect(await sendFrom(result)).toBe('refused');
    expect(result.current.pendingFailure).toEqual({
      kind: 'rateLimited',
      retryAfterSeconds: 45,
      reference: ASSISTANT_REQUEST_ID,
    });
    expect(result.current.turns).toEqual([]);
  });

  it('should_say_the_usage_limit_was_reached_without_a_reset_time', async () => {
    store.nextReply(failedAnswer('BUDGET_EXCEEDED', 'global'));
    const { result } = await loaded();
    expect(await sendFrom(result)).toBe('sent');
    await waitFor(() => {
      expect(assistantTurn(result).status).toBe('failed');
    });
    expect(assistantTurn(result).failure).toEqual({
      kind: 'usageLimit',
      reference: ASSISTANT_REQUEST_ID,
    });
  });

  it('should_offer_try_again_when_the_assistant_is_unavailable', async () => {
    store.nextReply(failedAnswer('LLM_UNAVAILABLE'));
    const { result } = await loaded();
    await sendFrom(result);
    await waitFor(() => {
      expect(assistantTurn(result).failure?.kind).toBe('unavailable');
    });
    expect(store.requestsTo('/messages')).toHaveLength(1);
    await act(async () => {
      result.current.tryAgain();
      await Promise.resolve();
    });
    await waitFor(() => {
      expect(assistantTurn(result).status).toBe('finished');
    });
    expect(store.requestsTo('/messages').map((r) => r.body)).toEqual([
      { content: QUESTION },
      { content: QUESTION },
    ]);
  });

  it('should_mark_the_answer_incomplete_and_resync_when_the_connection_is_lost', async () => {
    store.nextReply(cutStream('Fake partial'));
    const { result } = await loaded();
    await sendFrom(result);
    await waitFor(() => {
      expect(assistantTurn(result).status).toBe('incomplete');
    });
    expect(assistantTurn(result).failure).toEqual({
      kind: 'connectionLost',
      reference: ASSISTANT_REQUEST_ID,
    });
    act(() => {
      result.current.tryAgain();
    });
    // The service stored the partial answer: it is shown, and the text is not put back.
    await waitFor(() => {
      expect(assistantTurn(result).source).toBe('history');
    });
    expect(result.current.turns.filter((t) => t.kind === 'user')).toHaveLength(1);
    expect(result.current.composerSeed).toBeNull();
  });

  it('should_put_the_text_back_when_the_read_shows_no_reply', async () => {
    const stream = liveStream();
    stream.push(frames.messageStart());
    store.nextReply(stream);
    const { result } = await loaded();
    await sendFrom(result);
    stream.close();
    await waitFor(() => {
      expect(assistantTurn(result).status).toBe('incomplete');
    });
    act(() => {
      result.current.tryAgain();
    });
    await waitFor(() => {
      expect(result.current.composerSeed).toEqual({ key: 1, text: QUESTION });
    });
  });

  it.each([
    ['401', () => refusal(401, 'UNAUTHORIZED')],
    ['TOOL_FAILED', () => failedAnswer('TOOL_FAILED')],
  ])('should_hand_an_expired_session_to_the_central_handler_%s', async (_name, reply) => {
    store.nextReply(reply());
    const { result } = await loaded();
    await sendFrom(result);
    await waitFor(() => {
      expect(result.current.streaming).toBe(false);
    });
    expect(result.current.pendingFailure).toBeNull();
    const turn = result.current.turns.findLast((t) => t.kind === 'assistant');
    if (turn?.kind === 'assistant') expect(turn.failure?.kind).toBe('sessionExpired');
  });

  it.each([
    [409, 'STREAM_ACTIVE', 'busy'],
    [409, 'CONVERSATION_FULL', 'full'],
    [422, 'VALIDATION_FAILED', 'invalidMessage'],
    [413, 'HTTP_413', 'invalidMessage'],
  ])('should_show_%i_%s_as_%s', async (status, code, kind) => {
    store.nextReply(refusal(status, code));
    const { result } = await loaded();
    expect(await sendFrom(result)).toBe('refused');
    expect(result.current.pendingFailure?.kind).toBe(kind);
  });

  it('should_start_a_new_conversation_as_the_next_step_when_full', async () => {
    store.nextReply(refusal(409, 'CONVERSATION_FULL'));
    const { result } = await loaded();
    await sendFrom(result);
    act(() => {
      result.current.tryAgain();
    });
    expect(useAssistantStore.getState().conversationId).toBeNull();
    expect(result.current.pendingFailure).toBeNull();
    expect(result.current.view).toBe('empty');
  });

  it('should_show_the_reference_from_the_stream_request_id', async () => {
    store.nextReply(failedAnswer('INTERNAL'));
    const { result } = await loaded();
    await sendFrom(result);
    await waitFor(() => {
      expect(assistantTurn(result).failure).toEqual({
        kind: 'unavailable',
        reference: ASSISTANT_REQUEST_ID,
      });
    });
  });

  it('should_log_only_the_failure_kind_and_status', async () => {
    const warn = vi.spyOn(logger, 'warn').mockImplementation(() => undefined);
    store.nextReply(refusal(409, 'STREAM_ACTIVE'));
    const { result } = await loaded();
    await sendFrom(result);
    expect(warn).toHaveBeenCalledWith('assistant failure shown', { kind: 'busy' });
    expect(JSON.stringify(warn.mock.calls)).not.toContain(QUESTION);
  });
});

describe('useAssistantChat (US4)', () => {
  it('should_announce_only_the_replacement_and_the_note', async () => {
    const ORIGINAL = 'Fake original text that broke a rule.';
    store.nextReply(replacedAnswer(ORIGINAL, 'Fake replacement text.'));
    const { result } = renderChat();
    await sendFrom(result);
    await waitFor(() => {
      expect(result.current.announcement).toBe(
        'Fake replacement text. This answer was replaced because it could not be verified.',
      );
    });
    expect(assistantTurn(result)).toMatchObject({
      text: 'Fake replacement text.',
      replaced: true,
    });
    expect(JSON.stringify(result.current.turns)).not.toContain(ORIGINAL);
  });
});

describe('useAssistantChat (US5)', () => {
  it('should_read_back_the_history_and_a_waiting_approval_on_return', async () => {
    const stored = store.addConversation({
      messages: [
        {
          id: messageId(11),
          role: 'user',
          content: 'Fake earlier question',
          createdAt: '2026-12-03T10:00:00.000Z',
          finishReason: null,
          promptVersion: null,
          modelId: null,
          usage: null,
        },
        {
          id: messageId(12),
          role: 'assistant',
          content: 'Fake: I can cancel it once you approve.',
          createdAt: '2026-12-03T10:00:01.000Z',
          finishReason: 'awaiting_approval',
          promptVersion: 'fake-prompt-v1',
          modelId: 'fake-model',
          usage: null,
        },
      ],
      pendingApproval: approvalRequest(),
    });
    useAssistantStore.getState().openConversation(stored.id);
    const { result } = renderChat();
    expect(result.current.view).toBe('loading');
    await waitFor(() => {
      expect(result.current.view).toBe('conversation');
    });
    expect(result.current.turns.map((t) => t.kind)).toEqual(['user', 'assistant']);
    expect(card(result).phase).toBe('waiting');
    expect(result.current.approvalOpen).toBe(true);
  });

  it('should_show_not_found_for_an_unknown_or_foreign_conversation', async () => {
    vi.spyOn(logger, 'warn').mockImplementation(() => undefined);
    useAssistantStore.getState().openConversation(conversationId(99));
    const { result } = renderChat();
    await waitFor(() => {
      expect(result.current.view).toBe('notFound');
    });
    expect(useAssistantStore.getState().conversationId).toBe(conversationId(99));
  });

  it('should_show_a_read_error_with_try_again', async () => {
    vi.spyOn(logger, 'warn').mockImplementation(() => undefined);
    const stored = store.addConversation();
    useAssistantStore.getState().openConversation(stored.id);
    store.nextRead(refusal(403, 'FORBIDDEN'));
    const { result } = renderChat();
    await waitFor(() => {
      expect(result.current.view).toBe('readError');
    });
    act(() => {
      result.current.reloadConversation();
    });
    await waitFor(() => {
      expect(result.current.view).toBe('empty');
    });
  });

  it('should_start_a_new_conversation_and_clear_the_id', async () => {
    const { result } = renderChat();
    await sendFrom(result);
    await waitFor(() => {
      expect(result.current.streaming).toBe(false);
    });
    act(() => {
      result.current.newConversation();
    });
    expect(useAssistantStore.getState().conversationId).toBeNull();
    expect(result.current.view).toBe('empty');
    expect(result.current.turns).toEqual([]);
    await sendFrom(result, 'A fresh question');
    expect(store.requestsTo('/conversations', 'POST')).toHaveLength(2);
  });

  it('should_abort_the_stream_when_a_new_conversation_starts', async () => {
    const stream = liveStream();
    stream.push(frames.messageStart());
    store.nextReply(stream);
    const { result } = renderChat();
    await sendFrom(result);
    expect(result.current.streaming).toBe(true);
    act(() => {
      result.current.newConversation();
    });
    await waitFor(() => {
      expect(stream.aborted()).toBe(true);
    });
    expect(result.current.streaming).toBe(false);
    expect(result.current.view).toBe('empty');
  });

  it('should_clear_live_turns_once_the_resync_arrives', async () => {
    vi.spyOn(logger, 'warn').mockImplementation(() => undefined);
    store.nextReply(cutStream('Fake partial'));
    const { result } = renderChat();
    await sendFrom(result);
    await waitFor(() => {
      expect(assistantTurn(result).status).toBe('incomplete');
    });
    expect(result.current.turns).toHaveLength(2);
    act(() => {
      result.current.tryAgain();
    });
    await waitFor(() => {
      expect(assistantTurn(result).source).toBe('history');
    });
    expect(result.current.turns.map((t) => t.kind)).toEqual(['user', 'assistant']);
    expect(result.current.turns.filter((t) => t.kind === 'user')).toHaveLength(1);
  });

  it('should_not_read_back_a_conversation_it_just_created', async () => {
    const { result } = renderChat();
    await sendFrom(result);
    await waitFor(() => {
      expect(result.current.streaming).toBe(false);
    });
    expect(store.requestsTo(`/conversations/${conversationId(1)}`, 'GET')).toHaveLength(0);
    expect(result.current.turns).toHaveLength(2);
  });
});
