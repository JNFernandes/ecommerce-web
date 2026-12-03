# Implementation Plan: US-06 Assistant panel with human approval

**Branch**: `feature/US-06-assistant-approval` | **Date**: 2026-12-03 | **Spec**: [spec.md](spec.md)

**Input**: Feature specification from `specs/006-assistant-approval/spec.md`

## Summary

A signed-in customer opens `/assistant` from the header's "Ask assistant" link and chats with the
order assistant. Answers stream in over the existing fetch-based SSE client, tool activity shows
as plain-language chips, and formatting is rendered through a small allowlist renderer that never
produces markup. A proposed cancellation appears as an inline `ApprovalCard` with the order id,
status, total and a live countdown. Only its two buttons decide, a latch guarantees one decision,
and typed text is never sent while a card waits.

Server state stays in TanStack Query: the conversation read back by id, kept fresh on mount and
dropped from memory on leave. The open conversation id lives in a memory-only Zustand store, reset
on every session start and end. The current stream's events are folded into "live turns" by a pure
reducer. A **resync** (re-read, then drop the live turns) replaces guessing whenever the result is
uncertain: a connection lost, Stop during a decision, a decision stream cut before
`approval.resolved`. A confirmed or unconfirmed cancellation invalidates the orders and
notifications caches, and nothing is optimistic.

The decision endpoint goes through the gateway. Its missing route (A-01) comes from a separate
ecommerce-infra chore PR (Clarifications, 2026-12-03). Mocked tests do not depend on it.

Details: [research.md](research.md) (R1–R17) · [data-model.md](data-model.md) ·
[contracts/](contracts/) · [quickstart.md](quickstart.md).

## Technical Context

**Language/Version**: TypeScript ~6.0 (strict, `noUncheckedIndexedAccess`), Node ≥ 24.

**Primary Dependencies**: React 19, React Router 8 (lazy route), TanStack Query 5 (`useQuery`,
`invalidateQueries`), Zustand 5 (new conversation-id store), zod 4, Tailwind CSS 4, the existing
`streamSse` transport. **No new dependency**: the Markdown allowlist renderer is in-house (R6).

**Storage**: N/A. The conversation is in TanStack Query (`gcTime: 0`), the live turns are in the
hook's reducer, and the conversation id is in memory (Zustand). Nothing goes to browser storage
(FR-036).

**Testing**: Vitest, Testing Library, vitest-axe, MSW (stateful chat handlers + a chunked SSE
response builder), fake timers / `vi.setSystemTime` for the 300 ms indicator and the countdown.
The contract test covers every documented chat example. Playwright `e2e/assistant.spec.ts` uses
`page.route` SSE bodies, `page.clock` and axe.

**Target Platform**: Evergreen browsers, same origin: `/api/ai/chat/conversations[/{id}]`,
`/messages` (routed) and `/approvals/{approvalId}` (routed by the infra PR, R1).

**Project Type**: Single-page web application (frontend only).

**Performance Goals**: First words and a chip within 5 s on the local stack (SC-001). Each
finished answer is announced once. The assistant chunk is ≤ 100 kB gzipped (expected 15–25 kB).
The initial bundle does not grow; it shrinks slightly as the placeholder dialog goes (SC-008).

**Constraints**: Documented contract only: no items on the card, no reset time for the budget,
one merged rate-limit refusal. The token goes in the header only. Messages and decisions are
never retried automatically, and invalid events are skipped. No `dangerouslySetInnerHTML`. No
message text in logs or storage. WCAG 2.2 AA, 44×44 px, 360 px, reduced motion.

**Scale/Scope**: 1 new screen (`/assistant`) with about 13 components and 2 hooks. 2 new API
functions (`createConversation`, `getConversation`), 1 changed parser rule and 1 transport hook
(`onOpen`). 1 new store, 1 reworked primitive (`ApprovalCard`), 1 changed primitive
(`AppHeader`), 3 icons, 1 token. ADR 0004. 3 new assumptions (A-24 to A-26) plus progress on
A-01. 1 e2e spec. 1 cross-repo chore (ecommerce-infra route).

