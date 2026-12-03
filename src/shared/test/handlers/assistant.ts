import { http, HttpResponse, type HttpHandler } from 'msw';

/**
 * MSW handlers for the ecommerce-ai chat API behind the gateway (`/api/ai/chat/...`), shaped
 * exactly like `ecommerce-ai/docs/chat-contract.md` (specs/006-assistant-approval
 * contracts/assistant-api.md). Every text is obviously fake and every id is a fake UUID.
 *
 * - `frames.*` build one SSE event each, `sseResponse(frames, options)` streams them.
 * - The scenario builders (`groundedAnswer`, `approvalRequired`, `decisionStream`, …) return the
 *   frames of a whole documented stream; `refusal(...)` is an error answered before the stream.
 * - `chatStore()` is a stateful fake service: register `store.handlers` with `server.use`, script
 *   the next answers with `nextReply` / `nextDecision` / `nextRead` / `nextCreate`, and read
 *   `store.requests` to prove what was sent.
 */

export const assistantUrls = {
  conversations: '*/api/ai/chat/conversations',
  conversation: '*/api/ai/chat/conversations/:id',
  messages: '*/api/ai/chat/conversations/:id/messages',
  approval: '*/api/ai/chat/conversations/:id/approvals/:approvalId',
} as const;

/** The `X-Request-Id` every fake chat response carries. */
export const ASSISTANT_REQUEST_ID = 'req-fake-assistant-1';

