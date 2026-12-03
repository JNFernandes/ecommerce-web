import type { Page } from '@playwright/test';
import { ORDER_IDS } from './orders';

/**
 * The ecommerce-ai chat API mocked with `page.route`, shaped like
 * `ecommerce-ai/docs/chat-contract.md` (specs/006-assistant-approval contracts/assistant-api.md).
 * Each stream is answered whole, as complete SSE bodies. Every id and text is obviously fake.
 */

export const ASSISTANT_REQUEST_ID = 'req-fake-e2e-assistant-1';
export const CONVERSATION_ID = '00000000-0000-4000-8000-000000000101';
export const APPROVAL_ID = '00000000-0000-4000-8000-000000000201';

const MESSAGE_ID = '00000000-0000-4000-8000-000000000401';
const FOLLOW_UP_ID = '00000000-0000-4000-8000-000000000402';

export const GROUNDED_TEXT = 'Fake answer: your last order is **pending**.';
export const ORIGINAL_TEXT = 'Fake original text that broke a rule.';
export const REPLACEMENT_TEXT = 'Fake replacement text.';

type Frame = readonly [event: string, data: unknown];

function sse(frames: readonly Frame[]): string {
  return frames
    .map(
      ([event, data], i) =>
        `id: ${String(i + 1)}\nevent: ${event}\ndata: ${JSON.stringify(data)}\n\n`,
    )
    .join(': keep-alive\n\n');
}

const start = (messageId = MESSAGE_ID): Frame => [
  'message.start',
  { conversationId: CONVERSATION_ID, messageId },
];
const end = (finishReason: string, messageId = MESSAGE_ID): Frame => [
  'message.end',
  {
    messageId,
    finishReason,
    promptVersion: 'fake-prompt-v1',
    modelId: 'fake-model',
    usage: { inputTokens: 10, outputTokens: 5 },
    violations: finishReason === 'replaced' ? ['fake_rule'] : [],
  },
];
const tokens = (text: string): Frame[] =>
  text.split(/(?<= )/).map((part): Frame => ['token', { text: part }]);

/** The `approval.required` data for the fake pending order. */
export function approvalRequest(expiresAt: string) {
  return {
    approvalId: APPROVAL_ID,
    action: 'cancel_order',
    orderId: ORDER_IDS.pending,
    summary: { status: 'PENDING', totalAmount: 39.98, currency: 'EUR' },
    expiresAt,
  };
}

/** What the next `POST …/messages` streams. */
export type ReplyScenario =
  | { readonly kind: 'grounded' }
  | { readonly kind: 'approval'; readonly expiresAt: string }
  | { readonly kind: 'replaced' }
  | { readonly kind: 'budgetExceeded' }
  | { readonly kind: 'hang' };

/** The documented decision outcomes the mock can answer. */
export type DecisionOutcome = 'cancelled' | 'rejected' | 'not_cancellable' | 'failed';

function replyFrames(reply: ReplyScenario): Frame[] {
  switch (reply.kind) {
    case 'grounded':
      return [
        start(),
        ['tool.call', { callId: 'toolu_fake_1', name: 'list_my_orders', arguments: {} }],
        [
          'tool.result',
          { callId: 'toolu_fake_1', name: 'list_my_orders', ok: true, summary: 'Fake summary' },
        ],
        ...tokens(GROUNDED_TEXT),
        end('completed'),
      ];
    case 'approval':
      return [
        start(),
        ['tool.call', { callId: 'toolu_fake_cancel', name: 'cancel_order', arguments: {} }],
        ...tokens('Fake: I can cancel it once you approve.'),
        ['approval.required', approvalRequest(reply.expiresAt)],
        end('awaiting_approval'),
      ];
    case 'replaced':
      return [
        start(),
        ...tokens(ORIGINAL_TEXT),
        ['message.replaced', { messageId: MESSAGE_ID, text: REPLACEMENT_TEXT }],
        end('replaced'),
      ];
    case 'budgetExceeded':
      return [
        start(),
        ['error', { code: 'BUDGET_EXCEEDED', message: 'Fake service message.', scope: 'global' }],
      ];
    case 'hang':
      return [];
  }
}

