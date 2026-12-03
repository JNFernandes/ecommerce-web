# Contract: ecommerce-ai chat API as used by US-06

Source: `ecommerce-ai/docs/chat-contract.md` (frozen). Every path is under the single origin
`/api`, and the gateway strips `/api` (`/api/ai/chat/...` → `ai:8002/chat/...`). All calls use
`Authorization: Bearer <access token>` (header only) and send `X-Request-Id`.

## Calls

| Function (`shared/api/services/assistant.ts`)             | Request                                                                         | Success                                                   | Retry               | Gateway                           |
| --------------------------------------------------------- | ------------------------------------------------------------------------------- | --------------------------------------------------------- | ------------------- | --------------------------------- |
| `createConversation()` **new**                            | `POST /api/ai/chat/conversations`, body `{}`                                    | 201 `Conversation`                                        | never               | routed                            |
| `getConversation(id, { signal })` **new**                 | `GET /api/ai/chat/conversations/{id}`                                           | 200 `ConversationDetail`                                  | bounded (safe read) | routed                            |
| `sendMessage(id, content, opts)` (exists)                 | `POST /api/ai/chat/conversations/{id}/messages`, `{ "content" }`                | 200 `text/event-stream`                                   | never               | routed (`api-stream`)             |
| `decideApproval(id, approvalId, decision, opts)` (exists) | `POST /api/ai/chat/conversations/{id}/approvals/{approvalId}`, `{ "decision" }` | 200 `text/event-stream` (starts with `approval.resolved`) | never               | **after the infra PR (R1, A-01)** |

Not used and not added: `GET /chat/conversations` (list) and `DELETE /chat/conversations/{id}`.

`StreamOptions` gains `onOpen?: (info: { requestId: string | undefined }) => void`, called once
the stream's response headers arrive (R4).

## Errors before the stream (`{ code, message }`, the message is never shown)

| Status    | Code                                      | Client `AssistantFailure.kind` / effect                             |
| --------- | ----------------------------------------- | ------------------------------------------------------------------- |
| 401       | —                                         | central `handleUnauthorized` (existing client path)                 |
| 403       | —                                         | `unavailable`                                                       |
| 404       | `NOT_FOUND`                               | `notFound`                                                          |
| 409       | `STREAM_ACTIVE`                           | `busy`                                                              |
| 409       | `CONVERSATION_FULL`                       | `full`                                                              |
| 409       | `APPROVAL_PENDING`                        | `approvalPending` → note + resync                                   |
| 409       | `APPROVAL_ALREADY_DECIDED`                | card closed neutral "This action was already decided." + invalidate |
| 410       | `APPROVAL_EXPIRED`                        | card closed neutral "Not approved. Nothing was changed."            |
| 413 / 422 | `PAYLOAD_TOO_LARGE` / `VALIDATION_FAILED` | `invalidMessage` (decision: `unavailable`)                          |
| 429       | `RATE_LIMITED` (+ `Retry-After`, `scope`) | `rateLimited` with `retryAfterSeconds`                              |
| 503       | `UNAVAILABLE` (or identity keys down)     | `unavailable`                                                       |

## Stream events handled

The data shapes are the existing zod schemas in `assistant.ts`. The handling is in research R5 (turn),
R9 (decision) and R11 (terminal errors). Terminal `error` codes:

| Code                                       | kind                                                          |
| ------------------------------------------ | ------------------------------------------------------------- |
| `LLM_UNAVAILABLE`, `INTERNAL`              | `unavailable`                                                 |
| `BUDGET_EXCEEDED` (`scope` user or global) | `usageLimit`                                                  |
| `RATE_LIMITED` (reserved)                  | `rateLimited`                                                 |
| `TOOL_FAILED`                              | `sessionExpired`: the API module calls `handleUnauthorized()` |
| any other                                  | `unavailable`                                                 |

## Contract tests (`assistant.contract.test.ts`, new)

Each documented example validates against its schema with exactly its field names:
`ConversationResponse`, both `ConversationDetailResponse` blocks (plain and with
`pendingApproval`), `ErrorBody` (both), and each example SSE stream parsed end to end through
`createSseParser` + `parseAssistantEvent` (grounded, replaced, failed, approval required,
decision stream). This includes the rule that every stream starts with exactly one `message.start`
and ends with one `message.end` or `error`.

## MSW (`src/shared/test/handlers/assistant.ts`, new)

- A stateful store: conversations by id (owner implied), messages, `pendingApproval`, and decided
  approval ids.
- `sseResponse(frames, { split?: 'frame' | 'byte' | 'whole', keepAlive?: boolean })` builds a
  `ReadableStream` response with `Content-Type: text/event-stream` and `X-Request-Id`.
- Scenario builders: `groundedAnswer`, `approvalRequired`, `decisionStream(outcome)`,
  `replacedAnswer`, `failedAnswer(code, scope?)`, `cutStream` (no end), `malformedFrame`, and
  `refusal(status, code, retryAfter?)`.
- Default handlers implement the happy path. Tests override per case. Unhandled requests fail
  (existing setup).

## Gateway change (ecommerce-infra, separate chore PR, R1)

```yaml
ai-chat-decision:
  entryPoints: [web]
  rule: PathRegexp(`^/api/ai/chat/conversations/[^/]+/approvals/[^/]+$`)
  middlewares: [rate-limit-ai, api-stream, strip-ai]
  service: ai
```

Plus the matching line in the route comment block. Verification:
`curl -i -X POST localhost:8090/api/ai/chat/conversations/x/approvals/y` must answer 401, not 404.
