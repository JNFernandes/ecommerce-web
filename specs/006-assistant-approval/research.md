# Research: US-06 Assistant panel with human approval

Phase 0 of [plan.md](plan.md). Each decision follows Decision / Rationale / Alternatives. Facts
were checked against `ecommerce-ai/docs/chat-contract.md`, `ecommerce-ai/docs/reference.md`,
`ecommerce-ai/docs/known-limitations.md` and `ecommerce-infra/gateway/dynamic/routes.yml` on
2026-12-03.

## R1. Gateway route for the decision endpoint (FR-040, A-01)

**Decision**: A separate ecommerce-infra chore PR (`chore/gateway-ai-approval-route`) adds the
router `ai-chat-decision`. Its rule is
``PathRegexp(`^/api/ai/chat/conversations/[^/]+/approvals/[^/]+$`)``, with the middlewares
`[rate-limit-ai, api-stream, strip-ai]`, like `ai-chat-stream`, because the answer is SSE and
must not be buffered or compressed. The PR also updates the route comment at the top of
`routes.yml`. The web calls `assistantPaths.approval(...)` under `/api` like every other call.
Unit, component and PR e2e tests mock the network, so they do not depend on the infra PR. The
real-stack acceptance (SC-001 to SC-004 on compose) and the nightly e2e need it merged. A-01
moves to Resolved when it is merged.

**Rationale**: This was the clarified answer (spec, Clarifications 2026-12-03). It matches
follow-up 1 in ecommerce-ai's `known-limitations.md`, keeps one origin (principle II) and keeps
the gateway an allowlist.

**Alternatives**: A dev-only Vite rewrite to `:8002`. Rejected: it bypasses the gateway's rate
limits and headers, and the container would still answer 404. Shipping with approvals
unavailable. Rejected: it misses the story's core acceptance.

## R2. A page at `/assistant`, opened from the header

**Decision**: Add a lazy route `assistant` inside `RequireSession`
(`features/assistant/pages.ts` → `AssistantPage`). The header's assistant toggle becomes a link,
"Ask assistant", with `aria-current="page"` on `/assistant`. The placeholder `Dialog` in
`AppLayout` is removed, along with `assistantOpen` / `setAssistantOpen` in `shared/store/ui`
(they would be dead code). The page uses `PageShell` widths: a conversation column capped at
780 px (`max-w-conversation`, a new `--container-conversation` token, see R16) and a side column "What it can
do" that stacks below the conversation under the `md` breakpoint.

**Rationale**: The spec asks for a page (FR-001 to FR-003). A route gives deep linking, browser
Back and code-splitting for free. Principle VIII's "assistant panel traps focus" applies to an
overlay panel. A page is not one, so it uses ordinary landmarks and route focus
(`useRouteFocus` focuses the `h1`). ADR 0004 records this.

**Alternatives**: A slide-over panel above every page. Rejected: it adds a focus trap, a second
navigation context and loads the code on every page unless split carefully. The spec chose a
page.

## R3. Where conversation state lives (principle I)

**Decision**:

| What                                                                                | Where                                                                | Lifetime                                                                                             |
| ----------------------------------------------------------------------------------- | -------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------- |
| Open conversation id                                                                | `shared/store/assistant` (Zustand, memory)                           | Until "New conversation", sign-out or reload; reset on every session start and end (`sessionWiring`) |
| Persisted history and `pendingApproval`                                             | TanStack Query, `assistantKeys.conversation(id)` (`getConversation`) | `refetchOnMount: 'always'`, `staleTime: Infinity`, `refetchOnWindowFocus: false`, `gcTime: 0`        |
| Live turns since the last read (streamed text, chips, card phase, outcome, failure) | `useReducer` in `useAssistantChat`                                   | While the page is mounted                                                                            |
| Composer text                                                                       | The composer form (local state)                                      | While mounted; kept on refusals                                                                      |

