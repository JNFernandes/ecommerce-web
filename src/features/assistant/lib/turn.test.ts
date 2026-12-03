import { describe, expect, it, vi } from 'vitest';
import type { AssistantEvent } from '@/shared/api/services/assistant';
import type { HistoryMessage } from '@/shared/api/services/assistant';
import {
  applyEvent,
  checkApproval,
  closeApproval,
  failApproval,
  finishTurn,
  historyToTurns,
  isApprovalOpen,
  openTurn,
  placeApprovals,
  reopenApproval,
  sendApproval,
  startAssistantTurn,
  startUserTurn,
  waitingApproval,
  type ApprovalState,
  type AssistantTurn,
} from './turn';

const MESSAGE = '00000000-0000-4000-8000-000000000401';

const ev = {
  start: (): AssistantEvent => ({
    type: 'message.start',
    data: { conversationId: '00000000-0000-4000-8000-000000000101', messageId: MESSAGE },
  }),
  token: (text: string): AssistantEvent => ({ type: 'token', data: { text } }),
  call: (callId: string, name: string): AssistantEvent => ({
    type: 'tool.call',
    data: { callId, name, arguments: { secret: 'fake-argument' } },
  }),
  result: (callId: string, ok: boolean): AssistantEvent => ({
    type: 'tool.result',
    data: { callId, name: 'list_my_orders', ok, summary: 'Fake summary' },
  }),
  end: (finishReason: string): AssistantEvent => ({
    type: 'message.end',
    data: {
      messageId: MESSAGE,
      finishReason,
      promptVersion: null,
      modelId: null,
      usage: null,
      violations: [],
    },
  }),
};

function run(events: readonly AssistantEvent[], turn = startAssistantTurn('a-1', 'message')) {
  return events.reduce(applyEvent, turn);
}

describe('startUserTurn', () => {
  it('should_hold_the_text_as_sent', () => {
    expect(startUserTurn('u-1', 'Where is my order?')).toEqual({
      kind: 'user',
      key: 'u-1',
      text: 'Where is my order?',
    });
  });
});

describe('startAssistantTurn', () => {
  it('should_start_streaming_with_empty_text', () => {
    expect(startAssistantTurn('a-1', 'decision')).toEqual({
      kind: 'assistant',
      key: 'a-1',
      source: 'decision',
      messageId: null,
      requestId: null,
      text: '',
      replaced: false,
      chips: [],
      approval: null,
      status: 'streaming',
      finishReason: null,
      failure: null,
    });
  });
});

describe('applyEvent (answer events)', () => {
  it('should_record_the_message_id_on_message_start', () => {
    expect(run([ev.start()]).messageId).toBe(MESSAGE);
  });

  it('should_append_tokens', () => {
    expect(run([ev.start(), ev.token('Your order '), ev.token('is SHIPPED.')]).text).toBe(
      'Your order is SHIPPED.',
    );
  });

  it('should_add_one_chip_per_call_id_with_its_label', () => {
    const turn = run([
      ev.call('c-1', 'list_my_orders'),
      ev.call('c-1', 'list_my_orders'),
      ev.call('c-2', 'get_product'),
      ev.call('c-3', 'mystery_tool'),
    ]);
    expect(turn.chips).toEqual([
      { callId: 'c-1', label: 'orders' },
      { callId: 'c-2', label: 'products' },
      { callId: 'c-3', label: 'other' },
    ]);
    expect(JSON.stringify(turn)).not.toContain('fake-argument');
  });

  it.each([true, false])('should_change_nothing_on_a_tool_result_with_ok_%s', (ok) => {
    const before = run([ev.call('c-1', 'list_my_orders')]);
    expect(applyEvent(before, ev.result('c-1', ok))).toBe(before);
  });

  it.each(['completed', 'tool_limit', 'tool_loop', 'blocked', 'awaiting_approval', 'fake_new'])(
    'should_finish_on_message_end_and_keep_the_reason_%s',
    (reason) => {
      const turn = run([ev.start(), ev.token('Done.'), ev.end(reason)]);
      expect(turn.status).toBe('finished');
      expect(turn.finishReason).toBe(reason);
      expect(turn.text).toBe('Done.');
    },
  );

  it('should_change_nothing_after_the_turn_finished', () => {
    const finished = run([ev.start(), ev.token('Done.'), ev.end('completed')]);
    expect(applyEvent(finished, ev.token(' more'))).toBe(finished);
    expect(applyEvent(finished, ev.call('c-9', 'get_order'))).toBe(finished);
  });

  it('should_never_mutate_its_input', () => {
    const turn = run([ev.start(), ev.call('c-1', 'get_order')]);
    const snapshot = structuredClone(turn);
    applyEvent(turn, ev.token('x'));
    applyEvent(turn, ev.call('c-2', 'get_product'));
    applyEvent(turn, ev.end('completed'));
    expect(turn).toEqual(snapshot);
  });
});

