import { z } from 'zod';
import { logger } from '@/shared/lib/logger';
import { apiRequest } from '../client';
import { streamSse, type SseMessage } from '../sse';
import { handleUnauthorized } from '../unauthorized';

/**
 * ecommerce-ai chat API (`ecommerce-ai/docs/chat-contract.md`), behind the gateway at
 * `/api/ai/chat/...` (specs/006-assistant-approval contracts/assistant-api.md): create and read a
 * conversation, post a message and decide an approval, the last two as fetch-based SSE streams of
 * typed events. Listing and deleting conversations are not used, so they are not here.
 */
export const assistantPaths = {
  conversations: () => '/ai/chat/conversations',
  conversation: (id: string) => `/ai/chat/conversations/${encodeURIComponent(id)}`,
  messages: (id: string) => `/ai/chat/conversations/${encodeURIComponent(id)}/messages`,
  /**
   * Routed by the gateway once the ecommerce-infra PR `chore/gateway-ai-approval-route` is merged
   * (docs/api-assumptions.md A-01); mocked tests do not depend on it.
   */
  approval: (id: string, approvalId: string) =>
    `/ai/chat/conversations/${encodeURIComponent(id)}/approvals/${encodeURIComponent(approvalId)}`,
} as const;

const usageSchema = z.object({ inputTokens: z.number(), outputTokens: z.number() });

export const approvalRequiredSchema = z.object({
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

/** `201` of `POST /chat/conversations` (`ConversationResponse`). */
export const conversationSchema = z.object({
  id: z.string().min(1),
  title: z.string().nullable(),
  createdAt: z.string(),
  updatedAt: z.string(),
});
export type Conversation = z.infer<typeof conversationSchema>;

/**
 * One stored message of a conversation. `role` stays free text, so an unknown role reaches the
 * feature's fallback instead of failing the whole read.
 */
export const historyMessageSchema = z.object({
  id: z.string().min(1),
  role: z.string(),
  content: z.string(),
  createdAt: z.string(),
  finishReason: z.string().nullable(),
  promptVersion: z.string().nullable(),
  modelId: z.string().nullable(),
  usage: usageSchema.nullable(),
});
export type HistoryMessage = z.infer<typeof historyMessageSchema>;

/** `200` of `GET /chat/conversations/{id}`: messages oldest first and the pending approval. */
export const conversationDetailSchema = conversationSchema.extend({
  messages: z.array(historyMessageSchema).readonly(),
  pendingApproval: approvalRequiredSchema.nullable(),
});
export type ConversationDetail = z.infer<typeof conversationDetailSchema>;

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
 * (principle III); a known event with malformed or invalid data is skipped too (FR-038): it
 * returns `null` and logs only the event name, never its data.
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
    logger.warn('assistant event skipped', { event: message.event });
    return null;
  }
  return { type: message.event, data: result.data } as AssistantEvent;
}

export interface StreamOptions {
  readonly onEvent: (event: AssistantEvent) => void;
  readonly signal?: AbortSignal | undefined;
  /** Called once the stream opens, with its `X-Request-Id` (the reference of later failures). */
  readonly onOpen?: ((info: { requestId: string | undefined }) => void) | undefined;
}

/** Time allowed until a stream's response headers arrive (research R4). */
export const STREAM_OPEN_TIMEOUT_MS = 30_000;
/** Longest silence allowed in a stream; the service sends a keep-alive every 15 s (R4). */
export const STREAM_IDLE_TIMEOUT_MS = 45_000;

/** The terminal `error` code the service sends when an upstream refused the caller's token. */
const SESSION_EXPIRED_CODE = 'TOOL_FAILED';

async function stream(path: string, body: unknown, options: StreamOptions): Promise<void> {
  await streamSse(path, {
    body,
    signal: options.signal,
    onOpen: options.onOpen,
    timeoutMs: STREAM_OPEN_TIMEOUT_MS,
    idleTimeoutMs: STREAM_IDLE_TIMEOUT_MS,
    onMessage: (message) => {
      const event = parseAssistantEvent(message);
      if (!event) return;
      options.onEvent(event);
      // "Your session has expired" (A-26): the central handler is the only place a session ends.
      if (event.type === 'error' && event.data.code === SESSION_EXPIRED_CODE) handleUnauthorized();
    },
  });
}

/** `POST /chat/conversations` with `{}` (no title). A mutation: never retried. */
export function createConversation(
  options: { readonly signal?: AbortSignal | undefined } = {},
): Promise<Conversation> {
  return apiRequest(assistantPaths.conversations(), {
    method: 'POST',
    body: {},
    schema: conversationSchema,
    signal: options.signal,
    sendRequestId: true,
  });
}

/**
 * `GET /chat/conversations/{id}`: the history and the pending approval. A safe read with the
 * default timeout and bounded retries; `404 NOT_FOUND` for an unknown or another person's id.
 */
export function getConversation(
  id: string,
  options: { readonly signal?: AbortSignal | undefined } = {},
): Promise<ConversationDetail> {
  return apiRequest(assistantPaths.conversation(id), {
    schema: conversationDetailSchema,
    signal: options.signal,
    sendRequestId: true,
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
