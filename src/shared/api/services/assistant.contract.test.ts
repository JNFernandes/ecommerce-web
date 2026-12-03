import { describe, expect, it } from 'vitest';
import { z } from 'zod';
import { createSseParser, type SseMessage } from '../sse';
import {
  conversationDetailSchema,
  conversationSchema,
  parseAssistantEvent,
  type AssistantEvent,
} from './assistant';

/**
 * Every example of `ecommerce-ai/docs/chat-contract.md` that the web consumes, copied verbatim
 * (they are the service's own documented examples, checked against its code there). Each must
 * validate against the web's schema with exactly its field names, and each example stream must
 * parse end to end.
 */

const conversationResponse = {
  id: '9b1f0c2e-6a4d-4c3e-8f5a-2d7e1c0b9a11',
  title: 'My last order',
  createdAt: '2026-11-25T10:00:00Z',
  updatedAt: '2026-11-25T10:00:00Z',
};

const conversationDetailPlain = {
  id: '9b1f0c2e-6a4d-4c3e-8f5a-2d7e1c0b9a11',
  title: null,
  createdAt: '2026-11-25T10:00:00Z',
  updatedAt: '2026-11-25T10:02:00Z',
  messages: [
    {
      id: '0d3c7b8a-1f2e-4a5b-9c6d-7e8f9a0b1c2d',
      role: 'user',
      content: 'Where is my last order?',
      createdAt: '2026-11-25T10:01:58Z',
      finishReason: null,
      promptVersion: null,
      modelId: null,
      usage: null,
    },
    {
      id: 'c41a2b3c-4d5e-4f60-8a7b-9c0d1e2f3a4b',
      role: 'assistant',
      content: 'Your last order was placed on 2026-11-20 and is SHIPPED.',
      createdAt: '2026-11-25T10:02:00Z',
      finishReason: 'completed',
      promptVersion: 'assistant.v1',
      modelId: 'claude-opus-5-5',
      usage: { inputTokens: 1830, outputTokens: 42 },
    },
  ],
  pendingApproval: null,
};

const conversationDetailPaused = {
  id: '9b1f0c2e-6a4d-4c3e-8f5a-2d7e1c0b9a11',
  title: null,
  createdAt: '2026-11-25T10:00:00Z',
  updatedAt: '2026-11-25T10:02:00Z',
  messages: [
    {
      id: 'c41a2b3c-4d5e-4f60-8a7b-9c0d1e2f3a4b',
      role: 'assistant',
      content: 'I can cancel it for you once you approve.',
      createdAt: '2026-11-25T10:02:00Z',
      finishReason: 'awaiting_approval',
      promptVersion: 'assistant.v2',
      modelId: 'claude-opus-5-5',
      usage: { inputTokens: 1900, outputTokens: 60 },
    },
  ],
  pendingApproval: {
    approvalId: '9b1e6c2d-3a4f-4b5c-8d6e-7f8a9b0c1d2e',
    action: 'cancel_order',
    orderId: '3f2a9c1e-7b4d-4e5f-8a6b-1c2d3e4f5a6b',
    summary: { status: 'PENDING', totalAmount: 59.9, currency: null },
    expiresAt: '2026-11-25T10:12:00Z',
  },
};

/** `ErrorBody`: `{ code, message }` plus `scope` on a rate limit; the web reads only `code`. */
const errorBodySchema = z.strictObject({
  code: z.string(),
  message: z.string(),
  scope: z.enum(['user', 'global']).optional(),
});

const errorBodies = [
  { code: 'NOT_FOUND', message: 'Conversation not found.' },
  {
    code: 'RATE_LIMITED',
    message: 'You are sending messages too fast. Please wait a moment.',
    scope: 'user',
  },
];

