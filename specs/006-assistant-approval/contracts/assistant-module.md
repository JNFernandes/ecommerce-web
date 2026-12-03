# Contract: module surfaces for US-06

The import direction is app → features → shared. `features/assistant` imports only `shared/*`.

## shared

### `shared/api/sse.ts` (change)

```ts
interface SseRequest {
  /* … */ readonly onOpen?: (info: { requestId: string | undefined }) => void;
}
```

`onOpen` is called once after the response headers are validated as `text/event-stream`.

### `shared/api/services/assistant.ts` (change)

```ts
export const conversationSchema;            // zod: Conversation
export const conversationDetailSchema;      // zod: ConversationDetail (messages, pendingApproval)
export type Conversation, ConversationDetail, HistoryMessage, ApprovalRequired /* exists */;

/** POST /chat/conversations with `{}`. Never retried. */
export function createConversation(options?: { signal?: AbortSignal }): Promise<Conversation>;
/** GET /chat/conversations/{id}. Safe read: bounded retries. */
export function getConversation(id: string, options?: { signal?: AbortSignal }): Promise<ConversationDetail>;

export interface StreamOptions {
  onEvent(event: AssistantEvent): void;
  signal?: AbortSignal;
  onOpen?: (info: { requestId: string | undefined }) => void;   // new
}
export function sendMessage(id, content, options): Promise<void>;          // unchanged signature
export function decideApproval(id, approvalId, decision, options): Promise<void>; // unchanged

/** Changed: invalid data → null + logger.warn({ event }) instead of throwing (FR-038). */
export function parseAssistantEvent(message: SseMessage): AssistantEvent | null;
```

Inside `stream()`: an `error` event with `code === 'TOOL_FAILED'` calls `handleUnauthorized()`
after delivering the event.

### `shared/api/services/notifications.ts` (change)

```ts
/** Root of every notifications query key, so other features can invalidate without importing it. */
export const NOTIFICATIONS_QUERY_ROOT = ['notifications'] as const;
```

`features/notifications/notificationsKeys` is rebuilt on it, with the same key values.

### `shared/store/assistant.ts` (new)

```ts
/** The open conversation's id: in memory only, never persisted (FR-032, ADR 0001). */
export const useAssistantStore: UseBoundStore<{
  conversationId: string | null;
  openConversation(id: string): void;
  closeConversation(): void;
}>;
export function resetAssistantConversation(): void; // used by sessionWiring
```

### `shared/store/ui.ts` (change)

`assistantOpen` and `setAssistantOpen` are removed (the placeholder dialog is gone).

### `shared/ui/ApprovalCard.tsx` (change, research R8)

```ts
export type ApprovalPhase = 'waiting' | 'sending' | 'checking' | 'failed' | 'closed';
export interface ApprovalOutcome {
  tone: 'done' | 'neutral' | 'warning';
  text: string;
}

export interface ApprovalCardProps {
  title: string;
  summary: readonly ApprovalSummaryItem[];
  expiresAt: string;
  approveLabel: string;
  declineLabel: string;
  /** Omit to show only the decline button (unknown action). */
  onApprove?: () => void;
  onDecline: () => void;
  onExpire: () => void; // called once when the countdown reaches 0
  phase: ApprovalPhase;
  outcome?: ApprovalOutcome;
  error?: { text: string; reference?: string; retryLabel?: string; onRetry?: () => void };
  /** Receives the outcome line, focusable with tabIndex -1 (FR-022). */
  outcomeRef?: Ref<HTMLParagraphElement>;
  /** Clock source for tests; defaults to `useNow(1000)`. */
  now?: number;
  className?: string;
}
```

Behaviour: buttons are enabled only in `waiting`, behind an internal one-click latch. There is a
countdown "Time left m:ss" (`aria-hidden`), with "Expires at hh:mm" for assistive technology and
a polite "One minute left to decide." at 60 s. `checking` shows "Checking what happened…". The
built-in expired outcome reads "Not approved. Nothing was changed.". Below `sm` the buttons stack
full width. The tone `failed` is renamed `warning` (amber, alert icon).

### `shared/ui/AppHeader.tsx` (change)

