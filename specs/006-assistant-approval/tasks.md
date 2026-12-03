---
description: 'Task list for US-06 Assistant panel with human approval'
---

# Tasks: US-06 Assistant panel with human approval

**Input**: Design documents from `specs/006-assistant-approval/`

**Prerequisites**: [plan.md](plan.md), [spec.md](spec.md), [research.md](research.md) (R1–R17),
[data-model.md](data-model.md), [contracts/](contracts/), [quickstart.md](quickstart.md)

**Tests**: Required. The constitution (XI, XII) asks for happy and error tests for every new or
changed module, an axe check in every component test, a contract test per consumed API, and an
e2e test for each critical flow ("cancel through the assistant with approval"). Test tasks come
before the code they cover within each phase; write them first and see them fail.

**Organization**: One phase per user story, in the plan's delivery order: US1 (ask and stream),
US2 (approval), US3 (failures), US4 (replaced answers), US5 (conversation lifecycle). The turn
reducer (`src/features/assistant/lib/turn.ts`) grows one story at a time: US1 handles the answer
events, US2 the approval events, US3 the `error` event, US4 `message.replaced`.

## Format: `[ID] [P?] [Story] Description`

- **[P]**: Can run in parallel (different files, no dependency on an unfinished task)
- **[Story]**: US1 Ask about my orders and watch the answer stream in (P1), US2 Approve or decline
  an order cancellation (P1), US3 Understand failures and limits in plain words (P2), US4 Replaced
  answers (P2), US5 Conversation lifecycle (P3)

## Rules that apply to every task

- After every task, run `npm run check` (lint with zero warnings, format, typecheck, coverage ≥ 80%
  on `src/features` and `src/shared`, build budgets). Never move on with a failing gate.
- Layers: `app → features → shared`. `features/assistant` imports only `@/shared/*`: never
  `features/orders` or `features/notifications`. Cross-feature invalidation uses
  `ORDERS_QUERY_ROOT` (`src/shared/api/services/orders.ts`) and `NOTIFICATIONS_QUERY_ROOT`
  (`src/shared/api/services/notifications.ts`, added in T011). Components render; the hooks
  `useAssistantChat` and `useConversation` own the streams, the latch, the resync and the
  invalidation. One key factory: `src/features/assistant/assistantKeys.ts`. Screens live only in
  the lazy `src/features/assistant/pages.ts`; `src/features/assistant/index.ts` stays an empty,
  doc-commented surface.
- State (R3): conversation history and `pendingApproval` only in TanStack Query
  (`assistantKeys.conversation(id)`, `refetchOnMount: 'always'`, `staleTime: Infinity`,
  `refetchOnWindowFocus: false`, `gcTime: 0`); the open conversation id only in
  `src/shared/store/assistant.ts` (memory); the current stream's events only in the hook's
  reducer; composer text only in `Composer`. Nothing is written to browser storage.
- Contract: only the calls, fields, codes and events in
  [contracts/assistant-api.md](contracts/assistant-api.md). Every response is validated with zod;
  an invalid REST body is an error state, an invalid event is skipped. Unknown `action`,
  `outcome`, `finishReason`, `role`, `status` and tool names get the neutral fallbacks of R8, R9,
  R13 and the data model. The decision body is `{ decision }` only; ids are encoded in paths
  (`assistantPaths`). The card shows no items and no currency.
- Reliability: `sendMessage`, `decideApproval` and `createConversation` are never retried
  automatically; only `getConversation` retries (bounded). Nothing about an order is optimistic:
  outcomes come from `approval.resolved`, `409`/`410`, or a read back (R9).
- Security: the token only in the header (`streamSse`); `401` and the stream `error`
  `TOOL_FAILED` reach only `handleUnauthorized`. Assistant text renders through the allowlist AST
  as React elements; no `dangerouslySetInnerHTML`, no images, links `http(s)` only with
  `target="_blank" rel="noopener noreferrer"`.
- Copy comes verbatim from [contracts/ui.md](contracts/ui.md) and research R9/R11/R13, and lives
  in `src/features/assistant/lib/copy.ts`. No error code or service `message` is ever shown.
- Logging only through `src/shared/lib/logger.ts` with `{ event }`, `{ status, code }` or
  `{ kind }` fields; never message text, tokens, order ids or approval ids.
- Tests: MSW for HTTP (unhandled requests fail; register scenarios with `server.use` from
  `src/shared/test/server.ts` and the builders in `src/shared/test/handlers/assistant.ts`), query
  by role and name, names like `should_send_exactly_one_decision_for_a_double_click`, fake timers
  and `vi.setSystemTime` instead of sleeps (300 ms indicator, countdown, expiry), fake fixtures
  with fake UUIDs (`00000000-0000-4000-8000-0000000000NN`), `expectNoAxeViolations` (from
  `src/shared/test/axe.ts`) in every component test, `renderWithProviders` from
  `src/shared/test/render.tsx`.
- Design system: `shared/ui` primitives and tokens only; no hex, arbitrary px or inline styles.
  A primitive or token change updates `docs/design-system.md` and
  `src/app/styleguide/StyleguidePage.tsx` in the same task group. Statuses use colour + icon +
  word. Targets are 44×44 px; layouts work from 360 px; motion only behind `motion-safe:`.
- Commits: `feat(US-06): …` on `feature/US-06-assistant-approval`.

---

## Phase 1: Setup

**Purpose**: A green baseline and the cross-repo dependency started early.

