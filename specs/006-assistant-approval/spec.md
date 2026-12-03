# Feature Specification: Assistant panel with human approval

**Feature Branch**: `feature/US-06-assistant-approval`

**Created**: 2026-12-03

**Status**: Draft

**Input**: User description: "US-06 Assistant panel with human approval. A signed-in customer chats
with the order assistant: answers stream in, tool activity is shown in plain words, and any action
that changes data (cancelling an order) appears as an approval card that only a button press can
approve." (full description in the `/speckit-specify` request of 2026-12-03)

**Source of truth**: `ecommerce-ai/docs/chat-contract.md` (frozen chat contract), the
ecommerce-ai README and the ecommerce-infra README / `gateway/dynamic/routes.yml`. Anything this
spec relies on that those documents do not state is listed in Assumptions and recorded in
`docs/api-assumptions.md`; anything they do not document is not built.

## Contract findings that shape this feature

What the requested behaviour has to fit within, checked against the contract on 2026-12-03:

- **Decision**: the customer's decision is sent once, per approval, as `approve` or `reject` to
  the conversation's approval endpoint. The answer to it is itself a stream that begins with
  `approval.resolved`. Typed text never decides; a message sent while an approval is waiting is
  refused (`APPROVAL_PENDING`).
- **What an approval request contains**: an approval id, the action (`cancel_order`, the only
  mutating action), the order id, a summary read from Orders just now (status, total amount,
  which may be unknown, and currency, usually absent) and an expiry time (10 minutes).
  **It contains no order items**, so the card cannot list items (the request asked for "order
  id, items, total"; items are not built).
- **Outcomes of a decision**: cancelled, rejected, not cancellable (the order is no longer
  pending), failed (Orders could not confirm). Expired and already decided are refusals of the
  decision call itself.
- **Limits**: posting too fast, the daily message cap and the safety cooldown are **all** the same
  `RATE_LIMITED` refusal, distinguishable only by the "retry after N seconds" hint that comes
  with it. Budget exceeded arrives inside the stream, scoped to the user or to the whole service,
  **with no reset time**. "Quota" in the request therefore maps to the daily message cap (a rate
  limit) and the token budget (budget exceeded).
- **Conversations**: they can be created, read back with their full history and any pending
  approval, listed and deleted. A conversation that is unknown or belongs to another customer is
  "not found"; the two cases are indistinguishable by design. Listing exists but a history list is
  a non-goal; deleting is not needed by this feature.
- **Gateway**: the gateway currently routes create/read/list/delete and the message stream, but
  **not the approval decision endpoint** (open assumption A-01; the ecommerce-ai README says its
  demo calls the service directly). See FR-040.

## Clarifications

### Session 2026-12-03

- Q: The gateway does not route the approval decision endpoint (A-01). Wait for an
  ecommerce-infra change, add a dev-only proxy, or ship with approvals unavailable? → A: An
  ecommerce-infra chore PR comes first. It adds a gateway router for
  `POST /api/ai/chat/conversations/{id}/approvals/{approvalId}` with the unbuffered stream chain.
  US-06 calls it through the gateway like every other call; mocked tests do not depend on it, and
  the real-stack acceptance runs once that PR is merged.

## User Scenarios & Testing _(mandatory)_

### User Story 1 - Ask about my orders and watch the answer stream in (Priority: P1)

A signed-in customer opens the assistant from the header, asks a question in plain words (or picks
a suggested starter) and sees the answer appear as it is written. When the assistant looks
something up, a short plain-language chip says so ("Looked up your orders"). Everything the
assistant writes is labelled "Assistant", and the page reminds them that it can make mistakes.

**Why this priority**: It is the core of the feature and the base every other story builds on.
Without it there is nothing to approve, replace or fail.

**Independent Test**: With a mocked stream, ask "What is the status of my last order?" and check
the user bubble, the tool chip, the answer appearing progressively, the single screen-reader
announcement when it finishes and focus returning to the composer.

**Acceptance Scenarios**:

1. **Given** a signed-in customer on any page, **When** they press "Ask assistant" in the header,
   **Then** the "Order assistant" page opens with an empty conversation, three suggested starters
   and the "What it can do" column.
2. **Given** the empty conversation, **When** they press the starter "What is the status of my last
   order?", **Then** that text is sent as their message and shown right-aligned in their bubble.
3. **Given** a sent message, **When** the assistant looks up orders, **Then** a chip "Looked up your
   orders" appears in the assistant's reply, without the tool's name, arguments or results.
4. **Given** an answer being written, **When** text arrives, **Then** it appears progressively
   under the "Assistant" label, and assistive technology announces the finished answer once,
   not piece by piece.
5. **Given** the answer has finished, **When** the reply completes, **Then** the composer is enabled
   again and has focus.
6. **Given** text in the composer, **When** they press Enter, **Then** it is sent; **When** they press
   Shift+Enter, **Then** a new line is inserted instead; **When** the composer is empty or only
   whitespace, **Then** nothing is sent.
7. **Given** an answer being written, **When** they press "Stop", **Then** the answer stops where it
   is, is marked as stopped, and the composer is usable again.
8. **Given** an answer that contains formatting (bold, lists, links), **When** it is shown,
   **Then** the formatting is rendered from an allowlist only: no images, no raw markup, links open
   safely in a new context; any markup the assistant writes is shown as plain text.

---

### User Story 2 - Approve or decline an order cancellation (Priority: P1)

A customer asks the assistant to cancel a pending order. Nothing changes yet: an approval card
appears in the conversation naming the action, the order, its status and total, and how long is
left to decide. Only the card's buttons decide. "Keep the order" leaves everything as it was and
says so neutrally; "Approve cancellation" cancels the order, and the rest of the app (Orders,
Notifications) reflects it.

**Why this priority**: It is the human-in-the-loop guarantee of constitution principle III, which
cannot be negotiated, and it is the only action in the product that changes data on the
customer's behalf.

**Independent Test**: With mocked streams, trigger an approval request and check the card
contents, the countdown, both decisions, expiry, a failed decision call, a double click and a
typed "yes".

**Acceptance Scenarios**:

1. **Given** the assistant proposes cancelling a pending order, **When** the proposal arrives,
   **Then** an inline card shows "Cancel order" with the order id, its status, its total (or "Total
   unknown"), a live countdown to the expiry, and the buttons "Approve cancellation" (danger
   styling) and "Keep the order"; nothing has changed on the order.
2. **Given** a card is waiting, **When** the customer types "yes" or "I approve" and presses Enter,
   **Then** nothing is approved: the message is not sent and a note points them to the card's
   buttons.
3. **Given** a card is waiting, **When** they press "Keep the order", **Then** both buttons are
   disabled while the decision is sent, the card then shows "Not approved. Nothing was changed."
   as a neutral outcome (not an error), and the assistant's follow-up streams below it.
4. **Given** a card is waiting, **When** they press "Approve cancellation" and the order is
   cancelled, **Then** the card shows "Order cancelled." and the Orders and Notifications screens
   show the new state the next time they are viewed, without a manual refresh.
5. **Given** a card is waiting, **When** they press a button twice quickly, **Then** exactly one
   decision is sent.
6. **Given** a card is waiting, **When** the countdown reaches zero, **Then** the buttons are
   disabled and the card shows "Not approved. Nothing was changed." (expired, neutral).
7. **Given** a decision is being sent, **When** the call fails (network error, service
   unavailable), **Then** the card shows an error with a "Retry" button, shows no outcome, and
   does not claim the order was or was not cancelled.
8. **Given** a decision was sent, **When** the service answers that it was already decided or has
   expired, **Then** the card is closed with the matching neutral outcome and no error styling.
9. **Given** approval, **When** the order is no longer pending, **Then** the card shows "This
   order can no longer be cancelled. Nothing was changed."; **When** the cancellation could not be
   confirmed, **Then** it shows "We could not confirm the cancellation. Check the Orders page."
   and the Orders data is refreshed.
10. **Given** a decided card, **When** the outcome is shown, **Then** focus moves to the outcome
    (or the follow-up answer) so keyboard and screen-reader users know what happened.

---

### User Story 3 - Understand failures and limits in plain words (Priority: P2)

When the assistant cannot answer (limits reached, too many messages, service down, network lost,
signed out), the customer sees what happened in plain words, when they can try again if known,
and that the rest of the shop still works. They never see raw codes, technical text or stack
traces; a reference id is shown when there is one so support can find the request.

**Why this priority**: The assistant depends on a paid model and several services; failures are
expected. Clear failure states keep trust and keep the rest of the app usable (constitution III,
isolation).

**Independent Test**: With mocked responses, trigger each failure and check the message, the
next step, the retry time where known, the reference id and that other pages still load.

**Acceptance Scenarios**:

1. **Given** the service refuses a message because the customer is sending too fast, hit the
   daily cap or is in a safety cooldown, **When** the refusal arrives, **Then** the page says
   "You've sent a lot of messages. You can try again in N seconds/minutes." (from the retry hint;
   "in a little while" when there is none) and the composer keeps the message for later.
2. **Given** the usage budget is exhausted, **When** the stream reports it, **Then** the page says
   "The assistant has reached its usage limit for now. Please try again later. Orders, products and
   notifications still work." (no reset time is given by the service).
3. **Given** the model is unavailable or an internal error happens, **When** it is reported,
   **Then** the page says "The assistant is not available right now. Orders, products and
   notifications still work." with "Try again".
4. **Given** the network drops or the stream closes without finishing, **When** that happens,
   **Then** the partial answer is marked incomplete and a clear "Connection lost" state with
   "Try again" is shown.
5. **Given** the session has expired, **When** any assistant call is refused as unauthenticated,
   **Then** the app's central session handling takes over (sign-in again), exactly as on other
   screens.
6. **Given** any failure that carries a reference id, **When** the message is shown, **Then** the
   reference id is visible and copyable.
7. **Given** the assistant is failing, **When** the customer opens Orders, Products or
   Notifications, **Then** those screens work normally.

---

### User Story 4 - Replaced answers (Priority: P2)

When the service decides an answer it already streamed cannot be verified, the streamed text is
replaced by the safe answer and the customer is told why. The original text is gone from the page
and from anything assistive technology can reach.

**Why this priority**: It is the visible half of the service's guardrails (constitution III) and
part of the acceptance (an injection attempt shows a replaced or refused answer).

**Independent Test**: With a mocked stream that sends text then a replacement, check that only the
replacement and the note remain in the page and in the accessibility tree.

**Acceptance Scenarios**:

1. **Given** text has streamed, **When** a replacement arrives, **Then** the message shows only the
   replacement text plus "This answer was replaced because it could not be verified.", and the
   earlier text is not present anywhere in the page.
2. **Given** a message the service refuses outright (an injection attempt), **When** the fixed
   refusal arrives, **Then** it is shown as a normal assistant answer.
3. **Given** a replacement, **When** the answer finishes, **Then** the screen-reader announcement
   contains only the replacement text and the note.

---

### User Story 5 - Conversation lifecycle (Priority: P3)

The conversation stays open while the customer moves around the app in the same session, and can
be restarted with "New conversation". Messages are never kept in browser storage.

**Why this priority**: Comfort and privacy; the core flows work without it within a single visit.

**Independent Test**: Start a conversation, navigate to Orders and back, check the history is
there (read back from the service); start a new conversation during a reply and confirm the
prompt; check browser storage holds no message content.

**Acceptance Scenarios**:

1. **Given** an open conversation, **When** the customer leaves /assistant and comes back in the
   same session, **Then** the same conversation is shown with its history and any approval still
   waiting, read back from the service.
2. **Given** an answer is streaming, **When** they press "New conversation", **Then** they are asked
   to confirm; confirming stops the answer and starts an empty conversation, cancelling keeps
   everything as it was. With nothing streaming, no confirmation is asked.
3. **Given** the remembered conversation no longer exists or is not theirs, **When** it is read,
   **Then** a "Conversation not found" state offers "Start a new conversation".
4. **Given** the customer reloads the page or signs out, **When** they return, **Then** they start
   with an empty conversation (the id lived in memory only), and no message content exists in any
   browser storage.

---

### Edge Cases

- A stream frame is split across network chunks, several frames arrive in one chunk, a frame is
  malformed or its data fails validation: complete frames are processed, malformed ones are
  skipped without breaking the stream, and nothing is logged with message content.
- Unknown event names and keep-alive comments are ignored.
- A tool the page does not know is shown as "Looked something up"; a refused tool call shows no
  raw detail.
- The answer ends with a tool-round limit, a loop stop or a "blocked" refusal: shown as a normal,
  finished answer.
- "Stop" pressed after the answer already finished: no effect. Stop while a decision stream runs:
  the decision has already been sent, so the card keeps waiting for the outcome from a re-read of
  the conversation rather than assuming one.
- The customer sends while another answer of theirs is in progress (another tab): "An answer is
  already in progress. Please wait for it to finish." with "Try again".
- The conversation reaches its message limit: "This conversation is full." with "Start a new
  conversation".
- A message over the size limit or invalid: plain "That message couldn't be sent. Try a shorter
  message." The composer keeps the text.
- The total amount is unknown: the card shows "Total unknown"; the currency is absent: the amount
  is shown without a symbol, as on the Orders pages.
- The expiry is already in the past when the card first renders (slow network, clock skew): the
  card opens closed as expired.
- The tab is in the background while the countdown runs: on return, the countdown shows the right
  remaining time (computed from the expiry, not from ticks).
- The page is left mid-stream: the request is aborted; the service stores what it needs.
- Narrow screens (360 px): the side column stacks below the conversation; the card's buttons
  stack full width; nothing scrolls horizontally.
- Reduced motion: the typing indicator is static text ("Assistant is writing…").

## Requirements _(mandatory)_

### Functional Requirements

**Page and navigation**

- **FR-001**: The app MUST offer an assistant page at `/assistant`, reachable only when signed in,
  opened from the header's "Ask assistant" button (replacing today's placeholder dialog).
