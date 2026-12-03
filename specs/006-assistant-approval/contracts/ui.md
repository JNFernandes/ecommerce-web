# Contract: UI of `/assistant`

Route `/assistant`, signed in only (`RequireSession`). It is a lazy chunk, and the document title
is "Order assistant · {brand}".

## Layout

```text
md and up                                          below md (360 px+)
┌────────────────────────────────┬──────────────┐  ┌──────────────────────┐
│ h1 Order assistant  [New conv.]│ What it can  │  │ h1 Order assistant   │
│ ┌ conversation (max 780 px) ─┐ │ do (h2)      │  │ [New conversation]   │
│ │ … turns …                  │ │ • Read your  │  │ … turns …            │
│ └────────────────────────────┘ │   orders     │  │ composer             │
│ composer  [Send] / [Stop]      │ • Check …    │  │ note                 │
│ note: can make mistakes        │              │  │ What it can do       │
└────────────────────────────────┴──────────────┘  └──────────────────────┘
```

The side column is a `<aside aria-labelledby>` with the h2 "What it can do" and a list: "Read your
orders", "Check products and stock", "Explain your notifications", "Cancel a pending order, only
after you approve".

## Copy (all in `lib/copy.ts`)

| Element                       | Text                                                                                                                                     |
| ----------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------- |
| Header link                   | "Ask assistant"                                                                                                                          |
| Heading                       | "Order assistant"                                                                                                                        |
| New conversation button       | "New conversation"                                                                                                                       |
| Empty intro                   | "Ask about your orders, products or notifications."                                                                                      |
| Starters                      | "What is the status of my last order?" · "Which products are in stock?" · "Cancel my pending order"                                      |
| Assistant label               | "Assistant"                                                                                                                              |
| Composer label                | "Message the assistant"                                                                                                                  |
| Composer counter (over limit) | "{n} / 2000 characters. Shorten your message to send it."                                                                                |
| Send / Stop                   | "Send" / "Stop"                                                                                                                          |
| Note under composer           | "The assistant can make mistakes. Check order details on the Orders page before you rely on them."                                       |
| Typing                        | "Assistant is writing…"                                                                                                                  |
| Stopped marker                | "Stopped"                                                                                                                                |
| Incomplete marker             | "Incomplete"                                                                                                                             |
| Replacement note              | "This answer was replaced because it could not be verified."                                                                             |
| Approval pending note         | "Use the buttons on the card to approve or keep the order."                                                                              |
| Chips                         | see research R13                                                                                                                         |
| Card title / buttons          | "Cancel order" · "Approve cancellation" (danger) · "Keep the order" (neutral)                                                            |
| Card summary labels           | "Order" · "Status" · "Total" ("Total unknown")                                                                                           |
| Card countdown                | "Time left {m:ss}" · sr: "Expires at {hh:mm}" · at 60 s: "One minute left to decide."                                                    |
| Card checking                 | "Checking what happened…"                                                                                                                |
| Card unknown action           | title "Proposed action" · "The assistant proposed an action this page can't show." · button "Don't approve"                              |
| Outcomes                      | see research R9 table                                                                                                                    |
| Card send failure             | the R11 copy for the kind + "Retry"; after reconcile "We couldn't send your decision. Try again."                                        |
| Failures                      | see research R11 table; reference line "Reference {id}" + "Copy reference"                                                               |
| Not found                     | title "Conversation not found" · body "It may have been removed. Start a new one to keep asking." · "Start a new conversation"           |
| Read error                    | `ErrorState` "We couldn't load this conversation." + "Try again"                                                                         |
| New conversation dialog       | title "Start a new conversation?" · "The answer being written will stop." · "Start new conversation" (danger) · "Keep this conversation" |

## States

| State                  | Shows                                                                                                                                  |
| ---------------------- | -------------------------------------------------------------------------------------------------------------------------------------- |
| Loading (open id)      | Skeleton shaped like two bubbles, after 300 ms                                                                                         |
| Empty                  | Intro, three starters, composer, note, side column                                                                                     |
| Streaming              | User bubble, assistant block (`aria-busy`), chips, typing indicator until the first text, "Stop" instead of "Send" (composer disabled) |
| Success                | Finished turns. Focus returns to the composer                                                                                          |
| Approval waiting       | Card inside the turn. Composer enabled, but send shows the pending note                                                                |
| Error (per turn)       | `AssistantFailureAlert` in the turn, partial text kept and marked "Incomplete"                                                         |
| Error (pre-stream)     | `AssistantFailureAlert` above the composer. Composer keeps the text                                                                    |
| Not found / read error | As in Copy                                                                                                                             |

## Messages

- User: `<li>` right-aligned, `bg-ink text-paper rounded-panel`, max 80 % width, text node with
  `whitespace-pre-wrap break-words`. A visually hidden "You said:" prefix.
- Assistant: `<li>` with a visible label "Assistant" (`text-sm font-semibold`), then the chips
  (`<ul aria-label="What the assistant did">`), the text (`AssistantText`, `max-w-prose`), the
  markers, the card and the failure.

## Keyboard order

Skip link → header → h1 → "New conversation" → conversation (links in answers, card buttons,
"Retry", "Copy reference") → starters (empty only) → composer → Send/Stop → side column.

- Composer: Enter sends. Shift+Enter adds a new line. IME composition (`isComposing`) never sends.
- Stop is reachable by Tab from the composer while streaming. Escape in the composer does nothing
  special.
- The dialog traps focus, closes on Escape (= keep) and returns focus to "New conversation".

## Accessibility checks (vitest-axe and Playwright axe)

These states must have zero violations: empty, streaming, approval waiting, approval closed (each
tone), replaced, each failure kind, not found, read error, and 360 px wide. Targets are 44×44 px,
including starters, card buttons, chips (not interactive) and copy reference. Statuses use colour,
icon and word.
