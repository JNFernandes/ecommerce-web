import { http, HttpResponse } from 'msw';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { logger } from '@/shared/lib/logger';
import { getAccessToken } from '@/shared/store/session';
import {
  approvalRequest,
  ASSISTANT_REQUEST_ID,
  chatStore,
  conversationId,
  failedAnswer,
  frames,
  refusal,
} from '@/shared/test/handlers/assistant';
import { resetSession, startTestSession } from '@/shared/test/session';
import { server } from '@/shared/test/server';
import { setSessionNavigator } from '../unauthorized';
import {
  assistantPaths,
  createConversation,
  decideApproval,
  getConversation,
  parseAssistantEvent,
  sendMessage,
  type AssistantEvent,
} from './assistant';

const CONVERSATION = '9b1f0c2e-6a4d-4c3e-8f5a-2d7e1c0b9a11';
const MESSAGE = 'c41a2b3c-4d5e-4f60-8a7b-9c0d1e2f3a4b';

/** Frames events exactly like the contract examples in ecommerce-ai/docs/chat-contract.md. */
function frame(events: readonly [string, unknown][]): string {
  return events
    .map(([name, data], i) => `id: ${i + 1}\nevent: ${name}\ndata: ${JSON.stringify(data)}\n\n`)
    .join('');
}

function streamOf(text: string) {
  return new HttpResponse(text, { headers: { 'Content-Type': 'text/event-stream' } });
}

afterEach(() => {
  resetSession();
  vi.restoreAllMocks();
  vi.useRealTimers();
});

async function errorOf(promise: Promise<unknown>): Promise<unknown> {
  try {
    await promise;
  } catch (error) {
    return error;
  }
  throw new Error('expected a rejection');
}

describe('parseAssistantEvent', () => {
  it('should_ignore_unknown_event_names', () => {
    expect(parseAssistantEvent({ event: 'debug.trace', data: '{}' })).toBeNull();
  });

  it('should_skip_a_known_event_with_invalid_data', () => {
    const warn = vi.spyOn(logger, 'warn').mockImplementation(() => undefined);
    expect(parseAssistantEvent({ event: 'token', data: '{"text":1}' })).toBeNull();
    expect(parseAssistantEvent({ event: 'token', data: 'not json {"text":"secret"}' })).toBeNull();
    expect(warn).toHaveBeenCalledTimes(2);
    for (const call of warn.mock.calls) {
      expect(call[1]).toStrictEqual({ event: 'token' });
      expect(JSON.stringify(call)).not.toContain('secret');
    }
  });
});

describe('createConversation', () => {
  it('should_post_an_empty_body_with_the_token_and_parse_the_conversation', async () => {
    startTestSession();
    const store = chatStore();
    server.use(...store.handlers);
    const conversation = await createConversation();
    expect(conversation.id).toBe(conversationId(1));
    expect(conversation.title).toBeNull();
    const [request] = store.requests;
    expect(request).toMatchObject({ method: 'POST', path: '/api/ai/chat/conversations', body: {} });
    expect(request?.headers.get('Authorization')).toBe('Bearer fake-access-token-1');
  });

  it('should_never_retry_a_503', async () => {
    startTestSession();
    const store = chatStore();
    store.nextCreate(refusal(503, 'UNAVAILABLE'));
    server.use(...store.handlers);
    expect(await errorOf(createConversation())).toMatchObject({ status: 503 });
    expect(store.requests).toHaveLength(1);
  });

  it('should_hand_a_401_to_the_central_handler_only', async () => {
    const navigate = vi.fn(() => Promise.resolve());
    setSessionNavigator(navigate);
    startTestSession();
    const store = chatStore();
    store.nextCreate(HttpResponse.json({ detail: 'Not authenticated' }, { status: 401 }));
    server.use(...store.handlers);
    expect(await errorOf(createConversation())).toMatchObject({ messageKey: 'unauthorized' });
    expect(getAccessToken()).toBeNull();
    expect(navigate).toHaveBeenCalledTimes(1);
  });
});

