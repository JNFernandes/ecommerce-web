import { http, HttpResponse } from 'msw';
import { afterEach, describe, expect, it } from 'vitest';
import { clearSession, startSession } from '@/shared/store/session';
import { server } from '@/shared/test/server';
import {
  assistantPaths,
  decideApproval,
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
  clearSession();
});

describe('parseAssistantEvent', () => {
  it('should_ignore_unknown_event_names', () => {
    expect(parseAssistantEvent({ event: 'debug.trace', data: '{}' })).toBeNull();
  });

  it('should_reject_a_known_event_with_invalid_data', () => {
    expect(() => parseAssistantEvent({ event: 'token', data: '{"text":1}' })).toThrow(
      expect.objectContaining({ code: 'INVALID_RESPONSE' }),
    );
    expect(() => parseAssistantEvent({ event: 'token', data: 'not json' })).toThrow(
      expect.objectContaining({ code: 'INVALID_RESPONSE' }),
    );
  });
});

describe('sendMessage', () => {
  it('should_stream_a_grounded_answer_with_the_token_in_the_header', async () => {
    startSession('fake-token', { userId: 'u', roles: ['CUSTOMER'] });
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
    expect(authorization).toBe('Bearer fake-token');
    expect(url).not.toContain('fake-token');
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
