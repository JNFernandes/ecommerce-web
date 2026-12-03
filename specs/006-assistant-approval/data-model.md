# Data model: US-06 Assistant panel with human approval

Phase 1 of [plan.md](plan.md). Wire shapes come from `ecommerce-ai/docs/chat-contract.md`
(validated by zod in `shared/api/services/assistant.ts`). View shapes are client-only and live in
memory (research R3). Nothing here is ever written to browser storage.

## Wire entities (server state, TanStack Query)

### Conversation (`POST /ai/chat/conversations` → 201)

| Field                    | Type              | Notes                                      |
| ------------------------ | ----------------- | ------------------------------------------ |
| `id`                     | string            | Opaque. Encoded in every path, never shown |
| `title`                  | string \| null    | Always `null` here: no title is sent       |
| `createdAt`, `updatedAt` | string (ISO 8601) | Not shown                                  |

### ConversationDetail (`GET /ai/chat/conversations/{id}` → 200)

`Conversation` + `messages: HistoryMessage[]` (oldest first) + `pendingApproval: ApprovalRequest | null`.

| HistoryMessage field                | Type                                                                           | Use                                                          |
| ----------------------------------- | ------------------------------------------------------------------------------ | ------------------------------------------------------------ |
| `id`                                | string                                                                         | React key                                                    |
| `role`                              | `'user' \| 'assistant'` (others → skipped and logged as `{ role: 'unknown' }`) | Bubble or assistant block                                    |
| `content`                           | string                                                                         | Rendered: user as text, assistant through the allowlist (R6) |
| `createdAt`                         | string                                                                         | Not shown                                                    |
| `finishReason`                      | string \| null                                                                 | `replaced` → replacement note. Others are finished answers   |
| `promptVersion`, `modelId`, `usage` | nullable                                                                       | Validated, never shown                                       |

Query: `assistantKeys.conversation(id)` with `refetchOnMount: 'always'`, `staleTime: Infinity`,
`refetchOnWindowFocus: false`, `gcTime: 0`. Safe read, so bounded retries.

### ApprovalRequest (`approval.required` data = `pendingApproval`)

| Field                 | Type              | Rule                                                                              |
| --------------------- | ----------------- | --------------------------------------------------------------------------------- |
| `approvalId`          | string            | Latch key. Encoded in the decision path                                           |
| `action`              | string            | `cancel_order` → cancel card. Anything else → neutral card with decline only (R8) |
| `orderId`             | string            | Shown in full under "Order" (wraps with `break-all`)                              |
| `summary.status`      | string            | `StatusBadge`, unknown → neutral fallback                                         |
| `summary.totalAmount` | number \| null    | `formatAmount`. `null` → "Total unknown"                                          |
| `summary.currency`    | string \| null    | Never shown (A-06/A-16, as on the Orders pages)                                   |
| `expiresAt`           | string (ISO 8601) | Countdown source. Unparseable → treated as already expired                        |

### Events (`AssistantEvent`, existing union)

`message.start`, `token`, `tool.call`, `tool.result`, `message.replaced`, `message.end`, `error`,
`approval.required`, `approval.resolved`. Unknown names → ignored. Invalid data → skipped
(changed, R4).

### Decision request

`{ "decision": "approve" | "reject" }`, nothing else (FR-016).

## UI state (memory)

### Assistant store (`shared/store/assistant`, Zustand)

| Field            | Type           | Transitions                                                                             |
| ---------------- | -------------- | --------------------------------------------------------------------------------------- |
| `conversationId` | string \| null | `null` → id on first create; → `null` on New conversation, not found, session start/end |

Actions: `openConversation(id)`, `closeConversation()`. Holds no text.

### LiveTurn (reducer in `useAssistantChat`)