const groundedStream = `id: 1
event: message.start
data: {"conversationId":"9b1f0c2e-6a4d-4c3e-8f5a-2d7e1c0b9a11","messageId":"c41a2b3c-4d5e-4f60-8a7b-9c0d1e2f3a4b"}

id: 2
event: tool.call
data: {"callId":"toolu_01","name":"list_my_orders","arguments":{"limit":5}}

id: 3
event: tool.result
data: {"callId":"toolu_01","name":"list_my_orders","ok":true,"summary":"3 orders found"}

id: 4
event: token
data: {"text":"Your last order was placed on 2026-11-20 and is SHIPPED."}

id: 5
event: message.end
data: {"messageId":"c41a2b3c-4d5e-4f60-8a7b-9c0d1e2f3a4b","finishReason":"completed","promptVersion":"assistant.v1","modelId":"claude-opus-5-5","usage":{"inputTokens":1830,"outputTokens":42},"violations":[]}
`;

const replacedStream = `id: 1
event: message.start
data: {"conversationId":"9b1f0c2e-6a4d-4c3e-8f5a-2d7e1c0b9a11","messageId":"c41a2b3c-4d5e-4f60-8a7b-9c0d1e2f3a4b"}

id: 2
event: token
data: {"text":"Your order is <b"}

id: 3
event: token
data: {"text":" class=x>ready."}

id: 4
event: message.replaced
data: {"messageId":"c41a2b3c-4d5e-4f60-8a7b-9c0d1e2f3a4b","text":"Sorry, I can't give you a reliable answer to that. Please ask me about your orders, products or notifications."}

id: 5
event: message.end
data: {"messageId":"c41a2b3c-4d5e-4f60-8a7b-9c0d1e2f3a4b","finishReason":"replaced","promptVersion":"assistant.v3","modelId":"claude-opus-5-5","usage":{"inputTokens":900,"outputTokens":12},"violations":["html"]}
`;

const failedStream = `id: 1
event: message.start
data: {"conversationId":"9b1f0c2e-6a4d-4c3e-8f5a-2d7e1c0b9a11","messageId":"c41a2b3c-4d5e-4f60-8a7b-9c0d1e2f3a4b"}

id: 2
event: error
data: {"code":"LLM_UNAVAILABLE","message":"The assistant is unavailable right now. Please try again later."}
`;

const approvalStream = `id: 1
event: message.start
data: {"conversationId":"9b1f0c2e-6a4d-4c3e-8f5a-2d7e1c0b9a11","messageId":"c41a2b3c-4d5e-4f60-8a7b-9c0d1e2f3a4b"}

id: 2
event: tool.call
data: {"callId":"toolu_02","name":"cancel_order","arguments":{"orderId":"3f2a9c1e-7b4d-4e5f-8a6b-1c2d3e4f5a6b"}}

id: 3
event: approval.required
data: {"approvalId":"9b1e6c2d-3a4f-4b5c-8d6e-7f8a9b0c1d2e","action":"cancel_order","orderId":"3f2a9c1e-7b4d-4e5f-8a6b-1c2d3e4f5a6b","summary":{"status":"PENDING","totalAmount":59.9,"currency":null},"expiresAt":"2026-11-25T10:12:00Z"}

id: 4
event: message.end
data: {"messageId":"c41a2b3c-4d5e-4f60-8a7b-9c0d1e2f3a4b","finishReason":"awaiting_approval","promptVersion":"assistant.v2","modelId":"claude-opus-5-5","usage":{"inputTokens":1900,"outputTokens":60},"violations":[]}
`;