describe('getConversation', () => {
  it('should_read_the_encoded_path_and_parse_messages_and_the_pending_approval', async () => {
    startTestSession();
    const store = chatStore();
    const id = 'conv/../x';
    store.addConversation({ id, pendingApproval: approvalRequest() });
    server.use(...store.handlers);
    const detail = await getConversation(id);
    expect(store.requests[0]?.path).toBe('/api/ai/chat/conversations/conv%2F..%2Fx');
    expect(detail.messages).toEqual([]);
    expect(detail.pendingApproval).toEqual(approvalRequest());
  });

  it('should_keep_an_unknown_role_for_the_feature_fallback', async () => {
    const store = chatStore();
    store.addConversation({
      messages: [
        {
          id: 'm-1',
          role: 'system',
          content: 'Fake',
          createdAt: '2026-12-03T10:00:00Z',
          finishReason: null,
          promptVersion: null,
          modelId: null,
          usage: null,
        },
      ],
    });
    server.use(...store.handlers);
    const detail = await getConversation(conversationId(1));
    expect(detail.messages[0]?.role).toBe('system');
  });

  it('should_retry_a_503_within_the_bounded_policy', async () => {
    const store = chatStore();
    store.addConversation();
    store.nextRead(refusal(503, 'UNAVAILABLE'));
    server.use(...store.handlers);
    const detail = await getConversation(conversationId(1));
    expect(detail.id).toBe(conversationId(1));
    expect(store.requests).toHaveLength(2);
  });

  it('should_reject_an_unknown_conversation_as_not_found', async () => {
    const store = chatStore();
    server.use(...store.handlers);
    expect(await errorOf(getConversation('missing'))).toMatchObject({
      status: 404,
      code: 'NOT_FOUND',
      requestId: ASSISTANT_REQUEST_ID,
    });
  });

  it('should_reject_an_invalid_body', async () => {
    const store = chatStore();
    store.nextRead(HttpResponse.json({ id: conversationId(1), messages: 'nope' }));
    server.use(...store.handlers);
    expect(await errorOf(getConversation(conversationId(1)))).toMatchObject({
      messageKey: 'invalidResponse',
    });
  });

  it('should_abort_through_the_signal', async () => {
    server.use(
      http.get(
        '*/api/ai/chat/conversations/:id',
        () =>
          new Promise<Response>(() => {
            // Never answers: only the abort ends the read.
          }),
      ),
    );
    const controller = new AbortController();
    const pending = errorOf(getConversation('c-1', { signal: controller.signal }));
    controller.abort();
    expect(await pending).toMatchObject({ code: 'ABORTED' });
  });
});

describe('stream handling', () => {
  it('should_deliver_tool_failed_and_then_end_the_session_once', async () => {
    const navigate = vi.fn(() => Promise.resolve());
    setSessionNavigator(navigate);
    startTestSession();
    const store = chatStore();
    store.addConversation();
    store.nextReply(failedAnswer('TOOL_FAILED'));
    server.use(...store.handlers);
    const events: AssistantEvent[] = [];
    await sendMessage(conversationId(1), 'Fake question', {
      onEvent: (e) => events.push(e),
    }).catch(() => undefined);
    expect(events.at(-1)).toMatchObject({ type: 'error', data: { code: 'TOOL_FAILED' } });
    expect(getAccessToken()).toBeNull();
    expect(navigate).toHaveBeenCalledTimes(1);
  });

  it('should_pass_the_stream_request_id_to_on_open', async () => {
    const store = chatStore();
    store.addConversation();
    server.use(...store.handlers);
    const onOpen = vi.fn();
    await sendMessage(conversationId(1), 'Fake question', { onEvent: vi.fn(), onOpen });
    expect(onOpen).toHaveBeenCalledExactlyOnceWith({ requestId: ASSISTANT_REQUEST_ID });
  });

  it('should_skip_one_invalid_token_and_deliver_the_rest', async () => {
    vi.spyOn(logger, 'warn').mockImplementation(() => undefined);
    const store = chatStore();
    store.addConversation();
    store.nextReply([
      frames.messageStart(),
      frames.token('Fake '),
      frames.malformedFrame(),
      frames.token('answer.'),
      frames.messageEnd(),
    ]);
    server.use(...store.handlers);
    const events: AssistantEvent[] = [];
    await sendMessage(conversationId(1), 'Fake question', { onEvent: (e) => events.push(e) });
    expect(events.map((e) => e.type)).toEqual(['message.start', 'token', 'token', 'message.end']);
  });
});