describe('finishTurn', () => {
  it.each(['stopped', 'incomplete'] as const)('should_end_as_%s_and_keep_the_text', (ending) => {
    const turn = finishTurn(run([ev.start(), ev.token('Partial')]), ending);
    expect(turn.status).toBe(ending);
    expect(turn.text).toBe('Partial');
  });

  it('should_mark_a_cut_turn_as_connection_lost_with_the_stream_reference', () => {
    const opened = openTurn(startAssistantTurn('a-1', 'message'), 'req-stream-1');
    expect(finishTurn(opened, 'incomplete').failure).toEqual({
      kind: 'connectionLost',
      reference: 'req-stream-1',
    });
    expect(finishTurn(startAssistantTurn('a-2', 'message'), 'incomplete').failure).toEqual({
      kind: 'connectionLost',
    });
    expect(finishTurn(opened, 'stopped').failure).toBeNull();
  });

  it('should_leave_a_finished_turn_unchanged', () => {
    const finished: AssistantTurn = run([ev.end('completed')]);
    expect(finishTurn(finished, 'stopped')).toBe(finished);
  });

  it('should_ignore_events_after_a_stop', () => {
    const stopped = finishTurn(run([ev.token('Partial')]), 'stopped');
    expect(applyEvent(stopped, ev.token(' more'))).toBe(stopped);
    expect(applyEvent(stopped, ev.end('completed'))).toBe(stopped);
  });
});

const REQUEST = {
  approvalId: '00000000-0000-4000-8000-000000000201',
  action: 'cancel_order',
  orderId: '00000000-0000-4000-8000-000000000301',
  summary: { status: 'PENDING', totalAmount: 59.9, currency: null },
  expiresAt: '2026-12-03T10:12:00.000Z',
};

const evApproval = {
  required: (): AssistantEvent => ({ type: 'approval.required', data: REQUEST }),
  resolved: (): AssistantEvent => ({
    type: 'approval.resolved',
    data: { approvalId: REQUEST.approvalId, decision: 'approve', outcome: 'cancelled' },
  }),
  replaced: (text: string): AssistantEvent => ({
    type: 'message.replaced',
    data: { messageId: MESSAGE, text },
  }),
  error: (code: string): AssistantEvent => ({
    type: 'error',
    data: { code, message: 'Fake service message.' },
  }),
};

describe('applyEvent (approval events)', () => {
  it('should_attach_the_proposed_action_to_the_turn', () => {
    const turn = run([ev.start(), ev.token('Fake: approve?'), evApproval.required()]);
    expect(turn.approval).toEqual(REQUEST);
    expect(turn.status).toBe('streaming');
  });

  it('should_leave_the_turn_unchanged_on_approval_resolved', () => {
    const turn = run([ev.start()]);
    expect(applyEvent(turn, evApproval.resolved())).toBe(turn);
  });
});