- **FR-002**: The page MUST show the heading "Order assistant", a conversation column no wider
  than the approved design (780 px), and a side column "What it can do" listing: read your orders,
  check products and stock, explain your notifications, cancel a pending order only after you
  approve. Below the tablet breakpoint the side column MUST stack below the conversation.
- **FR-003**: The assistant's code MUST load only when the page is first opened, so it adds nothing
  to the first load of other pages.

**Messages and composer**

- **FR-004**: Customer messages MUST appear right-aligned in the dark ("ink") bubble; assistant
  messages MUST appear as plain text blocks with a visible "Assistant" label.
- **FR-005**: Assistant text MUST appear as it streams. Formatting MUST be rendered only through an
  allowlist (paragraphs, emphasis, lists, inline code, links); raw markup MUST be shown as text,
  images MUST NOT render, and links MUST open with no access to the opener and no referrer.
- **FR-006**: A polite live region MUST announce each finished answer once (the final or
  replacement text), never each streamed fragment.
- **FR-007**: The composer MUST be a labelled multi-line field; Enter sends, Shift+Enter adds a new
  line; an empty or whitespace-only message MUST NOT be sent; messages over 2000 characters MUST
  be blocked with a visible count before sending.
- **FR-008**: The composer MUST be disabled only while a send is in flight, and focus MUST return to
  it when a reply finishes.
