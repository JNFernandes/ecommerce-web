# 0004. Approval UX for assistant actions

- Status: Accepted
- Date: 2026-12-03

## Context

The order assistant (ecommerce-ai) can propose an action that changes an order: today only
`cancel_order`. The chat contract pauses the run on an `approval.required` event and waits for
`POST /chat/conversations/{id}/approvals/{approvalId}` with `{ "decision": "approve" | "reject" }`.
The decision is single use (`409 APPROVAL_ALREADY_DECIDED`), expires after ten minutes (`410
APPROVAL_EXPIRED`, no extend call), and its outcome arrives as `approval.resolved` at the start of
the decision stream. While an approval waits, the service refuses new messages with `409
APPROVAL_PENDING`.

Principle III of the constitution says the assistant never acts without the customer's explicit
approval, and principle IV says nothing about an order is optimistic. A decision whose result is
uncertain (the network dropped, the stream was cut, the customer pressed Stop) must not be guessed
and must not be sent twice. The approval is also a time limit the customer cannot extend, which
touches WCAG 2.2.1 (Timing adjustable).

US-06 (specs/006-assistant-approval, research R2, R7 to R10) settles how the web app presents and
sends these decisions.

## Decision

- **Only the card's buttons decide.** The `ApprovalCard` primitive shows what will happen (order,
  status, total; never a currency) and offers "Approve cancellation" (danger) and "Keep the
  order". Typed text never decides: while a card is waiting, sending or checking, the composer
  does not send anything and points to the card, whatever the words ("yes" and "what's my
  order?" are treated the same). There is no keyword detection. An action the page cannot describe
  gets a neutral card with only "Don't approve".
- **Single use, latched twice.** The card has its own one-click latch (two clicks in one frame
  call the handler once), and the chat hook keeps a synchronous `Set` of approval ids taken before
  anything is awaited. The latch is released only when the decision was refused before anything
  happened (`429`, `503`, `STREAM_ACTIVE`, …), so "Retry" sends the same decision once more, or when
  a read back shows it did not land.
- **The countdown is computed from `expiresAt`**, on each one-second tick that pauses while the tab
  is hidden and re-reads the clock when it returns, so it stays right in background tabs. The
  digits are hidden from assistive technology, which gets the stable "Expires at HH:MM" and one
  polite "One minute left to decide.". At zero the card closes locally, sends nothing and says
  "Not approved. Nothing was changed.". The limit is a security property of the approval, so the
  WCAG 2.2.1 _essential_ exception applies; the mitigations are the always-visible time left, the
  one-minute warning and an expiry that changes nothing and lets the customer ask again.
- **Declining and expiring are neutral**, never errors: colour, icon and word, never danger
  styling. An uncertain result is a `warning` ("could not confirm … check the Orders page").
- **Uncertain results are reconciled by reading back, never by a blind retry.** When the request
  may have left (network or timeout, a stream that ends before `approval.resolved`, Stop), the
  card shows "Checking what happened…" and the conversation is read again. Still pending: the card
  waits again with "We couldn't send your decision. Try again.". Gone: "This action was decided.
  Check the Orders page for the result.". The read fails: "Retry" reads again and does not decide
  again. A blind retry would get `APPROVAL_ALREADY_DECIDED` and hide the real outcome.
- **Invalidation, not optimistic updates.** A cancelled, not cancellable, unconfirmed or already
  decided outcome invalidates `ORDERS_QUERY_ROOT` and `NOTIFICATIONS_QUERY_ROOT` (exported from
  `shared/api/services/*`, so the assistant feature never imports another feature). Nothing is
  written into another feature's cache.
- **Focus follows the decision.** After a decision, the card's outcome line takes focus
  (`tabIndex=-1`) and the follow-up answer does not take it back. Expiry does not move focus.
- **A page, not a panel.** The assistant is the route `/assistant`, opened from the header's "Ask
  assistant" link. It uses ordinary landmarks and route focus, so there is no overlay focus trap
  and no second navigation context; the code is a lazy chunk.

## Consequences

- No order changes unless "Approve cancellation" is pressed, and each approval is decided at most
  once from this tab. A card left waiting in another tab still blocks messages here: the
  service's `APPROVAL_PENDING` brings it in through a read back.
- The decision endpoint needs a gateway route (`chore/gateway-ai-approval-route` in
  ecommerce-infra, `docs/api-assumptions.md` A-01). Mocked tests do not depend on it; real-stack
  acceptance does.
- The outcome vocabulary is assumed closed at `cancelled | rejected | not_cancellable | failed`
  (A-24); any other value shows the `warning` "check the Orders page" outcome.
- The `ApprovalCard` primitive is controlled (`phase`, `outcome`, `error`, `onExpire`) and its tone
  `failed` is renamed `warning`; `docs/design-system.md` and `/styleguide` show every phase.
- Adding another proposable action means a new card mapping in the feature and, until then, the
  neutral "Don't approve" card.