`HeaderAccount.assistantOpen` / `onAssistantClick` are replaced by `assistantHref: string`. It
renders a link labelled "Ask assistant" (icon + visible word from `sm`, accessible name always
"Ask assistant"), with `aria-current="page"` when it is the current route. It is 44×44 px.

### `shared/ui/icons.tsx` (change)

Adds `SparkIcon` (assistant), `StopIcon` and `SendIcon`, decorative and `aria-hidden`.

### `shared/lib/time.ts` (change)

```ts
/** "9:41" for 581 000 ms; "0:00" at or below zero. */
export function formatCountdown(ms: number): string;
```

## feature `assistant`

```text
features/assistant/
├── index.ts                 # (empty surface: nothing outside the route needs the feature)
├── pages.ts                 # export { AssistantPage }
├── assistantKeys.ts         # { all: ['assistant'], conversation: (id) => ['assistant','conversation',id] }
├── AssistantPage.tsx        # layout: heading, conversation column, side column; four states
├── hooks/
│   ├── useAssistantChat.ts  # the view model (below)
│   └── useConversation.ts   # query on assistantKeys.conversation
├── components/
│   ├── ConversationView.tsx # <ol> of turns, history + live
│   ├── UserMessage.tsx      # right-aligned ink bubble
│   ├── AssistantMessage.tsx # "Assistant" label, chips, AssistantText, status markers, failure
│   ├── AssistantText.tsx    # renders the allowlist AST (no innerHTML)
│   ├── ToolChip.tsx
│   ├── CancelOrderApproval.tsx  # maps ApprovalState → ApprovalCard props
│   ├── Composer.tsx         # labelled textarea, counter, Send/Stop, note under it
│   ├── Starters.tsx         # three starter buttons
│   ├── CapabilitiesPanel.tsx    # "What it can do"
│   ├── AssistantFailureAlert.tsx
│   ├── TypingIndicator.tsx
│   └── NewConversationDialog.tsx
└── lib/
    ├── turn.ts              # applyEvent, finishTurn, historyToTurns (pure)
    ├── markdown.ts          # parse → AST (allowlist)
    ├── tools.ts             # toolLabel
    ├── failure.ts           # toFailure(ApiError | errorEvent), formatRetryAfter
    ├── outcome.ts           # outcomeFor(resolved | refusal | reconcile)
    └── copy.ts              # all user-facing strings
```

### `useAssistantChat()` (view model)

```ts
interface AssistantChat {
  view: 'loading' | 'notFound' | 'readError' | 'empty' | 'conversation';
  turns: readonly Turn[]; // history + live, in order
  streaming: boolean;
  showTyping: boolean; // after 300 ms with no text yet
  approvalOpen: boolean; // a card in waiting | sending | checking
  composerNote: 'useCard' | null;
  pendingFailure: AssistantFailure | null; // a pre-stream refusal shown above the composer
  announcement: string; // live-region text, set once per finished turn
  send(text: string): Promise<'sent' | 'blocked' | 'refused'>;
  stop(): void;
  decide(approvalId: string, decision: 'approve' | 'reject'): void;
  retryDecision(approvalId: string): void;
  expire(approvalId: string): void;
  tryAgain(): void; // per R11
  newConversation(): void; // caller asks for confirmation while streaming
  reloadConversation(): void; // readError retry
  outcomeRef: RefObject<HTMLParagraphElement | null>;
  composerRef: RefObject<HTMLTextAreaElement | null>;
}
```

It owns the `AbortController` of the current stream (aborted on unmount, Stop, New conversation
and session end via `streamSse`), the decision latch, query invalidation (`ORDERS_QUERY_ROOT`,
`NOTIFICATIONS_QUERY_ROOT`) and the resync.

## app

- `routes.tsx`: the `assistant` route (lazy, inside `RequireSession`).
- `AppLayout.tsx`: passes `assistantHref: '/assistant'`. The placeholder `Dialog` and the
  `useUiStore` assistant fields are removed.
- `sessionWiring.ts`: `resetAssistantConversation()` on session start and end.
- `styleguide/StyleguidePage.tsx`: `ApprovalCard` in waiting, sending, checking, failed and closed
  (done, neutral, warning), the unknown-action variant, the countdown under one minute, and the
  new icons. The header shows the "Ask assistant" link.
- `styles.css`: `--container-conversation: 780px`.