describe('sendMessage', () => {
  it('should_stream_a_grounded_answer_with_the_token_in_the_header', async () => {
    startTestSession();
    let authorization: string | null = null;
    let url = '';
    let body: unknown;
    server.use(
      http.post('/api/ai/chat/conversations/:id/messages', async ({ request }) => {
        authorization = request.headers.get('Authorization');
        url = request.url;
        body = await request.json();
        return streamOf(
          frame([
            ['message.start', { conversationId: CONVERSATION, messageId: MESSAGE }],
            ['tool.call', { callId: 'toolu_01', name: 'list_my_orders', arguments: { limit: 5 } }],
            [
              'tool.result',
              { callId: 'toolu_01', name: 'list_my_orders', ok: true, summary: '3 orders found' },
            ],
            ['token', { text: 'Your last order is SHIPPED.' }],
            ['some.future.event', { anything: true }],
            [
              'message.end',
              {
                messageId: MESSAGE,
                finishReason: 'completed',
                promptVersion: 'assistant.v1',
                modelId: 'claude-opus-5-5',
                usage: { inputTokens: 1830, outputTokens: 42 },
                violations: [],
              },
            ],
          ]),
        );
      }),
    );
    const events: AssistantEvent[] = [];
    await sendMessage(CONVERSATION, 'Where is my last order?', {
      onEvent: (e) => events.push(e),
    });
    expect(authorization).toBe('Bearer fake-access-token-1');
    expect(url).not.toContain('fake-access-token');
    expect(body).toEqual({ content: 'Where is my last order?' });
    expect(events.map((e) => e.type)).toEqual([
      'message.start',
      'tool.call',
      'tool.result',
      'token',
      'message.end',
    ]);
  });

  it('should_deliver_replaced_answers_errors_and_approvals', async () => {
    server.use(
      http.post('/api/ai/chat/conversations/:id/messages', () =>
        streamOf(
          frame([
            ['message.start', { conversationId: CONVERSATION, messageId: MESSAGE }],
            ['message.replaced', { messageId: MESSAGE, text: 'Safe answer.' }],
            [
              'approval.required',
              {
                approvalId: 'appr-1',
                action: 'cancel_order',
                orderId: 'order-1',
                summary: { status: 'PENDING', totalAmount: 59.9, currency: null },
                expiresAt: '2026-11-25T10:12:00Z',
              },
            ],
            [
              'error',
              {
                code: 'BUDGET_EXCEEDED',
                message: 'The assistant has reached its usage limit.',
                scope: 'user',
              },
            ],
          ]),
        ),
      ),
    );
    const events: AssistantEvent[] = [];
    await sendMessage(CONVERSATION, 'Cancel it', { onEvent: (e) => events.push(e) });
    expect(events.map((e) => e.type)).toEqual([
      'message.start',
      'message.replaced',
      'approval.required',
      'error',
    ]);
  });

  it('should_surface_a_rate_limit_before_the_stream_with_its_retry_time', async () => {
    server.use(
      http.post('/api/ai/chat/conversations/:id/messages', () =>
        HttpResponse.json(
          { code: 'RATE_LIMITED', message: 'Too fast.', scope: 'user' },
          { status: 429, headers: { 'Retry-After': '30' } },
        ),
      ),
    );
    await expect(
      sendMessage(CONVERSATION, 'hi', { onEvent: () => undefined }),
    ).rejects.toMatchObject({
      code: 'RATE_LIMITED',
      messageKey: 'rateLimited',
      retryAfterSeconds: 30,
    });
  });
});

describe('decideApproval', () => {
  it('should_send_only_the_decision_and_stream_the_outcome', async () => {
    let body: unknown;
    server.use(
      http.post(
        '/api/ai/chat/conversations/:id/approvals/:approvalId',
        async ({ request, params }) => {
          body = await request.json();
          expect(params).toEqual({ id: CONVERSATION, approvalId: 'appr-1' });
          return streamOf(
            frame([
              ['message.start', { conversationId: CONVERSATION, messageId: MESSAGE }],
              [
                'approval.resolved',
                { approvalId: 'appr-1', decision: 'reject', outcome: 'rejected' },
              ],
            ]),
          );
        },
      ),
    );
    const events: AssistantEvent[] = [];
    await decideApproval(CONVERSATION, 'appr-1', 'reject', { onEvent: (e) => events.push(e) });
    expect(body).toEqual({ decision: 'reject' });
    expect(events.at(-1)).toEqual({
      type: 'approval.resolved',
      data: { approvalId: 'appr-1', decision: 'reject', outcome: 'rejected' },
    });
  });

  it('should_report_an_expired_approval_as_gone', async () => {
    server.use(
      http.post('/api/ai/chat/conversations/:id/approvals/:approvalId', () =>
        HttpResponse.json({ code: 'APPROVAL_EXPIRED', message: 'Expired.' }, { status: 410 }),
      ),
    );
    await expect(
      decideApproval(CONVERSATION, 'appr-1', 'approve', { onEvent: () => undefined }),
    ).rejects.toMatchObject({ code: 'APPROVAL_EXPIRED', messageKey: 'gone' });
  });
});

describe('assistantPaths', () => {
  it('should_encode_identifiers', () => {
    expect(assistantPaths.conversations()).toBe('/ai/chat/conversations');
    expect(assistantPaths.conversation('a/b')).toBe('/ai/chat/conversations/a%2Fb');
    expect(assistantPaths.approval('a', '../x')).toBe('/ai/chat/conversations/a/approvals/..%2Fx');
  });
});