- [x] T001 Confirm the branch is `feature/US-06-assistant-approval`, run `npm ci` and `npm run check` from the repository root (`package.json`), and record any pre-existing failure before changing code
- [x] T002 [P] In the sibling repository `ecommerce-infra`, on a branch `chore/gateway-ai-approval-route` from `main`, add the `ai-chat-decision` router to `gateway/dynamic/routes.yml` exactly as in [contracts/assistant-api.md](contracts/assistant-api.md#gateway-change-ecommerce-infra-separate-chore-pr-r1) (rule ``PathRegexp(`^/api/ai/chat/conversations/[^/]+/approvals/[^/]+$`)``, middlewares `[rate-limit-ai, api-stream, strip-ai]`, service `ai`) plus its line in the route comment block; open the PR as `chore(gateway): route the assistant approval decision`; verification `curl -i -X POST localhost:8090/api/ai/chat/conversations/x/approvals/y` answers `401`, not `404`. No ecommerce-web task waits on it except T079 (research R1, FR-040)

---

## Phase 2: Foundational (blocking)

**Purpose**: Transport and API changes, the contract test, MSW chat handlers, the
notifications root, the conversation-id store and its session wiring, the token, icons,
`formatCountdown`, the header link, the lazy route and the feature skeleton. Every user story
depends on this.

**⚠️ CRITICAL**: No user story work can begin until this phase is complete.

### Transport and assistant API (R4, [contracts/assistant-module.md](contracts/assistant-module.md))

- [x] T003 [P] Extend `src/shared/api/sse.test.ts`: `onOpen` is called exactly once with `{ requestId }` read from the response's `X-Request-Id` after the `text/event-stream` content type is validated and before the first `onMessage`; `requestId` is `undefined` when the header is absent; `onOpen` is not called when the response is refused before the stream (`429`, `401`) or has the wrong content type; existing assertions unchanged
- [x] T004 Add `readonly onOpen?: (info: { requestId: string | undefined }) => void` to `SseRequest` in `src/shared/api/sse.ts` per T003 and call it once after the content-type check
- [x] T005 [P] Write MSW chat handlers in `src/shared/test/handlers/assistant.ts` per [contracts/assistant-api.md](contracts/assistant-api.md#msw-srcsharedtesthandlersassistantts-new): `assistantUrls` (`*/api/ai/chat/conversations`, `/:id`, `/:id/messages`, `/:id/approvals/:approvalId`); `ASSISTANT_REQUEST_ID = 'req-fake-assistant-1'`; fake ids (`conversationId(n)`, `approvalId(n)`, `assistantOrderId(n)` as fake UUIDs); `sseResponse(frames, { split?: 'frame' | 'byte' | 'whole', keepAlive?: boolean })` that streams a `ReadableStream` with `Content-Type: text/event-stream` and `X-Request-Id`, and can split a frame across chunks or pack several frames in one; frame builders for every documented event (`messageStart`, `token`, `toolCall`, `toolResult`, `messageReplaced`, `messageEnd(finishReason)`, `errorEvent(code, scope?)`, `approvalRequired({ expiresAt, totalAmount, … })`, `approvalResolved(outcome)`) plus `unknownEvent()`, `keepAliveComment()` and `malformedFrame()`; scenario builders `groundedAnswer(text, tools?)`, `approvalRequired(...)`, `decisionStream(outcome)`, `replacedAnswer(original, replacement)`, `failedAnswer(code, scope?)`, `cutStream(text)` (closes without `message.end`) and `refusal(status, code, retryAfter?)` (`{ code, message }` body, optional `Retry-After`); a stateful `chatStore()` (conversations by id, messages, `pendingApproval`, decided approval ids, recorded requests with method, path, headers and body) whose default handlers implement create (`201`), read (`200` / `404 NOT_FOUND`), post message and decide; all text obviously fake; document the module in `src/shared/test/README.md`
- [x] T006 [P] Extend `src/shared/api/services/assistant.test.ts`: rename `should_reject_a_known_event_with_invalid_data` to `should_skip_a_known_event_with_invalid_data` (returns `null`, logs `{ event }` only, no message text); `createConversation` posts `{}` to `/api/ai/chat/conversations` with the bearer token, parses `201`, is never retried on `503`, and maps `401` to the central handler only; `getConversation(id)` reads `/api/ai/chat/conversations/{encoded id}`, parses messages and `pendingApproval`, retries a `503` within the bounded policy, maps `404` to an `ApiError` with code `NOT_FOUND`, treats an invalid body as `invalidResponse`, and aborts via `signal`; a stream whose terminal `error` is `TOOL_FAILED` delivers the event and then calls `handleUnauthorized()` once; `onOpen` is passed through with the stream's request id; a stream with one invalid `token` frame between valid ones still delivers the rest
- [x] T007 Change `src/shared/api/services/assistant.ts` per T006 and [contracts/assistant-module.md](contracts/assistant-module.md#sharedapiservicesassistantts-change): export `conversationSchema`, `historyMessageSchema`, `conversationDetailSchema` (`messages`, `pendingApproval: approvalRequiredSchema.nullable()`, `role` as a string so unknown roles reach the feature fallback) and the `Conversation`, `ConversationDetail`, `HistoryMessage` types; add `createConversation(options?)` (never retried) and `getConversation(id, options?)` (safe read, bounded retries, default timeout); make `parseAssistantEvent` return `null` and `logger.warn('assistant event skipped', { event })` on invalid data; add `onOpen` to `StreamOptions` and pass it to `streamSse` with the 30 s open and 45 s idle timeouts (R4); after delivering an `error` event with `code === 'TOOL_FAILED'` call `handleUnauthorized()`; update the module doc comment (no "arrive with the assistant stories") and the `approval` path comment to cite A-01 and the infra PR
- [x] T008 [P] Write `src/shared/api/services/assistant.contract.test.ts` per [contracts/assistant-api.md](contracts/assistant-api.md#contract-tests-assistantcontracttestts-new): copy each documented example of `ecommerce-ai/docs/chat-contract.md` as a fixture (`ConversationResponse`, both `ConversationDetailResponse` blocks, both `ErrorBody` examples, and the grounded, replaced, failed, approval-required and decision example streams) and validate each against its schema with exactly its field names; parse every example stream end to end through `createSseParser` + `parseAssistantEvent` and assert exactly one leading `message.start` and one terminal `message.end` or `error` (the decision stream starts with `approval.resolved`)

### Cross-feature invalidation root (R9)

- [x] T009 [P] Extend `src/features/notifications/notificationsKeys.test.ts`: every key still starts with `NOTIFICATIONS_QUERY_ROOT` (`['notifications']`), and `head`, `feed` and `detail` keep their exact values
- [x] T010 [P] Add a `NOTIFICATIONS_QUERY_ROOT` assertion (equals `['notifications']`) to `src/shared/api/services/notifications.contract.test.ts`
- [x] T011 Export `NOTIFICATIONS_QUERY_ROOT = ['notifications'] as const` with a doc comment from `src/shared/api/services/notifications.ts`, and rebuild `notificationsKeys` in `src/features/notifications/notificationsKeys.ts` on it (same pattern as `ordersKeys` on `ORDERS_QUERY_ROOT`) per T009–T010

### Conversation-id store and session wiring (R3, R14, FR-032)

- [x] T012 [P] Write `src/shared/store/assistant.test.ts`: initial `conversationId` is `null`; `openConversation(id)` sets it; `closeConversation()` clears it; `resetAssistantConversation()` clears it; no `localStorage`/`sessionStorage` access (spy)
- [x] T013 Create `src/shared/store/assistant.ts` per T012 and [contracts/assistant-module.md](contracts/assistant-module.md#sharedstoreassistantts-new) (Zustand, memory only, holds no text) and document it in `src/shared/store/README.md`
- [x] T014 [P] Extend `src/app/sessionWiring.test.ts`: the open conversation id is reset on every session start and every session end (`signedOut`, `401`, expiry); existing assertions unchanged
- [x] T015 Call `resetAssistantConversation()` in `onSessionStart` and `onSessionEnd` in `src/app/sessionWiring.ts` per T014 and update its doc comment

### Tokens, icons and time (R16, R8)

- [x] T016 [P] Add `--container-conversation: 780px` next to `--container-page` and `--container-prose` in `src/app/styles.css` (so `max-w-conversation` exists) and document it in the tokens section of `docs/design-system.md`
- [x] T017 [P] Add decorative `SparkIcon`, `StopIcon` and `SendIcon` (`aria-hidden`, same `IconProps` and stroke style as their neighbours) to `src/shared/ui/icons.tsx`, show them in the icons section of `src/app/styleguide/StyleguidePage.tsx` and list them in `docs/design-system.md`
- [x] T018 [P] Extend `src/shared/lib/time.test.ts` with `formatCountdown(ms)`: 581 000 → "9:41"; 60 000 → "1:00"; 59 999 → "1:00" (rounded up to the whole second); 1 000 → "0:01"; 0 and negative → "0:00"; `NaN` → "0:00"
- [x] T019 Add `formatCountdown(ms: number): string` to `src/shared/lib/time.ts` per T018 (existing exports unchanged)

### Header link instead of the placeholder dialog (R2, FR-001)

- [x] T020 [P] Update `src/shared/store/ui.test.ts`: drop the `assistantOpen` / `setAssistantOpen` assertions; the remaining UI state is unchanged
- [x] T021 Remove `assistantOpen` and `setAssistantOpen` from `src/shared/store/ui.ts` per T020 (no dead export left)
- [x] T022 [P] Write or extend the header tests in `src/app/AppLayout.test.tsx` (the header has no own test file): a signed-in header shows a link named "Ask assistant" to `/assistant` (visible word from `sm`, accessible name always "Ask assistant"), it has `aria-current="page"` on `/assistant` only, it is at least 44×44 px (`min-h-11 min-w-11` classes), no placeholder dialog opens anywhere, axe passes
- [x] T023 Change `src/shared/ui/AppHeader.tsx` per T022 and [contracts/assistant-module.md](contracts/assistant-module.md#sharedui-appheadertsx-change): replace `HeaderAccount.assistantOpen` / `onAssistantClick` with `assistantHref: string`, render a router `NavLink` with `SparkIcon` and the word "Ask assistant"; in `src/app/AppLayout.tsx` pass `assistantHref: '/assistant'` and delete the placeholder `Dialog` and its `useUiStore` wiring; update the header entry in `src/app/styleguide/StyleguidePage.tsx` and `docs/design-system.md` (AppHeader props)

### Feature skeleton and lazy route (R2, FR-003)

- [x] T024 [P] Write `src/features/assistant/assistantKeys.test.ts`: `assistantKeys.all` = `['assistant']`; `assistantKeys.conversation(id)` = `['assistant', 'conversation', id]`
- [x] T025 Create `src/features/assistant/assistantKeys.ts` per T024, `src/features/assistant/index.ts` (doc comment "Public surface of the assistant feature: empty, nothing outside the route needs it."), `src/features/assistant/lib/copy.ts` with every string of [contracts/ui.md](contracts/ui.md#copy-all-in-libcopyts) and research R9/R11/R13 as named constants (and small functions for the counter `"{n} / 2000 characters. Shorten your message to send it."`, "Time left {m:ss}", "Expires at {hh:mm}" and "Reference {id}"), `src/features/assistant/AssistantPage.tsx` as a placeholder that renders `h1` "Order assistant", and `src/features/assistant/pages.ts` (doc comment "Lazy route pages of the assistant feature.") exporting `AssistantPage`
- [x] T026 [P] Extend `src/app/routes.test.tsx`: `/assistant` signed out redirects to sign-in with the return path; signed in it renders the heading "Order assistant" and sets the document title "Order assistant · {brand}"; the route module is imported lazily (no static import of `@/features/assistant` in `src/app/routes.tsx` or `src/app/AppLayout.tsx`)
- [x] T027 Add the lazy `assistant` route inside `RequireSession` in `src/app/routes.tsx` per T026 (`lazy: async () => ({ Component: (await import('@/features/assistant/pages')).AssistantPage })`, `errorElement` the existing `RouteError`, document title via the existing route-title mechanism)

**Checkpoint**: Transport, API, contract test, handlers, store, wiring, token, icons, header link
and an empty `/assistant` page are tested; user stories can start.

---

## Phase 3: User Story 1 - Ask about my orders and watch the answer stream in (Priority: P1) 🎯 MVP

**Goal**: `/assistant` shows the empty conversation with starters and "What it can do"; a message
creates the conversation, streams the answer under "Assistant" with plain-language tool chips,
announces the finished answer once, supports Stop, and returns focus to the composer.

**Independent Test**: With `groundedAnswer` mocked, ask "What is the status of my last order?"
and check the user bubble, the "Looked up your orders" chip, progressive text, a single
live-region announcement, Stop, and focus back on the composer (spec US1 scenarios 1–8).

### Tests and pure helpers for User Story 1

- [x] T028 [P] [US1] Write `src/features/assistant/lib/tools.test.ts`: `toolLabel` maps `list_my_orders` and `get_order` → `orders`, `list_products` and `get_product` → `products`, `list_my_notifications` → `notifications`, `cancel_order` → `cancellation`, and `something_new`, `''`, `__proto__`, `constructor` → `other` (no throw); `toolChipText` returns the R13 words for each label
- [x] T029 [P] [US1] Create `src/features/assistant/lib/tools.ts` per T028 (`ToolLabel` type, lookup table read with `Object.hasOwn`, chip text from `copy.ts`)
- [x] T030 [P] [US1] Write `src/features/assistant/lib/markdown.test.ts` per R6: paragraphs on blank lines and line breaks; `**strong**`, `*em*`, `_em_`, `` `code` ``; one level of `- `/`* ` and `1. ` lists; `[text](https://…)` and `http:` links become link nodes; `javascript:`, `data:`, `mailto:` and relative URLs stay literal text; `![alt](https://x/y.png)` stays literal text; `<b>x</b>`, `<script>`, `<img src=x onerror=…>` stay literal text; headings, tables, code fences and nested lists stay literal text; an unclosed `**bold` stays literal; the parse is pure and returns the same AST for the same text
- [x] T031 [US1] Create `src/features/assistant/lib/markdown.ts` per T030: `parseAssistantMarkdown(text): Block[]` producing a tiny AST (`paragraph`, `list` with `ordered`, inline `text`, `strong`, `em`, `code`, `link` with an `href` already checked with `new URL()` for `http:`/`https:`); no regex catastrophic backtracking (linear scans), no dependency
- [x] T032 [P] [US1] Write `src/features/assistant/lib/turn.test.ts` for the answer events (R5): `startAssistantTurn(source)` is `streaming` with empty text; `message.start` records `messageId`; `token` appends text; `tool.call` adds one chip per `callId` (a repeated `callId` adds nothing) with the label from `toolLabel`; `tool.result` (`ok` true or false) changes nothing; `message.end` sets `finished` and keeps `finishReason` for `completed`, `tool_limit`, `tool_loop`, `blocked`, `awaiting_approval` and an unknown reason; `finishTurn(turn, 'stopped')` → `stopped` with text kept; `finishTurn(turn, 'incomplete')` → `incomplete` with text kept; events after a terminal status change nothing; the reducer never mutates its input
- [x] T033 [US1] Create `src/features/assistant/lib/turn.ts` per T032 and [data-model.md](data-model.md#liveturn-reducer-in-useassistantchat): the `LiveTurn`, `UserTurn`, `AssistantTurn` types, `startUserTurn(text)`, `startAssistantTurn(source)`, `applyEvent(turn, event)` (answer events only; other events return the turn unchanged for now) and `finishTurn(turn, ending)`; pure, no React, no I/O

### Conversation read and chat hook for User Story 1

- [x] T034 [P] [US1] Write `src/features/assistant/hooks/useConversation.test.tsx`: no query runs while the id is `null`; with an id it reads `getConversation` under `assistantKeys.conversation(id)`, refetches on mount even when cached, does not refetch on window focus, and the cache entry is gone right after unmount (`gcTime: 0`)
- [x] T035 [US1] Create `src/features/assistant/hooks/useConversation.ts` per T034 (`queryOptions` with `refetchOnMount: 'always'`, `staleTime: Infinity`, `refetchOnWindowFocus: false`, `gcTime: 0`, `enabled: id !== null`)
- [x] T036 [US1] Write `src/features/assistant/hooks/useAssistantChat.test.tsx` (US1 cases, MSW `chatStore`): `should_create_the_conversation_on_the_first_message_and_remember_its_id` (one `POST /conversations` with `{}`, then `POST /messages` with `{ content }`, id in `useAssistantStore`); `should_assemble_an_answer_from_split_frames_and_ignore_unknown_events` (split `byte`, keep-alives, an unknown event and a malformed frame between tokens); `should_show_the_typing_indicator_only_after_300_ms_without_text` (fake timers); `should_announce_the_finished_answer_once` (`announcement` empty while streaming, set once to the final text at `message.end`); `should_stop_the_answer_and_keep_the_partial_text` (`stop()` aborts the request, turn `stopped`, `streaming` false, `announcement` "Answer stopped."); `should_ignore_stop_after_the_answer_finished`; `should_not_send_an_empty_or_whitespace_message`; `should_not_send_a_message_over_2000_characters`; `should_abort_the_stream_on_unmount`; `should_never_retry_a_message` (one request on `503`); `should_focus_the_composer_when_the_reply_finishes` (via `composerRef`); `should_send_the_token_only_in_the_authorization_header`
- [x] T037 [US1] Create `src/features/assistant/hooks/useAssistantChat.ts` per T036 and [contracts/assistant-module.md](contracts/assistant-module.md#useassistantchat-view-model): the `AssistantChat` view model with `view`, `turns` (history + live), `streaming`, `showTyping` (`useDelayedFlag` 300 ms while the streaming turn has no text), `announcement` (cleared then set on the next frame, never from tokens), `send(text)` (trim, 1–2000 characters, `createConversation` when no id — never retried — then `sendMessage` with an `AbortController`, live turns through `useReducer` with `turn.ts`), `stop()`, `composerRef`; a stream that closes without `message.end` or `error` finishes the turn as `incomplete`; logs only `{ event }` / `{ status, code }`; the other members of the interface are added by later stories

### Components for User Story 1

- [x] T038 [P] [US1] Write `src/features/assistant/components/AssistantText.test.tsx`: renders paragraphs, strong, em, code and lists as elements; a link has `target="_blank"`, `rel="noopener noreferrer"` and a visually hidden "(opens in a new tab)"; `<script>`, `<img>` and `![x](y)` appear as literal text and create no `script`/`img` element; `javascript:` links render as text; no element uses `dangerouslySetInnerHTML` (no `innerHTML` set); axe passes
- [x] T039 [P] [US1] Create `src/features/assistant/components/AssistantText.tsx` per T038 (renders `parseAssistantMarkdown` memoised by text, `max-w-prose break-words`)
- [x] T040 [P] [US1] Write `src/features/assistant/components/UserMessage.test.tsx` and create `src/features/assistant/components/UserMessage.tsx`: an `<li>` right-aligned, `bg-ink text-paper rounded-panel`, max 80% width, `whitespace-pre-wrap break-words`, the text as a text node with a visually hidden "You said:" prefix; markup in the text is literal; axe passes
- [x] T041 [P] [US1] Write `src/features/assistant/components/ToolChip.test.tsx` and create `src/features/assistant/components/ToolChip.tsx`: one non-interactive item per chip with an `aria-hidden` icon and the R13 words, never the tool name, arguments or result; axe passes
- [x] T042 [P] [US1] Write `src/features/assistant/components/TypingIndicator.test.tsx` and create `src/features/assistant/components/TypingIndicator.tsx`: text "Assistant is writing…" always present; the animated dots are `aria-hidden` and only `motion-safe:`; axe passes
- [x] T043 [US1] Write `src/features/assistant/components/AssistantMessage.test.tsx` and create `src/features/assistant/components/AssistantMessage.tsx`: an `<li>` with the visible label "Assistant", the chips in `<ul aria-label="What the assistant did">`, `AssistantText`, `aria-busy="true"` while streaming, the "Stopped" marker for `stopped` and "Incomplete" for `incomplete` (icon + word); `tool_limit`, `tool_loop` and `blocked` look like any finished answer; axe passes in streaming, finished, stopped and incomplete states
- [x] T044 [P] [US1] Write `src/features/assistant/components/Starters.test.tsx` and create `src/features/assistant/components/Starters.tsx`: three buttons with the exact starter texts, each at least 44×44 px, calling `onPick(text)`; axe passes
- [x] T045 [P] [US1] Write `src/features/assistant/components/CapabilitiesPanel.test.tsx` and create `src/features/assistant/components/CapabilitiesPanel.tsx`: `<aside aria-labelledby>` with the h2 "What it can do" and the four list items of [contracts/ui.md](contracts/ui.md#layout); axe passes
- [x] T046 [US1] Write `src/features/assistant/components/Composer.test.tsx` and create `src/features/assistant/components/Composer.tsx`: a `textarea` labelled "Message the assistant" (`ref` from `composerRef`); Enter sends, Shift+Enter inserts a new line, Enter during IME composition (`isComposing`) never sends; whitespace-only does nothing; over 2000 characters shows "{n} / 2000 characters. Shorten your message to send it." in danger and blocks Send; the field is disabled only while a send is in flight; "Send" (`SendIcon`) becomes "Stop" (`StopIcon`) while streaming and Stop is reachable by Tab; the text is cleared only when `onSend` resolves `'sent'` and kept on `'blocked'` or `'refused'`; the note "The assistant can make mistakes. Check order details on the Orders page before you rely on them." is always shown under it; buttons 44×44 px; axe passes
- [x] T047 [US1] Create `src/features/assistant/components/ConversationView.tsx` with `src/features/assistant/components/ConversationView.test.tsx`: an `<ol>` without `role="log"` or `aria-live` that renders `UserMessage` / `AssistantMessage` per turn in order and the `TypingIndicator` when `showTyping`; axe passes
- [x] T048 [US1] Build `src/features/assistant/AssistantPage.tsx`: `PageShell` with the h1 "Order assistant", a conversation column `max-w-conversation`, the side `CapabilitiesPanel` beside it from `md` and stacked below it under `md`; the empty view shows the intro "Ask about your orders, products or notifications.", `Starters` and the composer; one visually hidden polite `role="status"` region bound to `announcement`; no horizontal scroll at 360 px
- [x] T049 [US1] Write `src/features/assistant/AssistantPage.test.tsx` (US1 cases): `should_open_with_an_empty_conversation_starters_and_capabilities`; `should_send_a_starter_and_show_it_in_the_user_bubble`; `should_show_a_plain_chip_and_stream_the_answer_under_the_assistant_label`; `should_announce_the_finished_answer_once_not_each_fragment`; `should_return_focus_to_the_composer_after_the_reply`; `should_stop_the_answer_and_mark_it_stopped`; `should_render_formatting_from_the_allowlist_only`; axe in the empty and streaming states

**Checkpoint**: US1 works end to end with mocked streams; it is the MVP.

---

## Phase 4: User Story 2 - Approve or decline an order cancellation (Priority: P1)

**Goal**: An `approval.required` event shows an inline "Cancel order" card with order id, status,
total and a live countdown; only its buttons decide, exactly once; outcomes are neutral, done or
warning, never guessed; a cancelled or unconfirmed result invalidates orders and notifications.

**Independent Test**: With `approvalRequired` and `decisionStream(outcome)` mocked, check the
card contents, the countdown, both decisions, expiry, a failed decision call, a cut decision
stream, a double click and a typed "yes" (spec US2 scenarios 1–10).

### Shared primitive: ApprovalCard (R8)

- [x] T050 [US2] Rewrite `src/shared/ui/ApprovalCard.test.tsx` for the controlled card per [contracts/assistant-module.md](contracts/assistant-module.md#shareduiapprovalcardtsx-change), keeping the existing cases that still apply and renaming the failed-tone case: title, summary and labels as given; buttons enabled only in `waiting`; `should_call_the_handler_once_for_two_clicks_in_one_frame` (internal latch); only "decline" shown when `onApprove` is omitted; "Time left 9:41" is `aria-hidden` and the accessible text is "Expires at {hh:mm}"; "One minute left to decide." is announced once at 60 s; `onExpire` is called exactly once at 0 and never again; `should_close_as_expired_from_the_expiry_time_after_the_tab_returns` (`vi.setSystemTime` jump past the expiry while hidden, then focus returns → `onExpire` once); an expiry already in the past or unparsable calls `onExpire` on first render; `checking` shows "Checking what happened…"; `failed` shows the error text, the reference and "Retry" in a `role="alert"` danger block; `closed` shows the outcome with tone `done`, `neutral` or `warning` (colour + icon + word, `neutral` never uses danger styling) on a `tabIndex={-1}` line given to `outcomeRef`; the built-in expired copy is "Not approved. Nothing was changed."; buttons stack full width below `sm` and are 44×44 px; axe passes in every phase and tone
- [x] T051 [US2] Rework `src/shared/ui/ApprovalCard.tsx` per T050 (`ApprovalPhase`, `ApprovalOutcome` with `warning` instead of `failed`, `error`, `outcomeRef`, `onExpire`, optional `now` for tests defaulting to `useNow(1000)`, countdown via `formatCountdown`, render only); fix any caller of the old `failed` tone
- [x] T052 [US2] Update `src/app/styleguide/StyleguidePage.tsx` (ApprovalCard in waiting, under one minute, sending, checking, failed, closed done/neutral/warning, and the unknown-action variant) and the ApprovalCard section of `docs/design-system.md` (props, phases, tones, countdown and the WCAG 2.2.1 essential-exception note)

### Outcomes and reducer (R9)

- [x] T053 [P] [US2] Write `src/features/assistant/lib/outcome.test.ts` covering every row of the R9 table: `outcomeForResolved('cancelled' | 'rejected' | 'not_cancellable' | 'failed' | 'withdrawn' | '')` → text, tone and `invalidate`; `outcomeForRefusal(410 APPROVAL_EXPIRED)` → neutral, no invalidate; `outcomeForRefusal(409 APPROVAL_ALREADY_DECIDED)` → "This action was already decided.", neutral, invalidate; `outcomeForExpiry()` → neutral; `outcomeForUnknownAfterReconcile()` → "This action was decided. Check the Orders page for the result.", warning, invalidate
- [x] T054 [P] [US2] Create `src/features/assistant/lib/outcome.ts` per T053 (text from `copy.ts`; pure)
- [x] T055 [US2] Extend `src/features/assistant/lib/turn.test.ts` and `src/features/assistant/lib/turn.ts` with the approval events: `approval.required` attaches an `ApprovalState` in `waiting` with the request; `approval.resolved` for the matching id sets `closed` and the outcome from `outcome.ts` (another id changes nothing); add pure transitions `setApprovalPhase`, `failApproval(error)`, `closeApproval(outcome)` and `reopenApproval(note)` with the transition rules of [data-model.md](data-model.md#approvalstate)

### Chat hook: decide, latch, expiry, reconcile, typed-approval guard (R9, R10)

- [x] T056 [US2] Extend `src/features/assistant/hooks/useAssistantChat.test.tsx` (US2 cases): `should_show_an_approval_card_without_changing_the_order`; `should_not_send_a_typed_message_while_an_approval_is_waiting` ("yes" and "what's my order?" both blocked, no request, `composerNote` `'useCard'`, `send` resolves `'blocked'`); `should_send_exactly_one_decision_for_a_double_click` (two `decide` calls → one request with body exactly `{"decision":"approve"}`); `should_keep_the_order_with_a_neutral_outcome_and_stream_the_follow_up`; `should_invalidate_orders_and_notifications_after_a_cancellation` (spy on `invalidateQueries` with `ORDERS_QUERY_ROOT` and `NOTIFICATIONS_QUERY_ROOT`); `should_invalidate_when_the_cancellation_could_not_be_confirmed`; `should_close_as_not_cancellable`; `should_close_neutral_when_the_service_says_expired` (410); `should_close_neutral_when_already_decided` (409); `should_close_neutral_on_local_expiry_without_a_request`; `should_show_retry_and_no_outcome_when_the_decision_is_refused` (503 → `failed`, latch released, `retryDecision` sends the same decision once more); `should_read_the_conversation_back_when_the_decision_stream_is_cut` (still pending → `waiting` with "We couldn't send your decision. Try again."; gone → warning outcome and invalidation; read fails → `failed`, Retry re-reads and sends no decision); `should_reconcile_when_stop_is_pressed_during_a_decision`; `should_show_the_note_and_resync_on_approval_pending` (409 from the service brings the card in); `should_move_focus_to_the_outcome_after_a_decision` (not on expiry); `should_never_log_approval_or_order_ids`
- [x] T057 [US2] Extend `src/features/assistant/hooks/useAssistantChat.ts` per T056: `approvalOpen`, `composerNote`, `decide(approvalId, decision)` with a synchronous `useRef<Set<string>>` latch taken before any await, `decideApproval` feeding a new `source: 'decision'` live turn, outcome mapping via `outcome.ts`, invalidation with `queryClient.invalidateQueries({ queryKey: ORDERS_QUERY_ROOT })` and `NOTIFICATIONS_QUERY_ROOT`, `retryDecision`, `expire`, the uncertain path (`checking` → resync: `refetch` the conversation, then clear live turns; still pending → reopen, gone → warning outcome, read fails → `failed` with Retry re-reading), `send()` blocked while a card is `waiting | sending | checking`, `409 APPROVAL_PENDING` → note + resync, `outcomeRef` focus after a decision outcome (expiry excluded) that the follow-up answer does not take back

### Components for User Story 2

- [x] T058 [US2] Write `src/features/assistant/components/CancelOrderApproval.test.tsx` and create `src/features/assistant/components/CancelOrderApproval.tsx`: maps `ApprovalState` to `ApprovalCard` props — title "Cancel order", summary "Order" (full id, `break-all`), "Status" (`StatusBadge`, unknown status → its neutral fallback), "Total" (`formatAmount`, "Total unknown" when `totalAmount` is `null`, never a currency), "Approve cancellation" (danger) and "Keep the order"; an unknown `action` shows title "Proposed action", "The assistant proposed an action this page can't show." and only "Don't approve"; phase, outcome, error and callbacks passed through; axe passes for cancel, unknown action, total unknown and each phase
- [x] T059 [US2] Render the turn's approval with `CancelOrderApproval` inside `src/features/assistant/components/AssistantMessage.tsx` (below the text), wire `decide`, `retryDecision`, `expire` and `outcomeRef` through `ConversationView` and `AssistantPage`, and show the composer note "Use the buttons on the card to approve or keep the order." (`role="status"`) in `Composer` when `composerNote` is `'useCard'`; extend `AssistantMessage.test.tsx` and `Composer.test.tsx`
- [x] T060 [US2] Extend `src/features/assistant/AssistantPage.test.tsx` (US2 cases): `should_show_the_card_with_order_status_total_and_time_left`; `should_point_to_the_card_when_yes_is_typed`; `should_keep_the_order_and_show_a_neutral_outcome`; `should_cancel_the_order_after_approval_and_focus_the_outcome`; `should_disable_the_buttons_when_the_countdown_reaches_zero`; `should_show_retry_without_an_outcome_when_the_decision_fails`; keyboard-only approve and decline (Tab to the buttons, Enter); axe in the approval waiting and each closed tone
- [x] T061 [P] [US2] Write `docs/adr/0004-approval-ux-for-assistant-actions.md` per R17 (status Accepted, 2026-12-03: only the card's buttons decide; typed text never does; single use with a double latch; countdown from `expiresAt` and the WCAG 2.2.1 essential exception; neutral reject and expiry; uncertain results reconciled by reading back, never by blind retry; invalidation, not optimistic updates; a page rather than a panel, so no focus trap) and replace the "Reserved" row in `docs/adr/README.md`

**Checkpoint**: US1 and US2 work; no order changes unless "Approve cancellation" is pressed.

---

## Phase 5: User Story 3 - Understand failures and limits in plain words (Priority: P2)

**Goal**: Every refusal and stream error becomes a plain message with a next step, a retry time
where known, and a copyable reference id; the rest of the app keeps working.

**Independent Test**: With `refusal(...)` and `failedAnswer(...)` mocked, trigger each failure
kind and check the copy, the next step, the retry time, the reference and that /orders,
/products and /notifications still load (spec US3 scenarios 1–7).

- [x] T062 [P] [US3] Write `src/features/assistant/lib/failure.test.ts` covering every row of R11: `toFailure` from an `ApiError` (`429` with and without `Retry-After`, `503`, other 5xx, `403`, `404`, `409 STREAM_ACTIVE`, `409 CONVERSATION_FULL`, `409 APPROVAL_PENDING`, `413`, `422`, invalid response, network, timeout, unknown) and from an `error` event (`RATE_LIMITED`, `BUDGET_EXCEEDED` user and global, `LLM_UNAVAILABLE`, `INTERNAL`, `TOOL_FAILED` → `sessionExpired`, unknown code → `unavailable`), keeping the reference (`ApiError.requestId` or the stream request id); `formatRetryAfter`: 1 → "1 second", 45 → "45 seconds", 60 → "1 minute", 61 → "2 minutes", 3 600 → "about 1 hour", 7 200 → "about 2 hours", `undefined` → "in a little while" phrasing
- [x] T063 [P] [US3] Create `src/features/assistant/lib/failure.ts` per T062 (`AssistantFailure`, `toFailure`, `formatRetryAfter`; never copies the service `message`)
- [x] T064 [US3] Extend `src/features/assistant/lib/turn.test.ts` and `src/features/assistant/lib/turn.ts` with the `error` event: sets `failed`, the failure from `toFailure` (with the turn's request id) and keeps the partial text
- [x] T065 [P] [US3] Write `src/features/assistant/components/AssistantFailureAlert.test.tsx` and create `src/features/assistant/components/AssistantFailureAlert.tsx`: the `Alert` primitive with the copy for each `kind` (rate limit with "in {time}" / "in a little while"; usage limit and unavailable with "Orders, products and notifications still work."; "Connection lost."; busy; full with "Start a new conversation"; invalid message), `role="alert"` only for `unavailable` and `usageLimit`, the next-step button per R11, "Reference {id}" with a "Copy reference" button (clipboard mocked) when a reference exists; no code or service text ever rendered; axe passes for every kind
- [x] T066 [US3] Extend `src/features/assistant/hooks/useAssistantChat.test.tsx` (US3 cases): `should_keep_the_text_and_show_the_retry_time_when_rate_limited`; `should_say_the_usage_limit_was_reached_without_a_reset_time`; `should_offer_try_again_when_the_assistant_is_unavailable` (`tryAgain` resends the same text once, user-initiated); `should_mark_the_answer_incomplete_and_resync_when_the_connection_is_lost` (the text goes back to the composer only if the read shows no reply); `should_hand_an_expired_session_to_the_central_handler` (`401` and `TOOL_FAILED`, nothing else shown); `should_show_busy_full_and_invalid_message_with_their_next_step`; `should_show_the_reference_from_the_stream_request_id` (via `onOpen`); `should_keep_the_text_when_creating_the_conversation_fails`
- [x] T067 [US3] Extend `src/features/assistant/hooks/useAssistantChat.ts` per T066: `pendingFailure` for pre-stream refusals (`send` resolves `'refused'`, the composer keeps the text), per-turn failures from the reducer with the request id captured in `onOpen`, `tryAgain()` per R11 (resend for `unavailable`/`busy`, resync first for `connectionLost`), `full` → `newConversation` next step (stub until T075 if needed), logs `{ kind }` only
- [x] T068 [US3] Render `AssistantFailureAlert` inside a failed turn in `src/features/assistant/components/AssistantMessage.tsx` (with the "Incomplete" marker) and above the composer for `pendingFailure` in `src/features/assistant/AssistantPage.tsx`; extend `src/features/assistant/AssistantPage.test.tsx` with `should_show_plain_messages_and_no_codes_for_each_failure` (no `RATE_LIMITED`, `BUDGET_EXCEEDED` or service message text in the page) and axe in each failure state
- [x] T069 [US3] Extend `src/app/routes.test.tsx` with `should_keep_orders_products_and_notifications_working_when_the_assistant_fails` (assistant answers `503` and a failing stream; navigating to /orders, /products and /notifications renders them normally) (FR-031)

**Checkpoint**: Every failure category shows plain words and a next step; other screens unaffected.

---

## Phase 6: User Story 4 - Replaced answers (Priority: P2)

**Goal**: A `message.replaced` event leaves only the replacement and the note in state, page and
accessibility tree, and the announcement contains only them.

**Independent Test**: With `replacedAnswer(original, replacement)` mocked, the original text is
found 0 times in the page and the accessibility tree (spec US4, SC-005).

- [x] T070 [US4] Extend `src/features/assistant/lib/turn.test.ts` and `src/features/assistant/lib/turn.ts` with `message.replaced`: `text` becomes the replacement and `replaced` is `true`; the original is not present anywhere in the returned turn (`JSON.stringify` check); tokens arriving after a replacement are ignored; history messages with `finishReason: 'replaced'` map to `replaced: true` in `historyToTurns` once it exists (T073)
- [x] T071 [US4] Show the note "This answer was replaced because it could not be verified." (icon + word) under the text in `src/features/assistant/components/AssistantMessage.tsx` when `replaced`, and set the announcement to the replacement plus the note in `src/features/assistant/hooks/useAssistantChat.ts`; extend `AssistantMessage.test.tsx` and `useAssistantChat.test.tsx` (`should_announce_only_the_replacement_and_the_note`)
- [x] T072 [US4] Extend `src/features/assistant/AssistantPage.test.tsx` with `should_remove_the_original_text_from_the_page_and_the_accessibility_tree` (`document.body.textContent` and the accessible names in the tree never contain the original) and `should_show_a_refusal_as_a_normal_answer` (finish reason `blocked`); axe in the replaced state

**Checkpoint**: Replaced answers leave no trace of the original.

---

## Phase 7: User Story 5 - Conversation lifecycle (Priority: P3)

**Goal**: The open conversation is read back when returning in the same session (including a
waiting approval), "New conversation" restarts it (confirmed while streaming), a missing
conversation shows "Conversation not found", and no message text reaches browser storage.

**Independent Test**: Start a conversation, navigate away and back, see the history read back;
press "New conversation" during a reply and confirm; check storage holds no text (spec US5).

- [x] T073 [US5] Extend `src/features/assistant/lib/turn.test.ts` and `src/features/assistant/lib/turn.ts` with `historyToTurns(detail)`: user and assistant messages in order as finished turns, `finishReason: 'replaced'` → `replaced: true`, an unknown `role` skipped (the caller logs `{ role: 'unknown' }`), `pendingApproval` attached in `waiting` to the last assistant turn (or a new empty assistant turn when there is none)
- [x] T074 [US5] Extend `src/features/assistant/hooks/useAssistantChat.test.tsx` (US5 cases): `should_read_back_the_history_and_a_waiting_approval_on_return`; `should_show_loading_only_after_300_ms`; `should_show_not_found_for_an_unknown_or_foreign_conversation` (`404` → `view: 'notFound'`); `should_show_a_read_error_with_try_again` (`reloadConversation`); `should_start_a_new_conversation_and_clear_the_id`; `should_abort_the_stream_when_a_new_conversation_starts`; `should_clear_live_turns_once_the_resync_arrives` (no duplicate turns)
- [x] T075 [US5] Extend `src/features/assistant/hooks/useAssistantChat.ts` per T074: `view` derived per [data-model.md](data-model.md#page-view-state-derived-in-useassistantchat) from `useConversation`, `turns` = `historyToTurns` + live turns, `newConversation()` (abort, `closeConversation()`, clear live turns, focus the composer), `reloadConversation()`; `notFound` clears nothing until the customer chooses to start again
- [x] T076 [P] [US5] Write `src/features/assistant/components/NewConversationDialog.test.tsx` and create `src/features/assistant/components/NewConversationDialog.tsx` with the `Dialog` primitive: title "Start a new conversation?", body "The answer being written will stop.", "Start new conversation" (danger) and "Keep this conversation"; Escape keeps; focus returns to "New conversation"; axe passes
- [x] T077 [US5] Wire the "New conversation" button (next to the h1) in `src/features/assistant/AssistantPage.tsx`: no dialog when nothing streams, the dialog while streaming; add the loading skeleton shaped like two bubbles (after 300 ms), the not-found state ("Conversation not found", "It may have been removed. Start a new one to keep asking.", "Start a new conversation") and the read-error `ErrorState` ("We couldn't load this conversation." + "Try again"); extend `src/features/assistant/AssistantPage.test.tsx` with `should_ask_before_starting_a_new_conversation_while_streaming`, `should_start_a_new_conversation_without_asking_when_idle`, `should_offer_a_new_conversation_when_not_found`, `should_write_no_message_text_to_browser_storage` (spies on `localStorage`, `sessionStorage`, `indexedDB.open`), and axe in loading, not-found and read-error states

**Checkpoint**: All five stories work independently with mocked network.

---

## Phase 8: Polish & Cross-Cutting Concerns

**Purpose**: E2E for the critical flow, documentation, bundle check, real-stack acceptance.

- [x] T078 [P] Create `e2e/support/assistant.ts`: `page.route` helpers that answer the chat calls with complete SSE bodies (grounded answer, approval required, decision streams per outcome, replaced answer, budget exceeded), a stateful pending order that flips to `CANCELLED` in the orders mock (`e2e/support/orders.ts`) after an approve, and empty notifications (`e2e/support/notifications.ts`); fake ids and text only
- [x] T079 Write `e2e/assistant.spec.ts` with `page.clock` and axe (`e2e/support/a11y.ts`): ask → chip → answer; approve → "Order cancelled." → /orders shows Cancelled without reload (SC-003); keep → neutral outcome; typed "yes" blocked; expiry closes the card; budget exceeded; replaced answer leaves no original text; keyboard-only ask, stop, approve and decline (SC-007); 360 px with no horizontal scroll; `localStorage`, `sessionStorage` and IndexedDB hold none of the test message text (SC-009); the decision body is `{"decision":"approve"}` and no URL contains `token`; run `npm run e2e`
- [x] T080 [P] Update `docs/api-assumptions.md`: A-01 progress (infra PR `chore/gateway-ai-approval-route` opened, resolved on merge), and new rows A-24 (approval outcome set), A-25 (`Retry-After` readable through the gateway) and A-26 (`TOOL_FAILED` treated as an expired session) as worded in research "Open items"
- [x] T081 [P] Update `src/features/README.md` (the assistant feature, its eager/lazy split and its use of `ORDERS_QUERY_ROOT` / `NOTIFICATIONS_QUERY_ROOT`), `src/shared/api/README.md` (`onOpen`, `createConversation`, `getConversation`, skipped invalid events, `TOOL_FAILED`, `NOTIFICATIONS_QUERY_ROOT`) and the feature list in `README.md`
- [x] T082 Run `npm run check` and confirm in the build output a lazy `assistant` chunk ≤ 100 kB gzipped and an initial bundle no larger than before (SC-008); grep `src/` for `dangerouslySetInnerHTML`, `console.`, `localStorage`, `sessionStorage` in the assistant feature (none) and for imports of `@/features/` inside `src/features/assistant` (none)
- [x] T083 Run the [quickstart.md](quickstart.md) real-stack steps 1–12 and the accessibility spot checks once the T002 infra PR is merged (SC-001 to SC-004), and capture the PR screenshots listed in quickstart §5 (empty, streaming with a chip, card waiting, each outcome, replaced, budget exceeded, not found, 360 px, and the approve → Orders recording)
  - Progress 2026-12-03: infra PR #27 merged (gateway answers `401`, not `404`). Real-stack run with Playwright against a model-backed `ai` container: steps 2–12 and 360 px pass (13/13; first text after 1.7 s, SC-001; card with order, Pending, total and "Time left 10:00"; typed "yes" not sent; keep → neutral outcome focused; approve → "Order cancelled." focused and Orders shows Cancelled without reload, SC-003; decision bodies exactly `{"decision":"reject"}` / `{"decision":"approve"}`; no message text in storage; no token in URLs; plain "not available" message with `ai` stopped). Found: ecommerce-ai streams a gatekeeper replacement as a `token` without `message.replaced` (A-27); history skipped empty assistant messages fixed. Reduced motion checked by hand (dots static with `prefers-reduced-motion: reduce`, pulsing without). Screen-reader check (NVDA) and the approve → Orders recording done by hand.

---

## Dependencies & Execution Order

### Phase dependencies

- **Setup (Phase 1)**: none. T002 runs in the other repository in parallel with everything and
  blocks only T083.
- **Foundational (Phase 2)**: after T001; blocks every user story.
- **US1 (Phase 3)**: after Phase 2. It is the base the other stories render into.
- **US2 (Phase 4)**: after US1 (the card renders inside `AssistantMessage`, decisions use the hook
  and reducer). T050–T054 and T061 can start right after Phase 2.
- **US3 (Phase 5)**: after US1; independent of US2 except T067's decision-refusal copy reusing
  `failure.ts` (T057 may use a temporary inline mapping until T063 lands, or US3's T062–T063 can
  be pulled before T057).
- **US4 (Phase 6)**: after US1; independent of US2 and US3.
- **US5 (Phase 7)**: after US1; T073 attaches `pendingApproval`, so its card rendering needs US2.
- **Polish (Phase 8)**: after the stories it covers; T079 needs US1–US5.

### Within each story

- Tests first, see them fail, then the code.
- `lib/*` (pure) → hooks → components → page.
- `turn.ts`, `useAssistantChat.ts`, `AssistantMessage.tsx` and `AssistantPage.tsx` are touched in
  several stories: never in parallel with each other's tasks.

## Parallel Opportunities

- Phase 2: T003, T005, T006, T008, T009, T010, T012, T014, T016, T017, T018, T020, T022, T024 and
  T026 are all different files.
- US1: T028/T029 (tools), T030 (markdown test), T032 (turn test), T034 (query hook test), and
  the components T038–T042, T044, T045 in parallel.
- US2: T053/T054 (outcome) and T061 (ADR) in parallel with the ApprovalCard work T050–T052.
- US3: T062/T063 (failure) and T065 (alert) in parallel.
- Polish: T078, T080 and T081 in parallel.

### Parallel example: User Story 1

```text
Task: "T028 Write src/features/assistant/lib/tools.test.ts"
Task: "T030 Write src/features/assistant/lib/markdown.test.ts"
Task: "T032 Write src/features/assistant/lib/turn.test.ts (answer events)"
Task: "T034 Write src/features/assistant/hooks/useConversation.test.tsx"
Task: "T040 UserMessage test + component"
Task: "T041 ToolChip test + component"
Task: "T044 Starters test + component"
Task: "T045 CapabilitiesPanel test + component"
```

### Parallel example: User Story 2

```text
Task: "T050 Rewrite src/shared/ui/ApprovalCard.test.tsx"   (then T051, T052)
Task: "T053 Write src/features/assistant/lib/outcome.test.ts" (then T054)
Task: "T061 Write docs/adr/0004-approval-ux-for-assistant-actions.md"
```

## Implementation Strategy

### MVP first (User Story 1)

1. Phase 1 and Phase 2.
2. Phase 3 (US1): ask, stream, chips, announce, Stop.
3. Stop and validate with `npx vitest run src/features/assistant` and the US1 page tests.

### Incremental delivery

1. US1 → the assistant answers questions.
2. US2 → the human-in-the-loop cancellation (the story's core acceptance; principle III).
3. US3 → plain failures and limits.
4. US4 → replaced answers.
5. US5 → read back, New conversation, not found.
6. Polish → e2e for the critical flow, docs, bundle check, real-stack acceptance after the infra
   PR.

Each step keeps `npm run check` green and is committed as `feat(US-06): …`.