- **FR-009**: A visible "Stop" button MUST be available while an answer streams and MUST abort it;
  the partial answer stays, marked as stopped.
- **FR-010**: The note "The assistant can make mistakes. Check order details on the Orders page
  before you rely on them." MUST be shown under the composer at all times.
- **FR-011**: The empty conversation MUST show the starters "What is the status of my last order?",
  "Which products are in stock?" and "Cancel my pending order" as buttons that send that text.
- **FR-012**: While waiting for the first text of an answer (after 300 ms), a typing indicator MUST
  be shown, with a static alternative when reduced motion is requested.

**Tool activity**

- **FR-013**: Each tool call MUST show one short chip in plain words, mapped from the contract's
  tool names: orders lookups → "Looked up your orders"; product lookups → "Checked product stock";
  notifications → "Read your notifications"; the cancellation proposal → "Prepared a cancellation
  for your approval"; any other name → "Looked something up". Tool names, arguments and results
  MUST NOT be shown.

**Approval card**

- **FR-014**: When an approval request arrives, the page MUST show an inline card in that answer
  naming the action in plain words ("Cancel order"), the target order id, and the exact details
  from the request: order status and total amount ("Total unknown" when absent).
- **FR-015**: The card MUST show the time left before expiry as a live countdown computed from the
  expiry time, and MUST close as expired when it reaches zero.
