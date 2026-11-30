import { z } from 'zod';
import { logger } from '@/shared/lib/logger';
import { ApiError } from '../errors';
import { streamSse, type SseMessage } from '../sse';

/**
 * ecommerce-ai chat API (`ecommerce-ai/docs/chat-contract.md`), behind the gateway at
 * `/api/ai/chat/...`. Conversation CRUD functions arrive with the assistant stories; this module
 * holds the streaming transport and the typed SSE events.
 */
export const assistantPaths = {
  conversations: () => '/ai/chat/conversations',
  conversation: (id: string) => `/ai/chat/conversations/${encodeURIComponent(id)}`,
  messages: (id: string) => `/ai/chat/conversations/${encodeURIComponent(id)}/messages`,
  /** Not routed by the gateway yet: see docs/api-assumptions.md (A-01). */
  approval: (id: string, approvalId: string) =>
    `/ai/chat/conversations/${encodeURIComponent(id)}/approvals/${encodeURIComponent(approvalId)}`,
} as const;

const usageSchema = z.object({ inputTokens: z.number(), outputTokens: z.number() });

const approvalRequiredSchema = z.object({
  approvalId: z.string(),
  action: z.string(),
  orderId: z.string(),
  summary: z.object({
    status: z.string(),
    totalAmount: z.number().nullable(),
    currency: z.string().nullable(),
  }),
  expiresAt: z.string(),
});

/** Data schema of every documented SSE event, keyed by event name. */
const eventSchemas = {
  'message.start': z.object({ conversationId: z.string(), messageId: z.string() }),
  token: z.object({ text: z.string() }),
  'tool.call': z.object({ callId: z.string(), name: z.string(), arguments: z.unknown() }),
  'tool.result': z.object({
    callId: z.string(),
    name: z.string(),
    ok: z.boolean(),
    summary: z.string(),
  }),
  'message.replaced': z.object({ messageId: z.string(), text: z.string() }),
  'message.end': z.object({
    messageId: z.string(),
    finishReason: z.string(),
    promptVersion: z.string().nullable(),
    modelId: z.string().nullable(),
    usage: usageSchema.nullable(),
    violations: z.array(z.string()),
  }),
  error: z.object({
    code: z.string(),
    message: z.string(),
    scope: z.enum(['user', 'global']).optional(),
  }),
  'approval.required': approvalRequiredSchema,
  'approval.resolved': z.object({
    approvalId: z.string(),
    decision: z.string(),
    outcome: z.string(),
  }),
} as const;

type EventSchemas = typeof eventSchemas;
export type AssistantEventName = keyof EventSchemas;

/** A documented assistant event with its validated data. */
export type AssistantEvent = {
  [K in AssistantEventName]: { readonly type: K; readonly data: z.infer<EventSchemas[K]> };
}[AssistantEventName];

export type ApprovalRequired = z.infer<typeof approvalRequiredSchema>;

function isKnownEvent(name: string): name is AssistantEventName {
  return Object.hasOwn(eventSchemas, name);
}

/**
 * Turns a wire message into a typed event. Unknown event names return `null` and are ignored
 * (principle III); a known event with invalid data is an `INVALID_RESPONSE` error.
 */
export function parseAssistantEvent(message: SseMessage): AssistantEvent | null {
  if (!isKnownEvent(message.event)) return null;
  let json: unknown;
  try {
    json = JSON.parse(message.data);
  } catch {
    json = undefined; // Malformed JSON fails the validation below.
  }
  const result = eventSchemas[message.event].safeParse(json);
  if (!result.success) {
    logger.error('assistant event failed validation', { event: message.event });
    throw new ApiError({ status: 200, code: 'INVALID_RESPONSE', messageKey: 'invalidResponse' });
  }
  return { type: message.event, data: result.data } as AssistantEvent;
}

export interface StreamOptions {
  readonly onEvent: (event: AssistantEvent) => void;
  readonly signal?: AbortSignal | undefined;
}

async function stream(path: string, body: unknown, options: StreamOptions): Promise<void> {
  await streamSse(path, {
    body,
    signal: options.signal,
    onMessage: (message) => {
      const event = parseAssistantEvent(message);
      if (event) options.onEvent(event);
    },
  });
}

/** `POST /chat/conversations/{id}/messages`: posts a message and streams the answer. */
export function sendMessage(
  conversationId: string,
  content: string,
  options: StreamOptions,
): Promise<void> {
  return stream(assistantPaths.messages(conversationId), { content }, options);
}

/**
 * `POST /chat/conversations/{id}/approvals/{approvalId}`: decides a pending approval once and
 * streams the outcome. Sends only the decision the contract requires; called only from the
 * approval card's buttons, never from typed text.
 */
export function decideApproval(
  conversationId: string,
  approvalId: string,
  decision: 'approve' | 'reject',
  options: StreamOptions,
): Promise<void> {
  return stream(assistantPaths.approval(conversationId, approvalId), { decision }, options);
}