```ts
type LiveTurn =
  | { kind: 'user'; key: string; text: string }
  | {
      kind: 'assistant';
      key: string;
      messageId: string | null;
      text: string; // replaced text overwrites, never kept alongside
      replaced: boolean;
      chips: readonly { callId: string; label: ToolLabel }[];
      approval: ApprovalState | null;
      status: 'streaming' | 'finished' | 'stopped' | 'incomplete' | 'failed';
      finishReason: string | null;
      failure: AssistantFailure | null;
      source: 'message' | 'decision';
    };
```

Turn status:

```text
streaming ──message.end──▶ finished
    │ ──error event──▶ failed (failure set; partial text kept, marked incomplete)
    │ ──closed without end / network / timeout──▶ incomplete ("Connection lost")
    └ ──Stop──▶ stopped
```

### ApprovalState

| Field             | Type                                                                           |
| ----------------- | ------------------------------------------------------------------------------ |
| `request`         | `ApprovalRequest`                                                              |
| `phase`           | `'waiting' \| 'sending' \| 'checking' \| 'failed' \| 'closed'`                 |
| `outcome`         | `ApprovalOutcome \| null` (`{ tone: 'done' \| 'neutral' \| 'warning'; text }`) |
| `error`           | `AssistantFailure \| null` (only in `failed`)                                  |
| `pendingDecision` | `'approve' \| 'reject' \| null` (what Retry resends)                           |

```text
waiting ──button──▶ sending ──approval.resolved──▶ closed (outcome)
   ▲                  │ ──410 / 409 ALREADY_DECIDED──▶ closed (neutral)
   │                  │ ──refused before anything (429, 503, STREAM_ACTIVE…)──▶ failed ──Retry──▶ sending
   │                  └ ──uncertain (network, cut stream, Stop)──▶ checking
   │                                         │ ──read: still pending──▶ waiting ("couldn't send")
   └─────────────────────────────────────────┘ ──read: gone──▶ closed (warning, "check Orders")
                                             └ ──read fails──▶ failed (Retry re-reads)
waiting ──countdown 0──▶ closed (neutral "Not approved. Nothing was changed.")
```

The latch (`Set<approvalId>`) is taken on `waiting → sending` and released only on `→ failed`
(refused) or `checking → waiting`.

Invariant: at most one approval in `waiting | sending | checking` at a time. While one is, `send()`
is blocked (R10).

### AssistantFailure

| Field               | Type                                                                                                                                                                |
| ------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `kind`              | `'rateLimited' \| 'usageLimit' \| 'unavailable' \| 'connectionLost' \| 'sessionExpired' \| 'busy' \| 'full' \| 'invalidMessage' \| 'notFound' \| 'approvalPending'` |
| `retryAfterSeconds` | number \| undefined (rate limit only)                                                                                                                               |
| `reference`         | string \| undefined (request id)                                                                                                                                    |

The mapping is in research R11. Copy is per `kind`, in `features/assistant/lib/copy.ts`.

### ToolLabel

`'orders' | 'products' | 'notifications' | 'cancellation' | 'other'`, mapped from the tool name
(R13). The chip text comes from the label.

### Page view state (derived in `useAssistantChat`)

| State          | When                                                             |
| -------------- | ---------------------------------------------------------------- |
| `loading`      | Open id, conversation read pending (skeleton after 300 ms)       |
| `notFound`     | Read → 404                                                       |
| `readError`    | Read failed otherwise (`ErrorState` with "Try again")            |
| `empty`        | No id, or an id with no messages and no live turns → starters    |
| `conversation` | Otherwise; `streaming: boolean`, `approvalOpen: boolean` derived |

## Validation rules

- Composer: trimmed length 1–2000 (FR-007). Over 2000 shows "{n} / 2000" in danger and blocks
  send. Empty or whitespace only does nothing. The service normalises and re-checks (422 →
  `invalidMessage`).
- Every wire payload passes zod. An invalid REST response is an error state. An invalid event is
  skipped (R4).
- `expiresAt` is parsed with `Date.parse`. `NaN` → expired.