- **FR-016**: The card MUST offer exactly two decisions: "Approve cancellation" (danger styling)
  and "Keep the order". Only these buttons may send a decision, and the decision call MUST carry
  only the identifiers and the decision the contract requires.
- **FR-017**: While an approval is waiting, sending a typed message MUST NOT approve anything: the
  page MUST not send it and MUST point to the card's buttons. If the service still refuses a
  message for this reason, the same note is shown.
- **FR-018**: The card MUST be single use: once a button is pressed, both buttons are disabled while
  the decision is sent; a second press MUST NOT send a second decision.
- **FR-019**: After the outcome is known (from the decision answer, the resolution event or expiry)
  the card MUST stay disabled and show the outcome: cancelled → "Order cancelled."; rejected or
  expired → "Not approved. Nothing was changed." (neutral, never error styling); not cancellable →
  "This order can no longer be cancelled. Nothing was changed."; not confirmed → "We could not
  confirm the cancellation. Check the Orders page."; already decided → "This action was already
  decided."
- **FR-020**: If the decision call fails before an outcome is known, the card MUST show an error with
  "Retry" and MUST NOT assume an outcome. Retry sends the same decision again.
- **FR-021**: When an approved cancellation succeeds, or its result could not be confirmed, the
  app's cached orders and notifications MUST be marked stale so other screens show the current
  state.
