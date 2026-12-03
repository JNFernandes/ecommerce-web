# Quickstart: validating US-05 Notifications

How to prove the feature works. Contracts: [contracts/](contracts/); types:
[data-model.md](data-model.md); decisions: [research.md](research.md).

## Automated (after every task)

```bash
npm run check                                              # lint, format, typecheck, coverage ≥ 80 %, build + budgets
npx vitest run src/features/notifications                  # feature hooks and components
npx vitest run src/shared/api/services/notifications src/shared/lib/notifications src/shared/store/notificationsSeen
npx vitest run src/features/orders                         # US-04 must stay green (US4, FR-011)
npm run e2e -- e2e/notifications.spec.ts e2e/orders.spec.ts   # before finishing the story
```

Expected: all green; `features/notifications/pages` chunk ≤ 100 kB gzipped; the initial bundle
stays ≤ 200 kB (only the badge hook, the seen store and the helpers join it).

Tests that must exist (behaviour names, MSW only, fake timers, axe in every component test):

| Area     | Proves                                                                                                                                                                              |
| -------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Contract | `getNotification` path encoding, strip of advisory fields, 403/404/422/503/timeout/invalid; list with `offset`                                                                      |
| Helpers  | every type → icon word, unknown and `__proto__` → Update; badge text 0/1/9/10 → none/1/9/9+; relative time incl. future → "just now"; de-duplication drops foreign and repeats      |
| Seen     | all new before first open; watermark never moves back; tie on `createdAt`; opened ids; reset on session end; other owner sees an empty marker                                       |
| Badge    | count; 9+; label; no request signed out / no customer; 30 s refresh; none while hidden; immediate on visible; error hides badge, recovery shows it; one announcement per rise       |
| Feed     | own only (ADMIN fixture), newest first, New markers, load more without duplicates + focus, merge arrivals at top + announce + badge stays 0, gap → reset, filter in URL, states     |
| Detail   | full message; explanation block with label, literal markup, no advisory fields; not found same for unknown/foreign/malformed (no request); placeholder from feed; opened → badge −1 |
| Orders   | `OrderOutcome` renders through `AssistantExplanation`; existing US-04 tests unchanged                                                                                               |

## End-to-end (`e2e/notifications.spec.ts`, mocked network)

Mocks in `e2e/support/notifications.ts` (extended: stateful list with offset, detail by id,
`push` an arrival). Playwright's `page.clock` drives the 30 s rhythm (no sleeps).

1. Sign in as the fake customer with 12 notifications of every type → header bell says
   "Notifications, more than 9 unread", badge "9+".
2. Open the bell → feed shows 12 entries with "New", badge gone; axe passes.
3. `push` an arrival, advance the clock 30 s → it appears at the top marked "New", the status says
   "1 new notification", the badge stays clear.
4. Go to Shop, `push` another, advance 30 s → badge "1".
5. Open the badge → feed → the explanation entry → block labelled "Written by the assistant from
   the order events" → View order lands on `/orders/{id}` (≤ 3 actions, SC-008).
6. Browser Back twice → feed, focus on the explanation entry's link.
7. Hidden tab: emulate `visibilitychange` hidden, advance 90 s → zero notification requests;
   visible → one request at once (SC-002, SC-003).
8. 360 px viewport: no horizontal scroll on feed and detail; targets ≥ 44 px (SC-007).

## Manual acceptance (local platform, `ana@example.com`)

Prerequisites: `ecommerce-infra` compose up (gateway on `:8090`), `npm run dev`, Chrome DevTools.

Screen-reader output is checked in the **Chrome DevTools accessibility pane** (Elements →
Accessibility): an element's **Computed Properties → Name** is what a screen reader reads, and a
`role="status"` region's text changing is what it announces. Select the link itself (`<a>`), not
its decorative icon (`aria-hidden`) or its list item (no name). A real screen reader (NVDA or
Windows Narrator) may be used instead; say which in the PR.

- **Bell:** the header `<a href="/notifications">`; its Name carries the count.
- **Announcements:** the header `<span role="status">` right after the bell, and on the feed
  `<p role="status" data-live="notifications">` (Console:
  `document.querySelectorAll('[role="status"]')`).
- **Entries:** `<a id="notification-…">`; a new entry's Name ends with ", New".

1. Sign in as `ana@example.com`; note the badge (every notification counts before the feed is
   opened).
2. Place an order (US-03) → within 30 s the badge rises; the bell's Name gains the count and the
   header status region's text becomes "1 new notification".
3. Open Notifications → every entry's link Name ends with ", New"; "Order received", then "Order
   confirmed" or "Order cancelled" appear at the top while open, the feed's status region says "1
   new notification" and the badge stays clear.
4. For a cancelled order, open "Cancellation explained" → the labelled block; compare with the
   order page's block (identical label and text, US4).
5. Open `/notifications/00000000-0000-4000-8000-000000000000` and `/notifications/not-a-uuid` →
   both "Notification not found".
6. Switch to "Order updates", reload → filter kept.
7. Sign out, sign in as another customer in the same tab → none of the first customer's entries,
   markers or badge.
8. Greyscale (DevTools rendering emulation) → every type distinguishable by icon and word (SC-006).
9. Check the browser console and the logger output: no notification text, token or customer id
   (SC-009).

Screenshots for the PR: header badge (0, 3, 9+), feed (loading, empty, filtered empty, error,
success with New), detail (normal, explanation, not found), 360 px feed.