No NEEDS CLARIFICATION remain: FR-040 was answered in Clarifications (2026-12-03), and the
technical choices are R1–R17.

## Constitution Check

_GATE: Must pass before Phase 0 research. Re-checked after Phase 1 design (below)._

| #    | Principle                | How this plan complies                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 | Status |
| ---- | ------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------ |
| I    | Layered architecture     | Screens, components and hooks in `features/assistant`, with one key factory (`assistantKeys`). Components render; `useAssistantChat` owns streams, the latch, invalidation and resync. Cross-feature invalidation uses `ORDERS_QUERY_ROOT` / new `NOTIFICATIONS_QUERY_ROOT` from `shared/api`, never another feature. Conversation in Query, id in `shared/store/assistant`, composer text local, live stream events in the hook's reducer (not copies of fetched data, R3).                                                                                                                                                                           | ✅     |
| II   | Security first           | All HTTP through `shared/api`. Token in the header only (`streamSse`), ids encoded in paths. `401` and the stream's `TOOL_FAILED` go only to `handleUnauthorized`. Assistant text is rendered via the allowlist AST as React elements: no raw HTML or images, links `http(s)` only with `noopener noreferrer` (R6). Single origin: the decision route goes through the gateway (R1), with no dev rewrite.                                                                                                                                                                                                                                              | ✅     |
| III  | Assistant & HITL         | Every documented event is handled and unknown ones ignored (R5). "Assistant" label on every answer, and the mistakes note under the composer. Approval card names the action, target and the event's exact details, shows the expiry, and offers approve and decline. Only the buttons decide, and the body is `{decision}` only. Typed text is blocked while a card waits (R10). Single use with a double latch. Reject and expiry are neutral. `message.replaced` drops the original from state, page and accessibility tree. Chips are plain words. Limits show when to retry, failures stay on this route, and no content goes to storage or logs. | ✅     |
| IV   | Reliability & live state | Every call has a timeout and an abort (30 s open, 45 s idle, aborted on unmount, Stop, New conversation and session end). Only `getConversation` retries. A cancellation is never optimistic: the outcome comes from `approval.resolved`, and uncertainty is resolved by reading back, not by retrying (R9). Invalidation makes Orders and Notifications current on next view.                                                                                                                                                                                                                                                                         | ✅     |
| V    | API contracts            | Only documented endpoints, fields and events, all zod-validated. Invalid REST → error state, invalid event → skipped (FR-038). Unknown `action`, `outcome`, `finishReason`, `role` and `status` → neutral fallbacks. Gaps A-24 to A-26 recorded, and A-01 progress. Amount via `formatAmount` (A-06/A-16).                                                                                                                                                                                                                                                                                                                                             | ✅     |
| VI   | Design system            | `ApprovalCard` reworked (phases, countdown, `warning` tone, error slot), `AppHeader` link, 3 icons, `--container-conversation` token. Each has tests, a `/styleguide` entry and `docs/design-system.md` in the same PR. Statuses use colour + icon + word. No hex, arbitrary px or inline styles.                                                                                                                                                                                                                                                                                                                                                      | ✅     |
| VII  | UX quality               | Four states plus not-found, per-turn and pre-stream errors ([ui.md](contracts/ui.md)). Skeleton after 300 ms. Plain copy with a next step. The destructive "New conversation" mid-stream is confirmed in a `Dialog`. The action name holds through the flow ("Approve cancellation" → "Order cancelled."). No layout shift from streaming: the column grows downward.                                                                                                                                                                                                                                                                                  | ✅     |
| VIII | Accessibility            | Semantic `ol`, labelled composer, polite status region set once per finished answer, `aria-busy` while streaming. Focus to the composer after replies and to the outcome after decisions. The keyboard order is defined. 44 px targets, 360 px, reduced motion. Axe in every state (component + e2e). The countdown uses the WCAG 2.2.1 _essential_ exception with a one-minute warning (R8, ADR 0004). The page is not an overlay panel, so no focus trap (R2).                                                                                                                                                                                       | ✅     |
| IX   | Performance              | Lazy `assistant` chunk; the header carries only a link. No new dependency (≈ 2 kB renderer instead of about 40 kB of Markdown libraries).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              | ✅     |
| X    | Observability & privacy  | Logger only, with `{event}`, `{status, code}` and `{kind}` fields: never text, order or approval ids. The reference id is shown from the response or stream `X-Request-Id`, with Copy.                                                                                                                                                                                                                                                                                                                                                                                                                                                                 | ✅     |
| XI   | Coverage                 | Each new or changed module has happy and edge tests: expired approval, quota, 401, 404, timeout, invalid event, double click, typed approval, cut stream. 80 % gate.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   | ✅     |
| XII  | Testing strategy         | Unit (reducer, renderer, failure, outcome, store), hook and component tests with axe and fake timers, a contract test of every chat example, and e2e for "cancel through the assistant with approval" (a critical flow). Behavioural names, role queries, no sleeps.                                                                                                                                                                                                                                                                                                                                                                                   | ✅     |
| XIII | Branching                | `feature/US-06-assistant-approval` and `feat(US-06): …`. The infra change goes on its own `chore/` branch in ecommerce-infra. Screenshots listed in the quickstart.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    | ✅     |
| XIV  | Build integrity          | `npm run check` after every task, and `npm run e2e` before finishing (critical flow).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  | ✅     |
| Docs | Documentation standards  | ADR 0004 written and indexed (reserved until now). `docs/api-assumptions.md` (A-01 progress, A-24 to A-26). `docs/design-system.md` + `/styleguide`. `src/features/README.md`, `src/shared/store/README.md`, `src/shared/api/README.md`. README feature list.                                                                                                                                                                                                                                                                                                                                                                                          | ✅     |

