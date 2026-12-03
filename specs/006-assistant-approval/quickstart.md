# Quickstart: validating US-06 Assistant panel with human approval

Runnable checks that prove the feature works. The details live in [contracts/](contracts/) and
[data-model.md](data-model.md).

## Prerequisites

- `npm ci` in `ecommerce-web`.
- For the real-stack run only: the ecommerce-infra compose stack (`apps` profile) with the
  **gateway decision route merged** (research R1). Check it:
  `curl -i -X POST http://localhost:8090/api/ai/chat/conversations/x/approvals/y` → `401`
  (not `404`).
- ecommerce-ai configured with an LLM key and a generous `USER_DAILY_TOKEN_BUDGET` (see
  `ecommerce-ai/deploy/compose.ai-demo.yml`).

## 1. Automated gate

```bash
npm run check        # lint → format → typecheck → coverage (80 %) → build + bundle budgets
npx vitest run src/features/assistant src/shared/api/services/assistant src/shared/ui/ApprovalCard
npm run e2e -- assistant
```

Expected:

- All green. The build prints a lazy `assistant` chunk ≤ 100 kB gzipped, and the initial JS does
  not grow.
- The contract test validates every documented example of the chat contract.
- The e2e covers ask → chip → answer, approve → Orders shows Cancelled, keep → neutral, typed
  "yes" blocked, expiry, budget exceeded, replaced answer, keyboard-only, axe, and empty storage.

## 2. Mocked-network walkthrough (no backend)

`npm run e2e -- assistant --headed` or `--ui` replays every scenario. To try a single state, use
the component tests:

| Scenario                                              | Test                                                                                                |
| ----------------------------------------------------- | --------------------------------------------------------------------------------------------------- |
| Stream with split frames, keep-alives, unknown events | `useAssistantChat.test.tsx` "should_assemble_an_answer_from_split_frames_and_ignore_unknown_events" |
| Double click sends one decision                       | "should_send_exactly_one_decision_for_a_double_click"                                               |
| Typed "yes" never approves                            | "should_not_send_a_typed_message_while_an_approval_is_waiting"                                      |
| Expiry while the tab was hidden                       | `ApprovalCard.test.tsx` "should_close_as_expired_from_the_expiry_time_after_the_tab_returns"        |
| Uncertain decision reconciled                         | "should_read_the_conversation_back_when_the_decision_stream_is_cut"                                 |
| Replacement leaves no trace                           | `AssistantPage.test.tsx` "should_remove_the_original_text_from_the_page_and_the_accessibility_tree" |

## 3. Real stack (acceptance, after the infra PR)

1. `npm run dev` and open http://localhost:5173. Sign in as the seeded demo customer.
2. Pause Payments (as in the ecommerce-ai README demo) and place an order, so it stays `PENDING`.
3. Header → **Ask assistant**. Expect "Order assistant", three starters and "What it can do".
4. Press **What is the status of my last order?**. Expect the chip "Looked up your orders" and
   streamed text within 5 s (SC-001). Focus returns to the composer.
5. Type **Cancel my pending order** and press Enter. Expect the card "Cancel order" with the order
   id, Pending, the total and "Time left 9:5x". The order is unchanged on /orders.
6. Type **yes** and press Enter. Nothing is sent, and the note points to the card.
7. Press **Keep the order**. Expect "Not approved. Nothing was changed." (neutral) and a follow-up
   answer. Focus is on the outcome.
8. Ask again to cancel. Press **Approve cancellation**. Expect "Order cancelled.". Open
   **Orders**: the order shows Cancelled without a refresh (SC-003). Open **Notifications**: the
   cancellation appears when Notifications has it.
9. Navigate back to /assistant. The history is read back.
10. Reload. You are signed out (ADR 0001), and after signing in the conversation is empty.
11. DevTools → Application: Local storage, Session storage and IndexedDB hold no message text
    (SC-009). Network: no `?token=` anywhere, and the decision body is `{"decision":"approve"}`
    only.
12. Stop the `ai` container and send a message. Expect "The assistant is not available right
    now. Orders, products and notifications still work." Open /orders and /notifications: both
    work (FR-031).

## 4. Accessibility spot checks (manual)

- Keyboard only: steps 4–8 using Tab, Enter and Shift+Enter, without a mouse (SC-007).
- Screen reader (NVDA or VoiceOver): one announcement per finished answer, never per fragment.
  The replacement announces only the replacement and the note. The card outcome is read when
  focus moves to it.
- 360 px wide: no horizontal scroll, the side column is below the conversation, and the card
  buttons are full width.
- Reduced motion: the typing indicator shows static text.

## 5. PR evidence

Screenshots: empty state, streaming with a chip, approval card waiting, each outcome, a replaced
answer, budget exceeded, not found, and 360 px. A short recording of approve → Orders shows
Cancelled.