The view is `history messages + live turns`. A **resync** refetches the conversation and, once
the new data arrives, clears the live turns, so the server's record replaces the local one in one
step. Resync runs after a connection loss, after a Stop during a decision, after
`APPROVAL_PENDING` and after a decision whose result is uncertain (R9). Leaving the page drops
the live turns. Coming back re-reads the conversation (FR-033), which includes them as the
service stored them.

**Rationale**: Server state stays in Query and is never copied. The live turns are a stream's
events, not a fetched resource: the detail endpoint returns no chips, card phases or failures.
Writing them into the query cache would mix UI state into server data, and the next read would
overwrite them. `staleTime: Infinity` with no focus refetch keeps a background read from
duplicating live turns while the page is open. `gcTime: 0` drops message text from memory as soon
as the page is left. The id is UI state, kept in memory only (FR-032, ADR 0001), and the session
wiring resets it so nothing passes between people.

**Alternatives**: Events written into the query cache with `setQueryData` (as `mergeHead` does
in US-05). Rejected for the reasons above. Keeping the whole transcript in the Zustand store.
Rejected: that is server data in a store, which principle I prohibits.

## R4. Streaming transport and the assistant API module

**Decision**: Reuse `streamSse` and `shared/api/services/assistant.ts`, with these changes:

- `createConversation()` sends `POST /ai/chat/conversations` with `{}` (no title) and validates
  `Conversation`. `getConversation(id, { signal })` sends `GET /ai/chat/conversations/{id}` and
  validates `ConversationDetail` as a safe read (bounded retries). List and delete are **not**
  added: nothing uses them, and dead exports are prohibited.