**Result**: PASS, no violations.

**Post-design re-check (after Phase 1)**: PASS.

- The only server data held outside Query is the current stream's events (R3). They are never
  fetched data, and a resync hands authority back to the query.
- The decision body and paths match the contract exactly ([assistant-api.md](contracts/assistant-api.md)).
  There is no call to list or delete.
- `ApprovalCard` stays a render-only primitive. Its phase is controlled by the feature hook, and
  its own latch is a second guard, not logic.
- Removing `assistantOpen` from `shared/store/ui` leaves no dead export. `AppHeader` and
  `AppLayout` tests change with it.
- `parseAssistantEvent` no longer throws on invalid data. Its existing test
  `should_reject_a_known_event_with_invalid_data` becomes "should_skip…", as FR-038 requires.

## Project Structure

### Documentation (this feature)

```text
specs/006-assistant-approval/
├── spec.md                       # + Clarifications (FR-040)
├── plan.md                       # this file
├── research.md                   # Phase 0: R1–R17
├── data-model.md                 # Phase 1
├── quickstart.md                 # Phase 1: automated, mocked, real-stack and manual validation
├── contracts/
│   ├── assistant-api.md          # calls, refusals, events, contract test, MSW, gateway route
│   ├── assistant-module.md       # shared / feature / app surfaces
│   └── ui.md                     # layout, copy, states, keyboard order
├── checklists/requirements.md
└── tasks.md                      # Phase 2 (/speckit-tasks)
```

### Source code (repository root)