describe('approval transitions', () => {
  const waiting = waitingApproval(REQUEST, MESSAGE);

  it('should_start_waiting_and_open', () => {
    expect(waiting).toMatchObject({ phase: 'waiting', outcome: null, anchor: MESSAGE });
    expect(isApprovalOpen(waiting)).toBe(true);
  });

  it('should_send_then_close_with_the_outcome', () => {
    const sending = sendApproval(waiting, 'approve');
    expect(sending).toMatchObject({ phase: 'sending', pendingDecision: 'approve' });
    expect(isApprovalOpen(sending)).toBe(true);
    const closed = closeApproval(sending, { tone: 'done', text: 'Order cancelled.' });
    expect(closed).toMatchObject({ phase: 'closed', outcome: { tone: 'done' } });
    expect(isApprovalOpen(closed)).toBe(false);
  });

  it('should_fail_and_send_again_on_retry', () => {
    const failed = failApproval(sendApproval(waiting, 'reject'), { kind: 'unavailable' }, 'decide');
    expect(failed).toMatchObject({ phase: 'failed', retry: 'decide', pendingDecision: 'reject' });
    expect(isApprovalOpen(failed)).toBe(false);
    expect(sendApproval(failed, 'reject')).toMatchObject({ phase: 'sending', error: null });
  });

  it('should_check_then_reopen_with_a_note', () => {
    const checking = checkApproval(sendApproval(waiting, 'approve'));
    expect(checking.phase).toBe('checking');
    expect(isApprovalOpen(checking)).toBe(true);
    const reopened = reopenApproval(checking, 'Fake note');
    expect(reopened).toMatchObject({ phase: 'waiting', note: 'Fake note', pendingDecision: null });
  });

  it('should_never_reopen_or_change_a_closed_card', () => {
    const closed = closeApproval(waiting, { tone: 'neutral', text: 'Not approved.' });
    expect(closeApproval(closed, { tone: 'done', text: 'x' })).toBe(closed);
    expect(sendApproval(closed, 'approve')).toBe(closed);
    expect(checkApproval(closed)).toBe(closed);
    expect(failApproval(closed, { kind: 'unavailable' }, 'decide')).toBe(closed);
    expect(reopenApproval(closed, 'x')).toBe(closed);
  });

  it('should_not_reopen_a_card_that_is_not_checking', () => {
    expect(reopenApproval(waiting, 'x')).toBe(waiting);
  });
});

describe('placeApprovals', () => {
  const withCard: AssistantTurn = {
    ...startAssistantTurn('a-1', 'message'),
    messageId: MESSAGE,
    status: 'finished',
    approval: REQUEST,
  };
  const followUp: AssistantTurn = {
    ...startAssistantTurn('a-2', 'decision'),
    messageId: 'm-2',
    status: 'finished',
  };

  it('should_show_a_waiting_card_on_the_turn_carrying_the_request', () => {
    const placed = placeApprovals([withCard, followUp], {});
    expect(placed.get('a-1')).toMatchObject({ phase: 'waiting', anchor: MESSAGE });
    expect(placed.has('a-2')).toBe(false);
  });

  it('should_prefer_the_decided_state', () => {
    const closed = closeApproval(waitingApproval(REQUEST, MESSAGE), {
      tone: 'done',
      text: 'Order cancelled.',
    });
    const placed = placeApprovals([withCard], { [REQUEST.approvalId]: closed });
    expect(placed.get('a-1')).toBe(closed);
  });

  it('should_keep_a_decided_card_under_its_message_after_the_request_was_dropped', () => {
    const closed: ApprovalState = closeApproval(waitingApproval(REQUEST, MESSAGE), {
      tone: 'warning',
      text: 'Check the Orders page.',
    });
    const history = { ...withCard, approval: null };
    expect(placeApprovals([history, followUp], { [REQUEST.approvalId]: closed }).get('a-1')).toBe(
      closed,
    );
    const unknownAnchor = { ...closed, anchor: 'missing' };
    expect(
      placeApprovals([history, followUp], { [REQUEST.approvalId]: unknownAnchor }).get('a-2'),
    ).toBe(unknownAnchor);
  });
});

describe('applyEvent (error event)', () => {
  it('should_fail_keep_the_partial_text_and_the_stream_reference', () => {
    const opened = openTurn(startAssistantTurn('a-1', 'message'), 'req-stream-1');
    const turn = [ev.start(), ev.token('Partial'), evApproval.error('BUDGET_EXCEEDED')].reduce(
      applyEvent,
      opened,
    );
    expect(turn).toMatchObject({
      status: 'failed',
      text: 'Partial',
      failure: { kind: 'usageLimit', reference: 'req-stream-1' },
    });
    expect(JSON.stringify(turn)).not.toContain('Fake service message');
    expect(applyEvent(turn, ev.token('more'))).toBe(turn);
  });
});