- **FR-022**: After a decision, focus MUST move to the card's outcome so keyboard and screen-reader
  users hear what happened.

**Replaced answers**

- **FR-023**: When a replacement arrives, the message MUST show only the replacement text and the
  note "This answer was replaced because it could not be verified."; the original text MUST NOT
  remain in the page, the accessibility tree or the page's in-memory message history.

**Errors**

- **FR-024**: Rate-limit refusals (too fast, daily cap, cooldown) MUST say the limit was reached and
  when to retry, from the retry hint when given; the composer keeps the unsent text.
- **FR-025**: Budget exceeded MUST say the assistant's usage limit was reached, to try later, and
  that orders, products and notifications still work.
- **FR-026**: Model unavailable, internal error or service unavailable MUST show "The assistant is
  not available right now. Orders, products and notifications still work." with "Try again".
- **FR-027**: A dropped or unfinished stream and network failures MUST show a "Connection lost"
  state with "Try again"; partial text is kept and marked incomplete.
- **FR-028**: An unauthenticated refusal MUST be handled by the app's central session handling only.
  The stream error that says an upstream rejected the customer's session MUST lead to the same
  sign-in-again flow.
- **FR-029**: An answer already in progress, a full conversation and an invalid or oversize message
  MUST each show their plain message and next step (wait and retry; start a new conversation;
  shorten the message).
- **FR-030**: Error states MUST NOT show raw codes, service text, stack traces or technical details;
  they MUST show the request reference id when one is available.
- **FR-031**: Assistant failures MUST NOT affect any other screen.

**Conversation**

- **FR-032**: The page MUST create a conversation on the first message and keep its id in memory for
  the session only (UI state), never in browser storage.
- **FR-033**: Returning to `/assistant` in the same session MUST show the open conversation's
  history and any waiting approval, read back from the service.
- **FR-034**: "New conversation" MUST start an empty conversation; if an answer is streaming it MUST
  first ask for confirmation, and confirming stops the answer.
- **FR-035**: A conversation that is unknown or not the customer's MUST show "Conversation not
  found" with "Start a new conversation".
- **FR-036**: Message content MUST NOT be written to browser storage, logs or error reports, and
  MUST NOT be sent anywhere except the assistant service.

**Streaming client**

- **FR-037**: Every assistant call MUST send the session token only in the authorization header
  (never in the address), be abortable, have a timeout suited to a stream (up to the gateway's
  300 s), and ignore unknown events and keep-alives.
- **FR-038**: Every event payload MUST be validated against the contract; invalid payloads are
  skipped and the answer continues.
- **FR-039**: Sending a message and sending a decision MUST NOT be retried automatically (they may
  change data); reading the conversation back MAY be retried.

**Dependency**