```text
src/
├── app/
│   ├── routes.tsx                     # CHANGE: lazy assistant route under RequireSession
│   ├── AppLayout.tsx                  # CHANGE: assistantHref; placeholder Dialog removed
│   ├── sessionWiring.ts               # CHANGE: resetAssistantConversation on start and end
│   ├── styles.css                     # CHANGE: --container-conversation: 780px
│   └── styleguide/StyleguidePage.tsx  # CHANGE: ApprovalCard phases/tones, icons, header link
├── features/
│   ├── assistant/                     # NEW
│   │   ├── index.ts, pages.ts, assistantKeys.ts, AssistantPage.tsx            (+ test)
│   │   ├── hooks/useAssistantChat.ts, useConversation.ts                     (+ tests)
│   │   ├── components/ConversationView, UserMessage, AssistantMessage, AssistantText,
│   │   │              ToolChip, CancelOrderApproval, Composer, Starters,
│   │   │              CapabilitiesPanel, AssistantFailureAlert, TypingIndicator,
│   │   │              NewConversationDialog                                   (+ tests)
│   │   └── lib/turn.ts, markdown.ts, tools.ts, failure.ts, outcome.ts, copy.ts (+ tests)
│   └── notifications/notificationsKeys.ts   # CHANGE: built on NOTIFICATIONS_QUERY_ROOT
└── shared/
    ├── api/
    │   ├── sse.ts                     # CHANGE: onOpen({ requestId })
    │   └── services/
    │       ├── assistant.ts           # CHANGE: create/get conversation, skip invalid events, TOOL_FAILED → 401 handler, onOpen
    │       ├── assistant.test.ts      # CHANGE
    │       ├── assistant.contract.test.ts  # NEW
    │       └── notifications.ts       # CHANGE: NOTIFICATIONS_QUERY_ROOT
    ├── lib/time.ts                    # CHANGE: formatCountdown
    ├── store/
    │   ├── assistant.ts               # NEW (+ test)
    │   └── ui.ts                      # CHANGE: assistantOpen removed
    ├── ui/
    │   ├── ApprovalCard.tsx           # CHANGE: controlled phases, countdown, warning tone, error, outcomeRef
    │   ├── AppHeader.tsx              # CHANGE: "Ask assistant" link
    │   └── icons.tsx                  # CHANGE: SparkIcon, StopIcon, SendIcon
    └── test/handlers/assistant.ts     # NEW: stateful chat store, sseResponse, scenarios

e2e/assistant.spec.ts                  # NEW
docs/adr/0004-approval-ux-for-assistant-actions.md   # NEW (+ index row)
docs/api-assumptions.md, docs/design-system.md       # CHANGE

ecommerce-infra (separate chore PR): gateway/dynamic/routes.yml   # ai-chat-decision router (R1)
```

**Structure Decision**: The existing single-SPA, feature-based layout (app → features → shared).
All assistant screens and logic are in `src/features/assistant`. Shared changes are limited to the
transport hook, two API functions, a memory store, the `ApprovalCard` and `AppHeader` primitives
and test handlers.

## Delivery order (input for /speckit-tasks)

1. **Infra chore** (ecommerce-infra, parallel): the decision route, so the real-stack acceptance
   can run at the end.
2. **Foundation**: API changes + contract test + MSW handlers. The store and session wiring.
   `NOTIFICATIONS_QUERY_ROOT`. The token. The header link, route and placeholder removal.
3. **US1 (P1)**: reducer, renderer, tools, page, conversation, composer, streaming,
   announcements, Stop.
4. **US2 (P1)**: `ApprovalCard` rework (with docs and styleguide), `CancelOrderApproval`,
   decide/latch/outcomes/reconcile, typed-approval guard, invalidation, ADR 0004.
5. **US3 (P2)**: failure mapping and alerts, reference id, isolation.
6. **US4 (P2)**: replacement (reducer already drops the text) + page and accessibility-tree tests.
7. **US5 (P3)**: read back, not found, New conversation dialog, storage check.
8. **Polish**: e2e, assumptions doc, README files, real-stack quickstart.

## Complexity Tracking

No constitution violations to justify.