function decisionFrames(outcome: DecisionOutcome, decision: string): Frame[] {
  return [
    start(FOLLOW_UP_ID),
    ['approval.resolved', { approvalId: APPROVAL_ID, decision, outcome }],
    [
      'tool.result',
      {
        callId: 'toolu_fake_cancel',
        name: 'cancel_order',
        ok: outcome === 'cancelled' || outcome === 'rejected',
        summary: 'Fake summary',
      },
    ],
    ...tokens('Fake follow-up answer.'),
    end('completed', FOLLOW_UP_ID),
  ];
}

export interface RecordedChatRequest {
  readonly method: string;
  readonly url: string;
  readonly body: string | null;
}

export interface AssistantMockOptions {
  /** Answers of the next messages, in order; a grounded answer once they run out. */
  readonly replies?: readonly ReplyScenario[];
  /** Called when "approve" lands with the `cancelled` outcome (flip the orders mock). */
  readonly onCancelled?: () => void;
}

/**
 * Answers create (`201`), read, post a message and decide. A decision answers `approval.resolved`
 * with `cancelled` for "approve" and `rejected` for "reject", once; a second decision is `409
 * APPROVAL_ALREADY_DECIDED`. Every chat request is recorded with its URL and raw body.
 */
export async function mockAssistant(
  page: Page,
  { replies = [], onCancelled }: AssistantMockOptions = {},
) {
  const requests: RecordedChatRequest[] = [];
  const queue = [...replies];
  let pendingApproval: ReturnType<typeof approvalRequest> | null = null;
  let decided = false;
  const messages: unknown[] = [];

  const stream = (frames: readonly Frame[]) => ({
    status: 200,
    headers: {
      'content-type': 'text/event-stream',
      'cache-control': 'no-cache',
      'x-request-id': ASSISTANT_REQUEST_ID,
    },
    body: sse(frames),
  });

  await page.route('**/api/ai/chat/**', async (route) => {
    const request = route.request();
    const url = new URL(request.url());
    const path = url.pathname;
    requests.push({ method: request.method(), url: request.url(), body: request.postData() });

    if (request.method() === 'POST' && path === '/api/ai/chat/conversations') {
      return route.fulfill({
        status: 201,
        headers: { 'x-request-id': ASSISTANT_REQUEST_ID },
        json: {
          id: CONVERSATION_ID,
          title: null,
          createdAt: '2026-12-03T10:00:00.000Z',
          updatedAt: '2026-12-03T10:00:00.000Z',
        },
      });
    }
    if (request.method() === 'GET' && path === `/api/ai/chat/conversations/${CONVERSATION_ID}`) {
      return route.fulfill({
        json: {
          id: CONVERSATION_ID,
          title: null,
          createdAt: '2026-12-03T10:00:00.000Z',
          updatedAt: '2026-12-03T10:00:00.000Z',
          messages,
          pendingApproval,
        },
      });
    }
    if (request.method() === 'POST' && path.endsWith('/messages')) {
      if (pendingApproval !== null) {
        return route.fulfill({
          status: 409,
          json: { code: 'APPROVAL_PENDING', message: 'Fake refusal message.' },
        });
      }
      const reply = queue.shift() ?? { kind: 'grounded' };
      if (reply.kind === 'hang') return; // Never answered: the answer stays "in progress".
      if (reply.kind === 'approval') pendingApproval = approvalRequest(reply.expiresAt);
      return route.fulfill(stream(replyFrames(reply)));
    }
    if (request.method() === 'POST' && path.endsWith(`/approvals/${APPROVAL_ID}`)) {
      if (decided) {
        return route.fulfill({
          status: 409,
          json: { code: 'APPROVAL_ALREADY_DECIDED', message: 'Fake refusal message.' },
        });
      }
      decided = true;
      pendingApproval = null;
      const { decision } = request.postDataJSON() as { decision: string };
      const outcome: DecisionOutcome = decision === 'approve' ? 'cancelled' : 'rejected';
      if (outcome === 'cancelled') onCancelled?.();
      return route.fulfill(stream(decisionFrames(outcome, decision)));
    }
    return route.fulfill({
      status: 404,
      json: { code: 'NOT_FOUND', message: 'Fake refusal message.' },
    });
  });

  return {
    requests,
    /** The decision requests sent. */
    decisions: () => requests.filter((r) => r.url.includes('/approvals/')),
    /** The message requests sent. */
    messageRequests: () => requests.filter((r) => r.url.endsWith('/messages')),
  };
}