- **FR-040**: The approval decision endpoint MUST be reached through the gateway like every other
  call. The missing gateway route (A-01) is added by a separate ecommerce-infra chore PR; this
  story adds no dev-only proxy and no "approvals unavailable" mode (see Clarifications).

**Accessibility**

- **FR-041**: The whole flow MUST work by keyboard alone, meet WCAG 2.2 AA, have targets of at
  least 44×44 px and work from 360 px wide; statuses use colour, icon and word together.

### Key Entities

- **Conversation**: the customer's chat thread; id, optional title, timestamps, messages, and at
  most one waiting approval. Owned by the signed-in customer; only its id is kept by the page.
- **Message**: one turn from the customer or the assistant; text, and for assistant turns how it
  ended (completed, replaced, tool limit, awaiting approval, blocked, loop stop, stopped by the
  customer, failed) and its tool chips. Lives only in the page's memory.
- **Tool activity**: a plain-language chip per tool call, derived from the tool name only.
- **Approval request**: approval id, action (cancel order), order id, summary (status, total, which
  may be unknown; currency usually absent) and expiry. States: waiting, sending, failed to send,
  decided (with an outcome), expired.
- **Assistant failure**: a plain category (rate limited, usage limit, unavailable, connection
  lost, session expired, busy, full, invalid message, not found), an optional retry time and an
  optional reference id.

## Success Criteria _(mandatory)_

### Measurable Outcomes

- **SC-001**: As the demo customer, asking "What is the status of my last order?" shows the first
  words of the answer and a tool chip within 5 seconds of sending on the local stack, and the
  answer completes without a reload.
- **SC-002**: In 100% of tested cases, no order changes unless "Approve cancellation" is pressed:
  typed approvals, double presses, expiry and failed decision calls never cancel an order or send
  more than one decision.
- **SC-003**: After approving a cancellation, the Orders page shows the order as cancelled on the
  first visit, with no manual refresh.
- **SC-004**: Pressing "Keep the order" leaves the order unchanged and shows a neutral outcome
  every time.
- **SC-005**: After a replacement, the original text is found 0 times in the page content and the
  accessibility tree.
- **SC-006**: Every failure category shows a plain-language message with a next step; 0 raw codes,
  backend messages or stack traces are shown.
- **SC-007**: A keyboard-only user can ask, stop, approve and decline without a mouse; automated
  accessibility checks report 0 violations in the empty, streaming, approval, replaced and error
  states.
- **SC-008**: Opening any other page does not load the assistant's code, and the assistant's own
  code stays within the per-page size budget.
- **SC-009**: Browser storage contains 0 message texts after a conversation.
- **SC-010**: The project's quality gate passes.

## Assumptions

- **Items are not shown on the card**: the approval request has no items (contract), and fetching
  the order separately would show details the customer did not approve against. The card shows
  order id, status and total, which are the "exact details from the event".
- **Quota reset time**: budget exceeded carries no reset time, so none is shown. The daily
  message cap, the per-minute limit and the safety cooldown are the same refusal; the page shows
  one message with the retry time from the hint, without guessing which limit it was.
- **Retry hint visibility**: the retry hint is readable by the page (same origin through the dev
  proxy and the production gateway). If it is not, the page says "in a little while".
- **Session-expired stream error**: the stream error the contract describes as "Your session has
  expired" is treated as an expired session and handed to the central session handling.
- **Resume, not history**: reading back one conversation by its in-memory id is in scope (it
  restores a waiting approval); listing past conversations, search and deleting are not.
- **Stop does not cancel on the server**: Stop aborts the page's request; the service records the
  answer as interrupted. No separate cancel call is documented, and none is made.
- **Cancelled-state refresh**: invalidating cached orders and notifications is enough; Orders
  already re-reads on view (US-04) and Notifications on its feed (US-05).
- **Existing building blocks**: the session, the central 401 handler, the shared stream parser,
  the assistant service paths and event schemas, and the shared approval card already exist and
  are reused; changes to the shared card are reflected in the design system doc and style guide.
- **Demo data**: the acceptance run uses the seeded customer and a pending order created with
  Payments paused, as in the ecommerce-ai README demo.
- **Out of scope**: voice, file upload, history list or search, editing sent messages, admin usage
  views, and any action other than cancelling a pending order.