describe('applyEvent (message.replaced)', () => {
  const ORIGINAL = 'Fake original text that broke a rule.';

  it('should_keep_only_the_replacement', () => {
    const turn = run([ev.start(), ev.token(ORIGINAL), evApproval.replaced('Fake replacement.')]);
    expect(turn).toMatchObject({ text: 'Fake replacement.', replaced: true });
    expect(JSON.stringify(turn)).not.toContain(ORIGINAL);
  });

  it('should_ignore_tokens_after_the_replacement', () => {
    const turn = run([
      ev.start(),
      ev.token(ORIGINAL),
      evApproval.replaced('Fake replacement.'),
      ev.token(' late token'),
      ev.end('replaced'),
    ]);
    expect(turn).toMatchObject({ text: 'Fake replacement.', status: 'finished' });
  });
});

function message(id: string, role: string, content: string, finishReason: string | null = null) {
  const value: HistoryMessage = {
    id,
    role,
    content,
    createdAt: '2026-12-03T10:00:00.000Z',
    finishReason,
    promptVersion: null,
    modelId: null,
    usage: null,
  };
  return value;
}

describe('historyToTurns', () => {
  it('should_map_messages_in_order_as_finished_turns', () => {
    const turns = historyToTurns({
      messages: [
        message('m-1', 'user', 'Fake question'),
        message('m-2', 'assistant', 'Fake answer', 'completed'),
        message('m-3', 'assistant', 'Fake replacement.', 'replaced'),
      ],
      pendingApproval: null,
    });
    expect(turns).toMatchObject([
      { kind: 'user', text: 'Fake question' },
      {
        kind: 'assistant',
        text: 'Fake answer',
        status: 'finished',
        replaced: false,
        messageId: 'm-2',
      },
      { kind: 'assistant', text: 'Fake replacement.', replaced: true },
    ]);
  });

  it('should_skip_an_unknown_role_and_tell_the_caller', () => {
    const onUnknown = vi.fn();
    const turns = historyToTurns(
      {
        messages: [message('m-1', 'system', 'Fake hidden'), message('m-2', 'user', 'Hi')],
        pendingApproval: null,
      },
      onUnknown,
    );
    expect(turns).toHaveLength(1);
    expect(onUnknown).toHaveBeenCalledOnce();
    expect(JSON.stringify(turns)).not.toContain('Fake hidden');
  });

  it('should_attach_a_pending_approval_to_the_last_turn_when_it_is_the_assistants', () => {
    const turns = historyToTurns({
      messages: [
        message('m-1', 'user', 'Cancel it'),
        message('m-2', 'assistant', 'Fake: approve?', 'awaiting_approval'),
      ],
      pendingApproval: REQUEST,
    });
    expect(turns[1]).toMatchObject({ kind: 'assistant', approval: REQUEST });
  });

  it('should_never_place_a_pending_approval_above_a_later_question', () => {
    const turns = historyToTurns({
      messages: [
        message('m-1', 'user', 'Cancel it'),
        message('m-2', 'assistant', 'Fake: approve?', 'awaiting_approval'),
        message('m-3', 'user', 'Later question'),
      ],
      pendingApproval: REQUEST,
    });
    expect(turns[1]).toMatchObject({ approval: null });
    expect(turns[3]).toMatchObject({ kind: 'assistant', text: '', approval: REQUEST });
  });

  it('should_skip_assistant_messages_stored_without_text', () => {
    const turns = historyToTurns({
      messages: [
        message('m-1', 'user', 'Cancel it'),
        message('m-2', 'assistant', '', 'awaiting_approval'),
        message('m-3', 'assistant', 'Fake: kept.', 'completed'),
      ],
      pendingApproval: null,
    });
    expect(turns.map((t) => t.text)).toEqual(['Cancel it', 'Fake: kept.']);
  });

  it('should_still_show_a_pending_approval_whose_message_has_no_text', () => {
    const turns = historyToTurns({
      messages: [message('m-1', 'user', 'Cancel it'), message('m-2', 'assistant', '  ')],
      pendingApproval: REQUEST,
    });
    expect(turns).toHaveLength(2);
    expect(turns[1]).toMatchObject({ kind: 'assistant', text: '', approval: REQUEST });
  });

  it('should_add_an_empty_assistant_turn_for_a_pending_approval_without_one', () => {
    const turns = historyToTurns({
      messages: [message('m-1', 'user', 'Cancel it')],
      pendingApproval: REQUEST,
    });
    expect(turns).toHaveLength(2);
    expect(turns[1]).toMatchObject({ kind: 'assistant', text: '', approval: REQUEST });
  });
});