- `parseAssistantEvent` **skips** a known event whose data is malformed or invalid: it returns
  `null` and logs `{ event }` only. Today it throws. This follows FR-038 ("invalid payloads are
  skipped and the answer continues"). If the skipped event was the terminal `message.end`, the
  stream closes without an end, so the turn becomes "Connection lost" (R5). That is honest, not
  silent.
- The terminal `error` event with code `TOOL_FAILED` ("Your session has expired") calls
  `handleUnauthorized()` inside the API module and is still delivered as an event (FR-028). The
  central handler stays the only place a session ends.
- `streamSse` gets an optional `onOpen({ requestId })`. It reads `X-Request-Id` from the
  response (A-02: ecommerce-ai echoes it), so stream-time failures can show a reference id
  (FR-030).
- Timeouts: response headers within 30 s, idle at most 45 s (the server sends a keep-alive every
  15 s), and the gateway ends a stream at 300 s, which arrives as an unfinished stream (FR-037).
  Messages and decisions are never retried automatically (FR-039). `getConversation` is.

**Rationale**: The transport is already tested for the header token, keep-alives, abort, session
end and 401 before the stream opens. Only contract gaps are filled.

**Alternatives**: `EventSource`. Prohibited: it cannot send the header. A streaming library such
as `@microsoft/fetch-event-source`. Rejected: it duplicates `streamSse` and would need an ADR.

## R5. Turning events into a turn (pure reducer)

**Decision**: `features/assistant/lib/turn.ts` holds a pure `applyEvent(turn, event)` and a
`finishTurn(turn, ending)` that cover the documented events:

| Event / ending             | Effect on the live assistant turn                                                                                                                                              |
| -------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `message.start`            | Records `messageId` (and the conversation id, checked against the open one)                                                                                                    |
| `tool.call`                | Adds a chip once per `callId`, labelled from `name` (R13)                                                                                                                      |
| `tool.result`              | Nothing shown. `ok: false` adds nothing raw (edge case: refused tool)                                                                                                          |
| `token`                    | Appends `text`                                                                                                                                                                 |
| `message.replaced`         | Sets `text` to the replacement and `replaced = true`. The earlier text is dropped from state (FR-023)                                                                          |
| `approval.required`        | Attaches an `ApprovalState` in phase `waiting` (R8)                                                                                                                            |
| `approval.resolved`        | Sets the matching approval's outcome (R9)                                                                                                                                      |
| `message.end`              | `status: 'finished'`, keeps `finishReason`. `tool_limit`, `tool_loop`, `blocked` and `awaiting_approval` are normal finished answers. An unknown reason is treated as finished |
| `error`                    | `status: 'failed'` with the failure category (R11). Partial text is kept and marked incomplete                                                                                 |
| Stream closed with neither | `status: 'incomplete'` → "Connection lost"                                                                                                                                     |
| Customer pressed Stop      | `status: 'stopped'` → "Stopped" marker                                                                                                                                         |

Unknown event names never reach the reducer: `parseAssistantEvent` returns `null` for them.

**Rationale**: A pure reducer is easy to test without timers or the network, and it is the one
place that enforces "the original text is gone".

**Alternatives**: Handling events inline in the hook. Rejected: it is hard to test and duplicates
logic between message and decision streams.

## R6. Allowlist rendering of assistant text (FR-005, principle II)

**Decision**: A small, dependency-free renderer in `features/assistant/lib/markdown.ts`. It
parses the text into a tiny AST, and `AssistantText` renders that as React elements. It never uses
`dangerouslySetInnerHTML`. Supported:

- paragraphs (blank line) and line breaks;
- `**strong**`, `*em*` / `_em_`, `` `inline code` ``;
- one level of `- ` / `* ` bullets and `1. ` numbered lists;
- links `[text](url)` only when the URL parses as `http:` or `https:`. They render as
  `<a target="_blank" rel="noopener noreferrer">` with a visually hidden "(opens in a new tab)".
  Any other scheme (`javascript:`, `data:`, relative) is shown as plain text.

Everything else stays text, character for character: HTML tags, images (`![alt](src)` shows as
its literal source), headings, tables, code fences and nested lists. The text is re-parsed on
each render, memoised by text, so an unclosed `**` mid-stream shows literally until it closes.

**Rationale**: The allowlist is small, so writing it is cheaper and safer than configuring a
general Markdown stack. It adds about 2 kB instead of about 40 kB gzipped (react-markdown +
remark + rehype-sanitize), and needs no ADR for a new dependency. Rendering with React elements
means text can never become markup.

**Alternatives**: `react-markdown` with `rehype-sanitize`/`disallowedElements`. Rejected for its
size and its large surface for one allowlist. Plain text only. Rejected: FR-005 asks for basic
formatting.

## R7. Announcements, focus and the typing indicator (FR-006, FR-008, FR-012, FR-022)

**Decision**:

- The conversation is an `<ol>` with no live semantics: no `role="log"`, because `log` is
  implicitly polite and would read every token. The streaming message has `aria-busy="true"`.
- One visually hidden polite `role="status"` region per page. When a turn finishes it is cleared,
  then set on the next frame to the final text, or to the replacement plus "This answer was
  replaced because it could not be verified.". It is never set from tokens. Stopped, failed and
  incomplete turns announce their short status ("Answer stopped.", "Connection lost.").
- Focus: after a normal reply finishes, the composer gets focus (FR-008). After
  `approval.resolved`, or a local outcome (expiry excluded), the card's outcome line gets focus
  (`tabIndex={-1}`) and the follow-up answer does not take it back (FR-022). Expiry does not move
  focus. Its outcome is announced by the card's own polite status line.
- The typing indicator is shown 300 ms after send while there is no text (`useDelayedFlag`). The
  text "Assistant is writing…" is always present. The animated dots use `motion-safe:` only.

**Rationale**: Each finished answer is announced once (FR-006, SC-005: the replaced text is never
announced, because nothing is announced before the end). Focus follows what the customer just
did.

**Alternatives**: `aria-live` on the streaming bubble. Rejected: it reads fragments. Moving focus
to every finished answer. Rejected: it breaks typing the next message.

## R8. Approval card: the shared primitive grows phases and a countdown

**Decision**: `shared/ui/ApprovalCard` becomes **controlled**, and its timing comes from the
expiry:

- `phase: 'waiting' | 'sending' | 'checking' | 'failed' | 'closed'`. Buttons are enabled only in
  `waiting`. The card also keeps its own one-click latch, so two clicks in one frame call the
  handler once, even before the parent re-renders.
- A live countdown, "Time left 9:41", computed as `expiresAt − now` on each tick. The tick uses
  `useNow(1000)`, which pauses while hidden and re-reads on return (edge case: background tab).
  The visible digits are `aria-hidden`. Assistive technology gets the stable text "Expires at
  10:12", plus one polite announcement "One minute left to decide." at 60 s. When the countdown
  reaches 0 the card calls `onExpire()` once, and the owner closes it with the neutral expired
  outcome. An expiry already past at first render closes the card immediately.
- `error?: { text, reference?, onRetry? }` is shown in `failed` (danger tone, `role="alert"`,
  "Retry" button).
- `outcome?: { tone: 'done' | 'neutral' | 'warning', text }`. The tone `failed` is renamed
  `warning` because no outcome is an error: "could not confirm" is uncertainty, shown amber with
  an alert icon and a word. The outcome line takes `outcomeRef` for focus (R7).
- The built-in expired copy changes to "Not approved. Nothing was changed." (FR-019).
- Narrow screens: buttons stack full width below `sm`.

The feature wraps the card in `CancelOrderApproval`. It builds the title "Cancel order", the
summary (Order `<id>`, Status as `StatusBadge` with the unknown-status fallback, Total via
`formatAmount`, or "Total unknown" when `totalAmount` is `null`; the currency is never shown, as
on the Orders pages, A-06/A-16) and the labels "Approve cancellation" (danger) and "Keep the
order". An **unknown `action`** gets a neutral card, "The assistant proposed an action this page
can't show.", with only "Don't approve", because approving something the page cannot describe
would break principle III.

**WCAG 2.2.1 (Timing adjustable)**: the contract sets a 10-minute expiry and has no extend call.
The limit is a security property of the approval (ADR 0004), so the _essential_ exception
applies. Mitigations: the time left is always visible, a warning comes at one minute, and
expiring changes nothing and says to ask again.

**Rationale**: The phases are needed for sending, uncertain and failed states (FR-018, FR-020)
that the current uncontrolled card cannot express. Computing from the expiry stays correct in
background tabs. Constitution VI requires the primitive change, docs and styleguide in the same
PR.

**Alternatives**: A feature-local card. Rejected: `ApprovalCard` is a required primitive, and
duplicating it is prohibited. A countdown driven by `setInterval` decrements. Rejected: it drifts
and freezes in background tabs.

## R9. Sending a decision, outcomes and reconciliation (FR-016 to FR-022)

**Decision**: `useAssistantChat.decide(approvalId, decision)` works as follows:

1. **Latch**: a `useRef<Set<string>>` of approval ids taken synchronously before anything is
   awaited. A second call for the same id returns at once (FR-018, SC-002). The card moves to
   `sending`.
2. Call `decideApproval(conversationId, approvalId, decision)` with body `{ decision }` only and
   ids encoded in the path. The decision stream feeds a new live turn through the reducer (R5).
3. Outcome mapping:

| Source                                  | Outcome shown                                                   | Tone    | Invalidate orders + notifications |
| --------------------------------------- | --------------------------------------------------------------- | ------- | --------------------------------- |
| `approval.resolved` `cancelled`         | "Order cancelled."                                              | done    | yes                               |
| `rejected`                              | "Not approved. Nothing was changed."                            | neutral | no                                |
| `not_cancellable`                       | "This order can no longer be cancelled. Nothing was changed."   | neutral | yes (its status moved)            |
| `failed`                                | "We could not confirm the cancellation. Check the Orders page." | warning | yes                               |
| any other `outcome`                     | "We couldn't tell what happened. Check the Orders page."        | warning | yes                               |
| local expiry, or `410 APPROVAL_EXPIRED` | "Not approved. Nothing was changed."                            | neutral | no                                |
| `409 APPROVAL_ALREADY_DECIDED`          | "This action was already decided."                              | neutral | yes                               |

4. **Refused before anything happened** (`STREAM_ACTIVE`, `429`, `503`, `413`/`422`, or a
   `401` handled centrally): the card goes to `failed` with the plain message (R11) and "Retry".
   The latch is released, so Retry sends the same decision again (FR-020).
5. **Uncertain** (network or timeout after the request left, a stream that ends before
   `approval.resolved`, or Stop pressed before it): the card goes to `checking` ("Checking what
   happened…") and a **resync** runs (R3). If `pendingApproval` still has this id, the decision
   did not land: the card returns to `waiting` with "We couldn't send your decision. Try again."
   and the latch is released. If it is gone, the outcome is unknown: "This action was decided.
   Check the Orders page for the result." (warning) and invalidation. If the resync read fails,
   the card stays in `failed` and "Retry" repeats the resync, not the decision.
6. Invalidation uses `queryClient.invalidateQueries({ queryKey: ORDERS_QUERY_ROOT })` and
   `NOTIFICATIONS_QUERY_ROOT`. Both roots are exported from `shared/api/services/*`, so the
   assistant never imports another feature (principle I). The notifications root is new;
   `notificationsKeys` is rebuilt on it, as `ordersKeys` is on the orders root. Nothing is
   optimistic: the outcome comes only from the service (principle IV).

**Rationale**: A blind retry after an uncertain failure would get `APPROVAL_ALREADY_DECIDED` and
hide the real outcome. Reading the conversation back tells "not sent" from "sent" without
guessing, and the latch plus the card latch guarantee one decision.

**Alternatives**: Retrying the decision blindly. Rejected for the reason above. Not offering
Stop during a decision. Rejected: the spec's edge case asks for Stop, and the reconcile path
handles it.

## R10. Typed text never approves (FR-017, SC-002)

**Decision**: While any card in the view is in `waiting`, `sending` or `checking`, `send()` does
not call the API. Whatever the text says, the composer keeps it and shows the inline note "Use
the buttons on the card to approve or keep the order." (`role="status"`). There is no keyword
detection, so "yes" and "what's my order?" are treated the same. If the service still answers
`409 APPROVAL_PENDING` (a card the page does not know about, for example from another tab), the
same note is shown and a resync brings the card in.

**Rationale**: Blocking on state rather than words is simpler and stricter. The service enforces
the same rule (`APPROVAL_PENDING`).

**Alternatives**: Detecting approval words. Rejected: it is fragile, and it implies typed words
matter.

## R11. Failures in plain words (FR-024 to FR-031)

**Decision**: `features/assistant/lib/failure.ts` maps an `ApiError` (before the stream) or an
`error` event (during it) to an `AssistantFailure { kind, retryAfterSeconds?, reference? }`. The
UI maps `kind` to copy. No code or service message is ever shown.

| Source                                                             | kind              | Copy                                                                                                                        | Next step                  |
| ------------------------------------------------------------------ | ----------------- | --------------------------------------------------------------------------------------------------------------------------- | -------------------------- |
| `429 RATE_LIMITED` (+ `Retry-After`), or stream `RATE_LIMITED`     | `rateLimited`     | "You've sent a lot of messages. You can try again in {time}." ("in a little while" without a hint)                          | Text kept, no button       |
| stream `BUDGET_EXCEEDED` (either `scope`)                          | `usageLimit`      | "The assistant has reached its usage limit for now. Please try again later. Orders, products and notifications still work." | none                       |
| stream `LLM_UNAVAILABLE`, `INTERNAL`; `503 UNAVAILABLE`; other 5xx | `unavailable`     | "The assistant is not available right now. Orders, products and notifications still work."                                  | "Try again"                |
| network / timeout / unfinished stream                              | `connectionLost`  | "Connection lost."                                                                                                          | "Try again" (resync first) |
| `401`; stream `TOOL_FAILED`                                        | `sessionExpired`  | (central handler navigates to sign-in)                                                                                      | none                       |
| `409 STREAM_ACTIVE`                                                | `busy`            | "An answer is already in progress. Please wait for it to finish."                                                           | "Try again"                |
| `409 CONVERSATION_FULL`                                            | `full`            | "This conversation is full."                                                                                                | "Start a new conversation" |
| `413`, `422`                                                       | `invalidMessage`  | "That message couldn't be sent. Try a shorter message."                                                                     | Text kept                  |
| `404` (read or post)                                               | `notFound`        | "Conversation not found" (page state)                                                                                       | "Start a new conversation" |
| `409 APPROVAL_PENDING`                                             | `approvalPending` | the R10 note                                                                                                                | resync                     |
| `403`, invalid response, unknown                                   | `unavailable`     | as above                                                                                                                    | "Try again"                |

The time is formatted by `formatRetryAfter(seconds)`: under 60 s "N seconds", under 1 h "N
minutes" (rounded up), else "about N hours" (the daily cap). The reference is
`ApiError.requestId`, or the stream's `X-Request-Id` (R4), shown as "Reference {id}" with a
"Copy reference" button. "Try again" for `unavailable` and `busy` resends the same text: the
customer chose to, so it is not an automatic retry. For `connectionLost` it resyncs first,
because the service may have stored the answer, and then puts the text back in the composer only
if the read shows no reply to it.

Errors render inside the failed turn (or above the composer for pre-stream refusals) with the
`Alert` primitive, `role="alert"` only for blocking ones (`unavailable`, `usageLimit`). They
affect only the assistant route: its own error boundary (the route's `RouteError`) and its own
queries, so other screens are untouched (FR-031).

**Rationale**: Principles V and VII. The service merges three different limits into one refusal,
so one message with the server's hint does not guess which limit it was.

**Alternatives**: Showing the service's fixed `message`. Rejected: no backend text is shown
(FR-030), and the copy needs the "rest still works" wording.

## R12. Conversation lifecycle (FR-032 to FR-035)

**Decision**:

- The first send with no open id calls `createConversation()` (never retried) and then
  `sendMessage`. If creation fails, the message is not sent, the failure is shown and the text is
  kept.
- Mounting with an open id reads the conversation (skeleton after 300 ms). A `pendingApproval`
  appears as a card under the last assistant message. History messages render as finished turns,
  and an assistant message with `finishReason: 'replaced'` shows the replacement note.
- `404` on read → the page state "Conversation not found" with "Start a new conversation"
  (clears the id).
- "New conversation" with nothing streaming clears the id and the live turns, and focuses the
  composer. While streaming, it opens a `Dialog`: "Start a new conversation?" / "The answer being
  written will stop." with "Start new conversation" (danger) and "Keep this conversation".
  Confirming aborts and clears. The old conversation is not deleted (no delete in scope). A card
  left waiting there expires on the service.
- Starting a new conversation right after Stop can get `409 STREAM_ACTIVE` while the service
  finishes the old stream. It shows the `busy` message with "Try again".

**Rationale**: FR-032 to FR-035 and the "resume, not history" assumption.

## R13. Tool chips (FR-013)

**Decision**: `toolLabel(name)` in `features/assistant/lib/tools.ts` uses the documented tool
names (`ecommerce-ai/docs/reference.md`, chat contract):

| Tool name                      | Chip                                        |
| ------------------------------ | ------------------------------------------- |
| `list_my_orders`, `get_order`  | "Looked up your orders"                     |
| `list_products`, `get_product` | "Checked product stock"                     |
| `list_my_notifications`        | "Read your notifications"                   |
| `cancel_order`                 | "Prepared a cancellation for your approval" |
| anything else                  | "Looked something up"                       |

A chip is a small text item with an icon (`aria-hidden`). It has no arguments, results or
`summary`.

## R14. Privacy (FR-036, SC-009)

**Decision**: Message text exists only in the query cache (`gcTime: 0`) and the hook's reducer.
Logs carry only `{ event }`, `{ status, code }` or `{ kind }`, never text, ids of orders, or
approval ids. The session wiring clears the cache (already) and resets the open conversation id.
No browser storage is touched. The e2e checks that `localStorage`, `sessionStorage` and
`indexedDB` databases hold none of the test message's text.

## R15. Testing approach

**Decision**:

- **Unit**: `turn.ts` (every event and ending, replacement drops the text), `markdown.ts` (the
  allowlist and every rejected construct, including `javascript:` links and `<img>` as text),
  `failure.ts` (every row of R11, `formatRetryAfter`), `tools.ts`, `outcome.ts` (R9 table), and
  `shared/store/assistant`.
- **Contract**: `assistant.contract.test.ts` validates the contract's documented examples
  (`Conversation`, both `ConversationDetail` examples, every SSE example stream) against the zod
  schemas.
- **MSW**: `shared/test/handlers/assistant.ts` holds a stateful conversation store and an
  `sseResponse(events, { split })` helper that streams frames through a `ReadableStream` in
  chosen chunks (split frames, several frames per chunk, keep-alive comments, malformed data,
  closing without an end).
- **Hook/component**: `useAssistantChat` and `AssistantPage` with vitest-axe in the empty,
  streaming, approval, replaced, error and not-found states. Fake timers cover the 300 ms
  indicator and the countdown/expiry (`vi.setSystemTime`; no sleeps). The double click asserts
  exactly one decision request.
- **E2E**: `e2e/assistant.spec.ts` uses `page.route` with complete SSE bodies, `page.clock` for
  expiry, and axe. It covers ask → chip → answer, approve → Orders shows Cancelled (mocked orders
  state flips), keep → neutral, typed "yes" blocked, budget exceeded, replaced answer, storage
  holds no text, and keyboard-only. "Cancel through the assistant with approval" is one of the
  constitution's critical flows.

## R16. Performance and design tokens

**Decision**: All assistant code sits behind `features/assistant/pages.ts` (lazy), and the header
keeps only a link. There is no new dependency. The expected chunk is about 15–25 kB gzipped
against a 100 kB budget, so the initial bundle shrinks slightly (the placeholder dialog wiring
goes). A container token `--container-conversation: 780px` is added to the Tailwind theme next to
`--container-page` and `--container-prose` (no arbitrary
px), documented in `docs/design-system.md`.

## R17. ADR 0004: approval UX for assistant actions

**Decision**: Write `docs/adr/0004-approval-ux-for-assistant-actions.md` (reserved in the index)
covering: only card buttons decide; typed text never does; single use with a double latch; the
countdown is computed from `expiresAt`, and the expiry is essential (WCAG 2.2.1 exception, R8);
neutral outcomes for reject and expiry; uncertain results are reconciled by reading back, never
by blind retry (R9); invalidation instead of optimistic updates; the page rather than a panel
(R2). Status Accepted, date 2026-12-03.

## Open items carried to `docs/api-assumptions.md`

- **A-01** (decision route): progress noted. The infra PR is planned (R1). Resolved on merge.
- **A-24** (new): the `approval.resolved.outcome` and `decision` values are documented in prose
  only, and `withdrawn`/`expired` appear in `tool.result` summaries but not as outcomes. The client
  maps unknown outcomes to a neutral "check the Orders page" (R9). Question for ecommerce-ai: is
  the outcome set closed at `cancelled | rejected | not_cancellable | failed`?
- **A-25** (new): `Retry-After` is assumed readable on the same origin through the gateway
  (Traefik passes it). Without it the copy says "in a little while".
- **A-26** (new): the stream error `TOOL_FAILED` is documented as "Your session has expired" and
  is treated as a 401 (spec assumption). Question: will a dedicated code be used if `TOOL_FAILED`
  ever covers non-auth upstream failures?
