# Feature Specification: Notifications (US-05)

**Feature Branch**: `feature/US-05-notifications`

**Created**: 2026-12-02

**Status**: Draft

**Input**: User description: "US-05 Notifications. A signed-in customer sees the messages the
platform sent about their orders, with a header badge for new ones, and can read each one,
including the assistant's explanation of a cancelled order." (full request in the
`/speckit-specify` invocation of 2026-12-02; requirements 1–7 and 10, non-goals, constraints and
acceptance are carried into the sections below)

## Contract check (done before writing this spec)

Read on 2026-12-02: `ecommerce-notifications/README.md`, `ecommerce-infra/docs/events.md` and
`ecommerce-infra/gateway/dynamic/routes.yml`. The details are recorded in
[docs/api-assumptions.md](../../docs/api-assumptions.md) ("Verified Notifications feed facts
(US-05)", entries A-20 to A-23). Where the request's expectations differ from the documented
contract, the contract wins:

| Request expected                                    | Documented contract                                                                                                                                                                                    | Effect on this feature                                                                                                                                         |
| --------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `GET /api/notifications` with pagination            | Documented: `limit` (1–100, default 20) and `offset` (≥ 0); body `{ items, total, limit, offset }`; newest first (`createdAt` desc, then `id` desc)                                                    | "Load more" pages by offset; "Showing X of total" uses the exact `total`.                                                                                      |
| `GET /api/notifications/{id}`                       | Documented; same item shape                                                                                                                                                                            | The detail view reads one notification by id.                                                                                                                  |
| `title` or `message`                                | **`message` only** (plain text, one line, may contain literal markup characters); **no title**                                                                                                         | The heading of each notification is derived from its type (A-21); the message is the text.                                                                     |
| `orderId` or payload reference                      | `orderId` (UUID) on every item                                                                                                                                                                         | A link to the order is shown whenever `orderId` is present.                                                                                                    |
| `createdAt`                                         | `createdAt`, ISO 8601, UTC                                                                                                                                                                             | Relative time plus the absolute time.                                                                                                                          |
| read state                                          | **None.** Items have `status`, always `SENT` (the simulated email was sent), not a read flag                                                                                                           | "New" is defined in this session's memory (A-20).                                                                                                              |
| mark-as-read endpoint                               | **None.** The API is read-only; any method other than `GET` answers `405`                                                                                                                              | Nothing is sent when a notification is read; the badge is cleared locally (A-20).                                                                              |
| delete endpoint                                     | **None** (read-only, `405`)                                                                                                                                                                            | No delete; nothing to list as a follow-up.                                                                                                                     |
| known types                                         | `ORDER_RECEIVED`, `ORDER_CONFIRMED`, `ORDER_CANCELLED`, `PAYMENT_REFUNDED`, `ORDER_FAILURE_EXPLANATION`                                                                                                | Each has its own icon and word; any other value gets a neutral fallback.                                                                                       |
| filtering                                           | `type` (one value), `orderId`, `customerId`; filters combine with AND; an unknown `type` answers `422`                                                                                                 | Every notification is about an order, so "All" and "Order updates" need a definition (A-22).                                                                   |
| ownership (`404` for someone else's)                | CUSTOMER sees only their own; another customer's id answers the **same `404`** as an unknown id. **ADMIN sees every notification.** `403` for a token with no usable role; `401` for any invalid token | The feed always asks for the signed-in person's own customer id and ignores any item for another customer; a not-found detail never reveals whether it exists. |
| request id for error states                         | **Not documented** for Notifications (A-02)                                                                                                                                                            | The error state shows a reference only when a response carries one.                                                                                            |
| explanation fields (`suggestedAction`, `source`, …) | Present on `ORDER_FAILURE_EXPLANATION` only; **advisory**, nothing may act on them                                                                                                                     | Not shown and not used (as in US-04).                                                                                                                          |

## User Scenarios & Testing _(mandatory)_

### User Story 1 - Read my notifications (Priority: P1)

A signed-in customer opens **Notifications** and sees the messages the platform recorded about
their orders, newest first. Each entry says what kind of update it is (icon and word), shows a
heading, a short text, when it happened (relative, with the exact time available) and a link to
the order. Entries the customer has not seen yet are marked "New". When there are more than one
page, they can load more.

**Why this priority**: It is the feature's core: without the feed there is nothing to badge or to
open, and it alone answers "what has the shop told me about my orders?".

**Independent Test**: Sign in as a customer with notifications of every known type plus one of an
unknown type, open Notifications, check each entry, follow an order link, and load a second page.

**Acceptance Scenarios**:

1. **Given** a signed-in customer with notifications, **When** they open Notifications, **Then**
   they see only their own notifications, newest first, each with a type icon and word, a heading,
   a short text, a relative time whose exact date and time is available to pointer and screen
   reader users, and a "View order" link to the related order.
2. **Given** notifications the customer has not seen in this session, **When** the feed opens,
   **Then** those entries show a visible "New" marker with the word "New" (never colour alone).
3. **Given** more notifications than one page, **When** the customer chooses "Load more", **Then**
   the next page is added below the loaded ones, focus stays in the list, no entry appears twice,
   and the button disappears once everything is loaded.
4. **Given** a notification of a type the app does not know, **When** it is listed, **Then** it
   shows a neutral icon with the word "Update" and its message as plain text, and nothing else on
   the page is affected.
5. **Given** a customer with no notifications, **When** they open the feed, **Then** they see "No
   notifications yet. Updates about your orders appear here." with a link to the shop.
6. **Given** the feed cannot be loaded (server error, timeout, invalid response), **When** the
   customer opens it, **Then** they see an error message with a Retry action and, when available,
   a request reference they can quote.
7. **Given** a message containing characters that look like markup, **When** it is shown, **Then**
   it appears literally as text.

---

### User Story 2 - See at a glance that something new arrived (Priority: P1)

While using any page of the app, the signed-in customer sees a badge on the notifications button in
the header with the number of new notifications. It updates without a reload when the platform
records something new, and a new arrival is announced politely to screen reader users. Opening the
feed clears it.

**Why this priority**: The badge is how customers learn that an order changed without checking;
it is the acceptance's "updates without reload" and is independent of how the feed looks.

**Independent Test**: Sign in, stay on the Shop page, let the platform record a new notification
for the customer, and watch the badge increment within the refresh interval; switch tabs away and
back; open the feed and see the badge clear.

**Acceptance Scenarios**:

1. **Given** a signed-in customer with N new notifications (N between 1 and 9), **When** any page
   is shown, **Then** the header's notifications button shows N and its accessible name says
   "Notifications, N unread".
2. **Given** more than 9 new notifications, **Then** the badge shows "9+" and the accessible name
   says "more than 9 unread".
3. **Given** the tab is visible, **When** the platform records a new notification, **Then** the
   badge shows it within 30 seconds and screen readers hear "1 new notification" (or "N new
   notifications") once, without moving focus.
4. **Given** the tab is hidden, **Then** no refreshes are made; **When** the customer returns to
   the tab or the window regains focus, **Then** the badge refreshes at once and the 30-second
   rhythm resumes.
5. **Given** new notifications, **When** the customer opens the feed, **Then** the badge clears
   (shows no number) and stays clear until something newer arrives.
6. **Given** the badge's request fails (any error, timeout or invalid response), **Then** the
   header and every other control in it keep working and the badge is simply not shown; a later
   successful refresh shows it again.
7. **Given** a signed-out visitor, **Then** no notification request is made and no badge is shown.
8. **Given** a customer who has not opened the feed yet in this session, **When** they sign in,
   **Then** every one of their notifications counts as new (so a returning customer sees what
   happened while away, "9+" when more than 9), until they open the feed.

---

### User Story 3 - Open one notification (Priority: P1)

The customer opens a notification to read it in full. For the assistant's explanation of a failed
order, the text appears in a block labelled "Written by the assistant from the order events", the
same block the order page shows, with a link to the order.

**Why this priority**: Messages in the list are shortened; the explanation is the feature's main
differentiator and must be readable in full and clearly attributed.

**Independent Test**: From the feed, open an order-confirmed notification and an explanation; open
an explanation by its own link; open the link of another customer's notification.

**Acceptance Scenarios**:

1. **Given** the feed, **When** the customer opens a notification (pointer or keyboard), **Then**
   they see its type icon and word, heading, full message, exact date and time, and a link to the
   order; reading it removes it from the badge count.
2. **Given** an `ORDER_FAILURE_EXPLANATION` notification, **When** it is opened, **Then** its text
   is shown as plain text inside a block labelled "Written by the assistant from the order
   events", with a "View order" link; no suggested action, confidence, source or prompt version is
   shown.
3. **Given** a link to a notification that does not exist or belongs to someone else, **When** it
   is opened, **Then** the customer sees "Notification not found" with a way back to the feed, and
   the two cases are indistinguishable.
4. **Given** the notification cannot be loaded (server error, timeout, invalid response), **Then**
   an error with Retry and, when available, a request reference is shown.
5. **Given** the detail is closed, **Then** focus returns to the entry that opened it (or to the
   feed's heading when the detail was opened directly).

---

### User Story 4 - The same explanation on the order page (Priority: P2)

On a cancelled order's page (US-04), the assistant's explanation keeps appearing exactly as before,
but it is now the same block, with the same label and text treatment, as in the notification
detail, so the two can never drift apart.

**Why this priority**: It is a consolidation with no new customer-visible behaviour, but it
prevents two diverging versions of the most sensitive text in the app.

**Independent Test**: Open a cancelled order with an explanation and the matching explanation
notification; compare label, wording and text handling; run the US-04 order page tests unchanged.

**Acceptance Scenarios**:

1. **Given** a cancelled order with an explanation, **When** its page is opened, **Then** the
   explanation block looks and reads exactly like the one in the notification detail.
2. **Given** the US-04 acceptance scenarios for the order page, **Then** they all still pass (no
   regression in fallbacks, re-checks or error handling).

---

### User Story 5 - Narrow the feed to order updates (Priority: P3)

The customer can switch the feed between **All** and **Order updates**.

**Why this priority**: Useful once the feed grows; the feed is fully usable without it.

**Independent Test**: With notifications of every type loaded, switch the filter and check which
entries remain; reload the page with the filter chosen.

**Acceptance Scenarios**:

1. **Given** the feed, **When** the customer chooses "Order updates", **Then** only order
   status changes (Order received, Order confirmed, Order cancelled) are shown; refunds,
   explanations and unknown types are hidden; and the address reflects the choice so a reload
   keeps it.
2. **Given** the filter hides everything loaded so far, **Then** a filtered empty message says so
   and offers "Load more" when more pages exist, and a way back to All.

---

### Edge Cases

- **Unknown type**: neutral icon, the word "Update", the message as plain text; never a crash, an
  empty entry or a hidden entry.
- **Unknown or missing optional fields**: extra fields are ignored; a notification without an
  order reference simply has no "View order" link.
- **Item for another customer** (possible only for a token with the ADMIN role, which sees
  everything): ignored, never shown in the feed or counted in the badge.
- **Account without a customer profile** (for example an administrator only): no notification
  request is made, no badge is shown, and the page says "Notifications are available for customer
  accounts."
- **New notifications arrive while paging**: offset paging can shift; entries already shown are
  never duplicated, and new arrivals appear at the top on the next refresh.
- **New notifications arrive while the feed is open**: they appear at the top marked "New" on the
  next refresh, are announced politely once, and count as seen (the badge stays clear).
- **Several explanations for one order** (documented as possible, A-18): each is its own entry.
- **Very long message or reason** (up to about 500 characters): the list shows a shortened text
  that wraps within the layout; the detail shows it in full; no horizontal scroll at 360 px.
- **Text with markup, links, scripts or bidirectional characters**: shown literally as text.
- **Malformed id in a notification link**: treated as not found.
- **Session expires or the token is rejected (`401`)**: the central sign-in flow takes over; the
  badge disappears; no error is shown in the header.
- **`403`** (signed in without a usable role): the feed says the customer has no access to
  notifications; the badge is hidden.
- **Sign-out, then sign-in as another person in the same tab**: nothing of the first person's
  notifications, "new" markers or badge is shown to the second.
- **Page reload**: ends the session (token in memory only), so "new" markers and the badge start
  over after signing in again (A-20).
- **Clock differences between device and platform**: "new" is decided from the platform's
  recorded times, so a wrong device clock never hides or repeats new notifications; relative times
  never show "in the future" (they show "just now").
- **Slow connection**: a skeleton appears only after 300 ms; a request that takes too long ends in
  the error state with Retry.

## Requirements _(mandatory)_

### Functional Requirements

**Feed**

- **FR-001**: The app MUST offer a Notifications page at `/notifications`, available only to
  signed-in people; a signed-out visitor is sent to sign in and returned there afterwards.
- **FR-002**: The feed MUST list only the signed-in customer's own notifications, newest first, in
  the platform's order, and MUST ignore any received item that belongs to another customer.
- **FR-003**: Each entry MUST show: a type icon together with a type word (FR-020), a heading
  derived from the type (A-21), a shortened form of the message, the time as relative text
  ("5 minutes ago") with the exact date and time available both on pointer hover and to assistive
  technology, and a "View order" link to the order's page when the notification has an order
  reference.
- **FR-004**: Entries counted as new (FR-013) when the feed was opened MUST show a visible marker
  with the word "New" for the rest of that visit.
- **FR-005**: The feed MUST load one page at a time and offer "Load more" while more exist, with
  the count shown ("Showing 20 of 45"); later pages are appended, never duplicated, and a failed
  page keeps what is loaded and offers Retry next to the button.
- **FR-006**: The feed MUST be a list for assistive technology, each entry reachable and openable
  with the keyboard in reading order.
- **FR-007**: The feed MUST offer All and Order updates, held in the address; "Order updates"
  shows only status changes (Order received, Order confirmed, Order cancelled) and is applied to the loaded entries in the
  browser, because the platform filters by a single type only (A-22).

**Detail**

- **FR-008**: Each notification MUST be openable to show its icon and word, heading, full message,
  exact date and time and the "View order" link; a notification MUST also be openable directly by
  its own link.
- **FR-009**: For `ORDER_FAILURE_EXPLANATION`, the detail MUST show the message inside a block
  labelled "Written by the assistant from the order events", rendered as plain text, plus the
  "View order" link. The advisory fields (suggested action, confidence, source, prompt version)
  MUST NOT be shown or used.
- **FR-010**: A notification that does not exist, belongs to someone else, or has a malformed id
  MUST show "Notification not found" with a link back to the feed, identically in every case.
- **FR-011**: The explanation block on the order page (US-04) and in the notification detail MUST
  be the same shared element, with the same label and text handling, and the order page MUST keep
  all of its US-04 behaviour.

**Badge and "new"**

- **FR-012**: The header's notifications button MUST show the number of new notifications for a
  signed-in customer: nothing when 0, the number for 1–9, "9+" above 9; the count MUST be part of
  the button's accessible name.
- **FR-013**: Because the platform keeps no read state and offers no way to mark a notification
  read (A-20), a notification MUST count as new when it was recorded after the last time the
  customer opened the feed in this session and has not been opened in this session. Before the
  feed is first opened in a session, every notification of the customer counts as new. This memory MUST
  NOT be written to browser storage, MUST be compared using the platform's recorded times (never
  the device clock), and MUST be forgotten when the session ends.
- **FR-014**: Opening the feed MUST clear the badge; opening one notification MUST remove it from
  the count. Nothing is sent to the platform for either.
- **FR-015**: The badge MUST refresh when the app regains focus or the tab becomes visible, and
  every 30 seconds while the tab is visible; it MUST NOT refresh while the tab is hidden, and MUST
  make no request when no one is signed in or the person has no customer profile.
- **FR-016**: When a refresh raises the count, the app MUST announce politely, once, "1 new
  notification" or "N new notifications", without moving focus; the first count after sign-in and
  decreases are not announced.
- **FR-017**: A failure of the badge's request (any status, timeout, network error or invalid
  response) or of its rendering MUST NOT affect the rest of the header: the badge is hidden until a
  later refresh succeeds.
- **FR-018**: While the feed is open, it MUST refresh its first page on the same rhythm as the
  badge; new arrivals appear at the top, marked "New", are announced as in FR-016, and count as
  seen.

**Types, text and data**

- **FR-019**: Every response MUST be checked against the documented shape before use; a response
  that does not match is treated as an error (error state), never shown partially.
- **FR-020**: Each known type MUST have its own icon and word: Order received, Order confirmed,
  Order cancelled, Payment refunded, Cancellation explained. Any other type MUST show a neutral icon
  and the word "Update" with the message as plain text. Meaning MUST never rely on colour alone.
- **FR-021**: All platform and assistant text MUST be rendered as text, never interpreted as
  markup.

**States, errors, access**

- **FR-022**: The feed and the detail MUST each have four states: loading (a skeleton, shown only
  when loading takes more than 300 ms), empty (FR-023, feed only), error (message, Retry and the
  request reference when a response carries one) and success.
- **FR-023**: The empty feed MUST say "No notifications yet. Updates about your orders appear
  here." with a link to the shop.
- **FR-024**: `401` MUST be handled only by the app's central sign-in flow; `403` MUST show "You
  don't have access to notifications." without Retry; every other failure (`5xx`, `422`, timeout,
  network, invalid response) MUST show the error state.
- **FR-025**: Every request MUST have a time limit and MUST be cancelled when no longer needed
  (leaving the page, sign-out, a newer refresh). Reads MAY be retried automatically; nothing in
  this feature writes.

**Layout and accessibility**

- **FR-026**: The feed, detail and badge MUST work from 360 px wide without horizontal scrolling,
  with interactive targets of at least 44 × 44 px, visible focus, and WCAG 2.2 AA contrast; the
  whole flow (header button, filter, entries, Load more, detail, View order, back) MUST be usable
  with the keyboard alone.
- **FR-027**: Changing pages MUST move focus to the page heading and set the page title
  ("Notifications", the notification's heading for the detail).

**Privacy and logging**

- **FR-028**: No token, customer id, notification text, order content or explanation MAY be
  logged or sent in error reports; failures are logged with status and error code only.

**Documentation**

- **FR-029**: `docs/api-assumptions.md` MUST record the verified facts and the limitations (no
  title, no read state, no mark-as-read or delete, single-type filter, ownership, request id);
  the README feature list MUST include notifications; `docs/design-system.md` and `/styleguide`
  MUST be updated if a shared primitive or token changes.

### Key Entities

- **Notification**: a message the platform recorded about one of the customer's orders. Has an
  id, the customer it is for, the order it is about, a type, the message text (plain text, one
  line, up to about 500 characters for explanations and cancellation reasons) and the time it was
  recorded. Read-only for the customer; no read state, no title.
- **Notification type**: one of five documented kinds (order received, confirmed, cancelled,
  payment refunded, cancellation explained) or an unknown value; decides the icon, word and
  heading.
- **Failure explanation**: a notification of type cancellation explained; its text is written by
  the assistant from the order's events, is advisory only, and is shown labelled as such.
- **Seen marker** (this session only): the latest recorded time the customer has seen in the feed
  and the notifications opened one by one; decides what counts as new. Exists only in memory.

## Success Criteria _(mandatory)_

### Measurable Outcomes

- **SC-001**: After placing and cancelling an order as the demo customer, 100% of the
  notifications the platform recorded for those orders appear in the feed, including the
  assistant's explanation in its labelled block.
- **SC-002**: With the app open and the tab visible, a newly recorded notification shows in the
  header badge within 30 seconds, without a reload, in 100% of trials; returning to a hidden tab
  shows it within 2 seconds of the tab becoming visible.
- **SC-003**: While the tab is hidden, zero notification requests are made.
- **SC-004**: Opening the feed clears the badge in 100% of trials, and the badge never counts a
  notification the customer has already seen in the session.
- **SC-005**: A notification of an unknown type, and a failing badge request, cause zero crashes
  and zero broken header controls.
- **SC-006**: Every known type is distinguishable by icon and word with colour removed (greyscale
  check), and automated accessibility checks report zero violations on the feed, the detail and
  the header with a badge.
- **SC-007**: At 360 px wide, no screen of this feature scrolls horizontally, and every target is
  at least 44 × 44 px.
- **SC-008**: A customer can go from any page to reading a specific notification and its order in
  at most 3 actions (badge, entry, View order).
- **SC-009**: Zero notification texts, tokens or customer ids appear in logs during the end-to-end
  run, and the project's full quality gate passes.

## Clarifications

### Session 2026-12-02

- Q: Before the customer opens the feed for the first time in a session, which notifications
  count as new? → A: All of them (a returning customer sees what happened while away; "9+" when
  more than 9), until the feed is opened.
- Q: What does "Order updates" show, given every notification is about an order? → A: Order
  status changes only (Order received, Order confirmed, Order cancelled), applied in the browser
  to the loaded pages (A-22).

## Assumptions

- The contract in the Contract check is the source of truth; where the request differs, the
  contract wins (no title, no read state, no mark-as-read, no delete).
- "This session" means from sign-in until sign-out, expiry or a page reload: the session lives in
  memory only, so a reload starts a new session and the "new" markers start over (A-20).
- Headings are derived from the type because the platform sends no title (A-21): the heading is
  the type word ("Order confirmed"); unknown types use "Update".
- The list's short text is the message shortened to about two lines; the full text is in the
  detail.
- Every notification is about an order (documented `orderId`), so "View order" is expected on
  every known type; the link goes to the US-04 order page, which handles orders that do not exist
  or belong to someone else.
- The feed asks for 20 notifications per page (the platform's default).
- The badge counts from the newest notifications only, enough to know whether there are more than
  9 new ones; it does not page through the whole history.
- The request reference in error states appears only when a response carries one; Notifications
  documents none (A-02).
- The US-04 order page keeps reading explanations the way it does today; only the block that
  shows them is shared.
- The end-to-end test runs against a mocked network, so it does not need the platform running;
  the acceptance walk with `ana@example.com` runs against the local platform.
- Out of scope: push or browser notifications, email settings or preferences, deleting
  notifications (no documented endpoint), admin broadcast, an admin view of everyone's
  notifications.