const decisionStream = `id: 1
event: message.start
data: {"conversationId":"9b1f0c2e-6a4d-4c3e-8f5a-2d7e1c0b9a11","messageId":"d52b3c4d-5e6f-4a70-9b8c-0d1e2f3a4b5c"}

id: 2
event: approval.resolved
data: {"approvalId":"9b1e6c2d-3a4f-4b5c-8d6e-7f8a9b0c1d2e","decision":"approve","outcome":"cancelled"}

id: 3
event: tool.result
data: {"callId":"toolu_02","name":"cancel_order","ok":true,"summary":"Order cancelled"}

id: 4
event: token
data: {"text":"Your order 3f2a9c1e-7b4d-4e5f-8a6b-1c2d3e4f5a6b is now cancelled."}

id: 5
event: message.end
data: {"messageId":"d52b3c4d-5e6f-4a70-9b8c-0d1e2f3a4b5c","finishReason":"completed","promptVersion":"assistant.v2","modelId":"claude-opus-5-5","usage":{"inputTokens":2100,"outputTokens":30},"violations":[]}
`;

/** Parses `text` through the SSE parser and the event parser, as the client does. */
function parseStream(text: string): { messages: SseMessage[]; events: AssistantEvent[] } {
  const messages: SseMessage[] = [];
  const parser = createSseParser((message) => messages.push(message));
  parser.push(text);
  parser.end();
  const events = messages
    .map((message) => parseAssistantEvent(message))
    .filter((event): event is AssistantEvent => event !== null);
  return { messages, events };
}

/** Every key of every nested object in `value`, as dotted paths. */
function keysOf(value: unknown, prefix = ''): string[] {
  if (Array.isArray(value)) return value.flatMap((item, i) => keysOf(item, `${prefix}[${i}]`));
  if (typeof value !== 'object' || value === null) return [];
  return Object.entries(value).flatMap(([key, inner]) => [
    `${prefix}${key}`,
    ...keysOf(inner, `${prefix}${key}.`),
  ]);
}

describe('ecommerce-ai chat contract', () => {
  it('should_parse_the_conversation_response_with_exactly_its_fields', () => {
    const parsed = conversationSchema.parse(conversationResponse);
    expect(keysOf(parsed).sort()).toEqual(keysOf(conversationResponse).sort());
  });

  it.each([
    ['plain', conversationDetailPlain],
    ['paused on an approval', conversationDetailPaused],
  ])('should_parse_the_%s_conversation_detail_with_exactly_its_fields', (_name, example) => {
    const parsed = conversationDetailSchema.parse(example);
    expect(keysOf(parsed).sort()).toEqual(keysOf(example).sort());
    expect(parsed).toEqual(example);
  });

  it.each(errorBodies)('should_match_the_documented_error_body_$code', (body) => {
    expect(errorBodySchema.parse(body)).toEqual(body);
  });

  it.each([
    ['grounded', groundedStream, 'message.end'],
    ['replaced', replacedStream, 'message.end'],
    ['failed', failedStream, 'error'],
    ['approval required', approvalStream, 'message.end'],
    ['decision', decisionStream, 'message.end'],
  ] as const)('should_parse_the_%s_example_stream_end_to_end', (_name, text, last) => {
    const { messages, events } = parseStream(text);
    expect(events).toHaveLength(messages.length);
    expect(events.filter((e) => e.type === 'message.start')).toHaveLength(1);
    expect(events[0]?.type).toBe('message.start');
    const terminal = events.filter((e) => e.type === 'message.end' || e.type === 'error');
    expect(terminal).toHaveLength(1);
    expect(events.at(-1)?.type).toBe(last);
    for (const [i, event] of events.entries()) {
      const data = JSON.parse(messages[i]?.data ?? 'null') as unknown;
      expect(keysOf(event.data).sort()).toEqual(keysOf(data).sort());
    }
  });

  it('should_start_the_decision_stream_with_approval_resolved_after_message_start', () => {
    const { events } = parseStream(decisionStream);
    expect(events.map((e) => e.type)).toEqual([
      'message.start',
      'approval.resolved',
      'tool.result',
      'token',
      'message.end',
    ]);
  });

  it('should_carry_the_pending_approval_as_the_approval_required_event_data', () => {
    const { events } = parseStream(approvalStream);
    const required = events.find((e) => e.type === 'approval.required');
    expect(required?.data).toEqual(conversationDetailPaused.pendingApproval);
  });
});