function fakeUuid(n: number): string {
  return `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
}

/** The fake UUID of conversation `n`. */
export const conversationId = (n: number): string => fakeUuid(100 + n);
/** The fake UUID of approval `n`. */
export const approvalId = (n: number): string => fakeUuid(200 + n);
/** The fake UUID of order `n` proposed for cancellation. */
export const assistantOrderId = (n: number): string => fakeUuid(300 + n);
/** The fake UUID of assistant or user message `n`. */
export const messageId = (n: number): string => fakeUuid(400 + n);

/** One SSE frame: a named event with raw `data`, or a comment line (a keep-alive). */
export type SseFrame =
  | { readonly kind: 'event'; readonly event: string; readonly data: string }
  | { readonly kind: 'comment'; readonly text: string };

const event = (name: string, data: unknown): SseFrame => ({
  kind: 'event',
  event: name,
  data: JSON.stringify(data),
});

/** The fields of an `approval.required` event, each with a fake default. */
export interface ApprovalRequestInit {
  readonly approvalId?: string;
  readonly action?: string;
  readonly orderId?: string;
  readonly status?: string;
  readonly totalAmount?: number | null;
  readonly currency?: string | null;
  readonly expiresAt?: string;
}

/** The `approval.required` data (also `pendingApproval` of a read). */
export function approvalRequest(init: ApprovalRequestInit = {}) {
  return {
    approvalId: init.approvalId ?? approvalId(1),
    action: init.action ?? 'cancel_order',
    orderId: init.orderId ?? assistantOrderId(1),
    summary: {
      status: init.status ?? 'PENDING',
      totalAmount: init.totalAmount === undefined ? 59.9 : init.totalAmount,
      currency: init.currency ?? null,
    },
    expiresAt: init.expiresAt ?? '2026-12-03T10:12:00.000Z',
  };
}

/** One frame per documented event, plus the frames the client must survive. */
export const frames = {
  messageStart: (message: string = messageId(1), conversation: string = conversationId(1)) =>
    event('message.start', { conversationId: conversation, messageId: message }),
  token: (text: string) => event('token', { text }),
  toolCall: (name: string, callId = 'toolu_fake_01', args: unknown = {}) =>
    event('tool.call', { callId, name, arguments: args }),
  toolResult: (name: string, ok = true, callId = 'toolu_fake_01', summary = 'Fake summary') =>
    event('tool.result', { callId, name, ok, summary }),
  messageReplaced: (text: string, message: string = messageId(1)) =>
    event('message.replaced', { messageId: message, text }),
  messageEnd: (finishReason = 'completed', message: string = messageId(1)) =>
    event('message.end', {
      messageId: message,
      finishReason,
      promptVersion: 'fake-prompt-v1',
      modelId: 'fake-model',
      usage: { inputTokens: 10, outputTokens: 5 },
      violations: finishReason === 'replaced' ? ['fake_rule'] : [],
    }),
  errorEvent: (code: string, scope?: 'user' | 'global') =>
    event('error', { code, message: 'Fake service message.', ...(scope ? { scope } : {}) }),
  approvalRequired: (init: ApprovalRequestInit = {}) =>
    event('approval.required', approvalRequest(init)),
  approvalResolved: (outcome: string, id: string = approvalId(1), decision = 'approve') =>
    event('approval.resolved', { approvalId: id, decision, outcome }),
  unknownEvent: () => event('fake.future.event', { anything: true }),
  keepAliveComment: (): SseFrame => ({ kind: 'comment', text: 'keep-alive' }),
  malformedFrame: (): SseFrame => ({ kind: 'event', event: 'token', data: '{not json' }),
} as const;

/** How `sseResponse` cuts the stream into chunks. */
export interface SseOptions {
  /** `frame` (default): one chunk per frame; `byte`: one byte per chunk; `whole`: one chunk. */
  readonly split?: 'frame' | 'byte' | 'whole';
  /** Adds a `: keep-alive` comment before every frame. */
  readonly keepAlive?: boolean;
}

/** The wire text of `list`, numbering events `id: 1, 2, …` like the service. */
export function serializeFrames(list: readonly SseFrame[]): string[] {
  let id = 0;
  return list.map((frame) => {
    if (frame.kind === 'comment') return `: ${frame.text}\n\n`;
    id += 1;
    return `id: ${String(id)}\nevent: ${frame.event}\ndata: ${frame.data}\n\n`;
  });
}

function chunksOf(list: readonly SseFrame[], options: SseOptions): Uint8Array[] {
  const withKeepAlive = options.keepAlive
    ? list.flatMap((frame) => [frames.keepAliveComment(), frame])
    : list;
  const texts = serializeFrames(withKeepAlive);
  const encoder = new TextEncoder();
  switch (options.split ?? 'frame') {
    case 'whole':
      return [encoder.encode(texts.join(''))];
    case 'byte':
      return [...encoder.encode(texts.join(''))].map((byte) => Uint8Array.of(byte));
    default:
      return texts.map((text) => encoder.encode(text));
  }
}

const streamHeaders = {
  'Content-Type': 'text/event-stream',
  'Cache-Control': 'no-cache',
  'X-Request-Id': ASSISTANT_REQUEST_ID,
};

/** A `200 text/event-stream` response that streams `list` and closes. */
export function sseResponse(list: readonly SseFrame[], options: SseOptions = {}): Response {
  const chunks = chunksOf(list, options);
  const body = new ReadableStream<Uint8Array>({
    start(controller) {
      for (const chunk of chunks) controller.enqueue(chunk);
      controller.close();
    },
  });
  return new HttpResponse(body, { headers: streamHeaders });
}

/**
 * A stream the test drives: `push` sends frames, `close` ends it, and it stays open otherwise, so
 * the client sees an answer in progress. Aborting the request errors the stream.
 */
export interface LiveStream {
  readonly kind: 'live';
  push(...list: SseFrame[]): void;
  close(): void;
  /** True once the client aborted the request. */
  readonly aborted: () => boolean;
  /** Used by the store: the response for one request. */
  readonly respond: (signal: AbortSignal) => Response;
}

export function liveStream(): LiveStream {
  let controller: ReadableStreamDefaultController<Uint8Array> | null = null;
  const queued: SseFrame[] = [];
  let closed = false;
  let aborted = false;
  let id = 0;
  const encoder = new TextEncoder();
  const write = (frame: SseFrame) => {
    if (frame.kind === 'event') id += 1;
    const text =
      frame.kind === 'comment'
        ? `: ${frame.text}\n\n`
        : `id: ${String(id)}\nevent: ${frame.event}\ndata: ${frame.data}\n\n`;
    controller?.enqueue(encoder.encode(text));
  };
  return {
    kind: 'live',
    push(...list) {
      if (controller === null) queued.push(...list);
      else for (const frame of list) write(frame);
    },
    close() {
      closed = true;
      if (controller !== null && !aborted) controller.close();
    },
    aborted: () => aborted,
    respond(signal) {
      const body = new ReadableStream<Uint8Array>({
        start(c) {
          controller = c;
          for (const frame of queued.splice(0)) write(frame);
          if (closed) c.close();
          signal.addEventListener('abort', () => {
            aborted = true;
            try {
              c.error(new DOMException('Aborted', 'AbortError'));
            } catch {
              // Already closed: nothing left to stop.
            }
          });
        },
      });
      return new HttpResponse(body, { headers: streamHeaders });
    },
  };
}

function words(text: string): SseFrame[] {
  return text.split(/(?<= )/).map((part) => frames.token(part));
}

/** A documented grounded answer: start, one call and result per tool, the text, end. */
export function groundedAnswer(
  text = 'Fake answer: your last order is SHIPPED.',
  tools: readonly string[] = ['list_my_orders'],
): SseFrame[] {
  return [
    frames.messageStart(),
    ...tools.flatMap((name, i) => {
      const callId = `toolu_fake_${String(i + 1)}`;
      return [frames.toolCall(name, callId), frames.toolResult(name, true, callId)];
    }),
    ...words(text),
    frames.messageEnd('completed'),
  ];
}

/** A proposed cancellation: the run pauses on `approval.required` (`awaiting_approval`). */
export function approvalRequired(
  init: ApprovalRequestInit = {},
  text = 'Fake: I can cancel it once you approve.',
): SseFrame[] {
  return [
    frames.messageStart(),
    frames.toolCall('cancel_order', 'toolu_fake_cancel'),
    ...words(text),
    frames.approvalRequired(init),
    frames.messageEnd('awaiting_approval'),
  ];
}

/** The tool result `ok` of each documented outcome. */
const OUTCOME_OK: Readonly<Record<string, boolean>> = { cancelled: true, rejected: true };

/** A decision stream: starts with `approval.resolved`, then the follow-up answer. */
export function decisionStream(
  outcome: string,
  options: { approvalId?: string; decision?: string; text?: string } = {},
): SseFrame[] {
  const message = messageId(2);
  return [
    frames.messageStart(message),
    frames.approvalResolved(
      outcome,
      options.approvalId ?? approvalId(1),
      options.decision ?? (outcome === 'rejected' ? 'reject' : 'approve'),
    ),
    frames.toolResult('cancel_order', OUTCOME_OK[outcome] ?? false, 'toolu_fake_cancel'),
    ...words(options.text ?? 'Fake follow-up answer.'),
    frames.messageEnd('completed', message),
  ];
}

/** An answer streamed in full and then replaced by the gatekeeper. */
export function replacedAnswer(
  original = 'Fake original text that broke a rule.',
  replacement = 'Fake replacement text.',
): SseFrame[] {
  return [
    frames.messageStart(),
    ...words(original),
    frames.messageReplaced(replacement),
    frames.messageEnd('replaced'),
  ];
}

/** A failed answer: the terminal `error` event replaces `message.end`. */
export function failedAnswer(code: string, scope?: 'user' | 'global'): SseFrame[] {
  return [frames.messageStart(), frames.errorEvent(code, scope)];
}

/** A stream that closes after some text with neither `message.end` nor `error`. */
export function cutStream(text = 'Fake partial answer'): SseFrame[] {
  return [frames.messageStart(), ...words(text)];
}

/** An error answered before the stream: `{ code, message }`, optional `Retry-After`. */
export function refusal(status: number, code: string, retryAfter?: number): Response {
  const headers: Record<string, string> = { 'X-Request-Id': ASSISTANT_REQUEST_ID };
  if (retryAfter !== undefined) headers['Retry-After'] = String(retryAfter);
  const body: Record<string, string> = { code, message: 'Fake refusal message.' };
  if (code === 'RATE_LIMITED') body.scope = 'user';
  return HttpResponse.json(body, { status, headers });
}

/** What a scripted answer is: frames to stream, a ready response, or a live stream. */
export type Reply =
  | readonly SseFrame[]
  | { readonly frames: readonly SseFrame[]; readonly options: SseOptions }
  | Response
  | LiveStream;

export interface ChatRequest {
  readonly method: string;
  readonly path: string;
  readonly headers: Headers;
  readonly body: unknown;
}

export interface StoredMessage {
  readonly id: string;
  readonly role: string;
  readonly content: string;
  readonly createdAt: string;
  readonly finishReason: string | null;
  readonly promptVersion: string | null;
  readonly modelId: string | null;
  readonly usage: { inputTokens: number; outputTokens: number } | null;
}

export interface StoredConversation {
  readonly id: string;
  readonly title: string | null;
  readonly createdAt: string;
  updatedAt: string;
  readonly messages: StoredMessage[];
  pendingApproval: ReturnType<typeof approvalRequest> | null;
}

export interface ChatStore {
  readonly handlers: HttpHandler[];
  /** Every chat request received, in order. */
  readonly requests: ChatRequest[];
  readonly conversations: Map<string, StoredConversation>;
  /** Approval ids already decided. */
  readonly decided: Set<string>;
  /** Adds a conversation (fresh fake id unless given) and returns it. */
  addConversation(init?: Partial<StoredConversation>): StoredConversation;
  /** Answers the next `POST /messages` with `reply` (queued, used once each). */
  nextReply(reply: Reply): void;
  /** Answers the next decision with `reply` (queued, used once each). */
  nextDecision(reply: Reply): void;
  /** Answers the next `GET /conversations/{id}` with `response` (queued, used once each). */
  nextRead(response: Response): void;
  /** Answers the next `POST /conversations` with `response` (queued, used once each). */
  nextCreate(response: Response): void;
  /** The requests sent to `path` suffix (e.g. `/messages`). */
  requestsTo(suffix: string, method?: string): ChatRequest[];
}

const NOW = '2026-12-03T10:00:00.000Z';

function isLive(reply: Reply): reply is LiveStream {
  return !(reply instanceof Response) && 'kind' in reply;
}

function toResponse(reply: Reply, signal: AbortSignal): Response {
  if (reply instanceof Response) return reply;
  if (isLive(reply)) return reply.respond(signal);
  if ('frames' in reply) return sseResponse(reply.frames, reply.options);
  return sseResponse(reply);
}

function framesOf(reply: Reply): readonly SseFrame[] | null {
  if (reply instanceof Response || isLive(reply)) return null;
  return 'frames' in reply ? reply.frames : reply;
}

interface StreamSummary {
  text: string;
  finishReason: string | null;
  failed: boolean;
  approval: ReturnType<typeof approvalRequest> | null;
}

function summarize(list: readonly SseFrame[]): StreamSummary {
  const summary: StreamSummary = { text: '', finishReason: null, failed: false, approval: null };
  for (const frame of list) {
    if (frame.kind !== 'event') continue;
    let data: Record<string, unknown>;
    try {
      data = JSON.parse(frame.data) as Record<string, unknown>;
    } catch {
      continue; // A malformed frame is skipped, as the client skips it.
    }
    if (frame.event === 'token' && typeof data.text === 'string') summary.text += data.text;
    if (frame.event === 'message.replaced' && typeof data.text === 'string') {
      summary.text = data.text;
    }
    if (frame.event === 'message.end' && typeof data.finishReason === 'string') {
      summary.finishReason = data.finishReason;
    }
    if (frame.event === 'error') summary.failed = true;
    if (frame.event === 'approval.required') {
      summary.approval = data as unknown as ReturnType<typeof approvalRequest>;
    }
  }
  return summary;
}

/**
 * A stateful fake chat service: create (`201`), read (`200` / `404 NOT_FOUND`), post a message
 * (`404`, `409 APPROVAL_PENDING`, or a stream: a grounded answer unless scripted) and decide
 * (`404`, `409 APPROVAL_ALREADY_DECIDED`, or a decision stream for the decision unless scripted).
 * A finished scripted stream is stored like the service stores it.
 */
export function chatStore(): ChatStore {
  const requests: ChatRequest[] = [];
  const conversations = new Map<string, StoredConversation>();
  const decided = new Set<string>();
  const replies: Reply[] = [];
  const decisions: Reply[] = [];
  const reads: Response[] = [];
  const creates: Response[] = [];
  let conversationSeq = 0;
  let messageSeq = 0;

  const nextMessageId = () => {
    messageSeq += 1;
    return messageId(50 + messageSeq);
  };

  const record = async (request: Request) => {
    let body: unknown;
    try {
      body = await request.clone().json();
    } catch {
      body = undefined; // A request without a JSON body is recorded with no body.
    }
    requests.push({
      method: request.method,
      path: new URL(request.url).pathname,
      headers: request.headers,
      body,
    });
    return body;
  };

  const notFound = () => refusal(404, 'NOT_FOUND');

  const addConversation = (init: Partial<StoredConversation> = {}): StoredConversation => {
    conversationSeq += 1;
    const conversation: StoredConversation = {
      id: init.id ?? conversationId(conversationSeq),
      title: init.title ?? null,
      createdAt: init.createdAt ?? NOW,
      updatedAt: init.updatedAt ?? NOW,
      messages: init.messages ?? [],
      pendingApproval: init.pendingApproval ?? null,
    };
    conversations.set(conversation.id, conversation);
    return conversation;
  };

  const store = (conversation: StoredConversation, list: readonly SseFrame[] | null) => {
    if (list === null) return;
    const summary = summarize(list);
    if (summary.failed) return;
    conversation.messages.push({
      id: nextMessageId(),
      role: 'assistant',
      content: summary.text,
      createdAt: NOW,
      finishReason: summary.finishReason,
      promptVersion: 'fake-prompt-v1',
      modelId: 'fake-model',
      usage: { inputTokens: 10, outputTokens: 5 },
    });
    if (summary.approval) conversation.pendingApproval = summary.approval;
  };

  const detail = (conversation: StoredConversation) => ({
    id: conversation.id,
    title: conversation.title,
    createdAt: conversation.createdAt,
    updatedAt: conversation.updatedAt,
    messages: conversation.messages,
    pendingApproval: conversation.pendingApproval,
  });

  const handlers: HttpHandler[] = [
    http.post(assistantUrls.conversations, async ({ request }) => {
      await record(request);
      const scripted = creates.shift();
      if (scripted) return scripted;
      const conversation = addConversation();
      return HttpResponse.json(
        {
          id: conversation.id,
          title: conversation.title,
          createdAt: conversation.createdAt,
          updatedAt: conversation.updatedAt,
        },
        { status: 201, headers: { 'X-Request-Id': ASSISTANT_REQUEST_ID } },
      );
    }),
    http.get(assistantUrls.conversation, async ({ request, params }) => {
      await record(request);
      const scripted = reads.shift();
      if (scripted) return scripted;
      const conversation = conversations.get(String(params.id));
      return conversation ? HttpResponse.json(detail(conversation)) : notFound();
    }),
    http.post(assistantUrls.messages, async ({ request, params }) => {
      const body = await record(request);
      const conversation = conversations.get(String(params.id));
      const scripted = replies.shift();
      if (scripted instanceof Response) return scripted;
      if (!conversation) return notFound();
      if (conversation.pendingApproval) return refusal(409, 'APPROVAL_PENDING');
      const content =
        typeof body === 'object' && body !== null && 'content' in body ? String(body.content) : '';
      conversation.messages.push({
        id: nextMessageId(),
        role: 'user',
        content,
        createdAt: NOW,
        finishReason: null,
        promptVersion: null,
        modelId: null,
        usage: null,
      });
      const reply = scripted ?? groundedAnswer();
      store(conversation, framesOf(reply));
      return toResponse(reply, request.signal);
    }),
    http.post(assistantUrls.approval, async ({ request, params }) => {
      const body = await record(request);
      const id = String(params.approvalId);
      const conversation = conversations.get(String(params.id));
      const scripted = decisions.shift();
      if (scripted instanceof Response) return scripted;
      if (!conversation) return notFound();
      if (decided.has(id) || conversation.pendingApproval?.approvalId !== id) {
        return refusal(409, 'APPROVAL_ALREADY_DECIDED');
      }
      decided.add(id);
      conversation.pendingApproval = null;
      const decision =
        typeof body === 'object' && body !== null && 'decision' in body
          ? String(body.decision)
          : '';
      const reply =
        scripted ??
        decisionStream(decision === 'approve' ? 'cancelled' : 'rejected', {
          approvalId: id,
          decision,
        });
      store(conversation, framesOf(reply));
      return toResponse(reply, request.signal);
    }),
  ];

  return {
    handlers,
    requests,
    conversations,
    decided,
    addConversation,
    nextReply: (reply) => {
      replies.push(reply);
    },
    nextDecision: (reply) => {
      decisions.push(reply);
    },
    nextRead: (response) => {
      reads.push(response);
    },
    nextCreate: (response) => {
      creates.push(response);
    },
    requestsTo: (suffix, method) =>
      requests.filter(
        (r) => r.path.endsWith(suffix) && (method === undefined || r.method === method),
      ),
  };
}
