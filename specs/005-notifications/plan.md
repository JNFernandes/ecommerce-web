# Implementation Plan: US-05 Notifications

**Branch**: `feature/US-05-notifications` | **Date**: 2026-12-02 | **Spec**: [spec.md](spec.md)

**Input**: Feature specification from `specs/005-notifications/spec.md`

## Summary

A signed-in customer gets a header badge with the number of new notifications on every page, a
feed at `/notifications` (newest first, own items only, "New" markers, "Load more", All / Order
updates in the URL) and a detail at `/notifications/:notificationId` that shows the full message,
with the assistant's explanation in a labelled block shared with the US-04 order page.

One "head" read (`GET /notifications?customerId={own}&limit=20`) feeds both the badge and the
feed's first page; it refreshes every 30 s while the tab is visible and at once on focus, never
while hidden. Because Notifications keeps no read state and has no write endpoint (A-20), "new"
is a session-only seen marker in memory (`shared/store/notificationsSeen`), compared with the
platform's `createdAt` and reset on every session start and end. Arrivals while the feed is open
are merged into its first page in the query cache, announced politely and counted as seen.

Details: [research.md](research.md) (R1–R16) · [data-model.md](data-model.md) ·
[contracts/](contracts/) · [quickstart.md](quickstart.md).

## Technical Context

**Language/Version**: TypeScript ~6.0 (strict, `noUncheckedIndexedAccess`), Node ≥ 24.

**Primary Dependencies**: React 19, React Router 8 (`useSearchParams`, history state), TanStack
Query 5 (`useQuery` with `select`, `useInfiniteQuery`, `refetchInterval`, `focusManager`),
Zustand 5 (new seen-marker store), zod 4, Tailwind CSS 4. No new dependency.

**Storage**: N/A. Notifications in TanStack Query; the seen marker in an in-memory Zustand store
(ids and one timestamp, no text); the filter in the URL; focus target in history state. Nothing in
browser storage.

**Testing**: Vitest, Testing Library, vitest-axe, MSW (stateful feed and detail handlers), fake
timers and `focusManager.setFocused` for the 30 s rhythm; Playwright
`e2e/notifications.spec.ts` with `page.route` mocks and `page.clock`.

**Target Platform**: Evergreen browsers, same origin behind the gateway:
`GET /api/notifications`, `GET /api/notifications/{id}`.

**Project Type**: Single-page web application (frontend only).

**Performance Goals**: Badge reflects a new notification within 30 s visible and within 2 s of
the tab becoming visible (SC-002); zero requests while hidden (SC-003); one request per 30 s app
wide; notifications chunk ≤ 100 kB gzipped; initial bundle grows only by the badge hook, seen
store and helpers (a few kB).

**Constraints**: Documented fields only (no title, no read state, single-type filter). Read-only
(nothing written). Every read abortable with a timeout. Message and explanation rendered as text.
Advisory explanation fields stripped. WCAG 2.2 AA, 44×44 px, 360 px. No token, id or text in logs.

**Scale/Scope**: 2 screens (feed replaces the placeholder, detail new) + header badge; 1 new REST
read (`getNotification`) + reuse of `listNotifications`; 1 new primitive (`AssistantExplanation`),
1 new icon, 1 changed primitive (`AppHeader`); 1 new store; 1 ADR (0006); 1 e2e spec.

No NEEDS CLARIFICATION remain: both spec questions were answered in Clarifications (2026-12-02);
technical choices are R1–R16.

## Constitution Check

_GATE: Must pass before Phase 0 research. Re-checked after Phase 1 design (below)._

| #    | Principle                | How this plan complies                                                                                                                                                                                                                                                                                                                                               | Status |
| ---- | ------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------ |
| I    | Layered architecture     | Screens, components, hooks in `features/notifications` with one key factory (`notificationsKeys`). The header badge is a feature hook called by `AppLayout` (app → features); `AppHeader` only renders. Pure helpers in `shared/lib`, seen marker in `shared/store`, API in `shared/api`. No feature-to-feature import (the explanation block moves to `shared/ui`). | ✅     |
| II   | Security first           | All HTTP via `shared/api`; id encoded in the path and UUID-checked first; `customerId` sent **and** enforced client-side (ADMIN tokens see all). `401` only through `handleUnauthorized`. Messages are React text nodes. Seen marker in memory only, reset per session; no browser storage.                                                                          | ✅     |
| III  | Assistant                | No chat. Explanation text carries "Written by the assistant from the order events" in one shared block; advisory fields are stripped at the boundary and never shown or used.                                                                                                                                                                                        | ✅     |
| IV   | Reliability & live state | Every read has the client timeout, bounded safe-read retries and an abort signal. Badge refresh: 30 s visible, at once on focus/visible, none when hidden (R4), recorded in ADR 0006 (order polling stays ADR 0005). Badge failure hides only the badge (`select` + query error, R3). Nothing written or optimistic.                                                 | ✅     |
| V    | API contracts            | Two documented reads, zod-validated; invalid → error state. Unknown type → "Update" + neutral icon. Gaps A-20 to A-23 recorded; the "new" rule and the browser-side filter are isolated behind feature hooks.                                                                                                                                                        | ✅     |
| VI   | Design system            | New `AssistantExplanation` primitive (used twice), `RefundIcon`, `AppHeader` badge cap; tests, `/styleguide` and `docs/design-system.md` in the same PR. Type is colour + icon + word. Tokens only.                                                                                                                                                                  | ✅     |
| VII  | UX quality               | Four states on feed and detail plus filtered-empty, no-customer and forbidden ([ui.md](contracts/ui.md)); skeleton after 300 ms; plain copy; filter and detail deep-linkable; Back works and restores focus.                                                                                                                                                         | ✅     |
| VIII | Accessibility            | List semantics; count in the bell's accessible name; "New" as a word; exact time as text; polite announcements once per rise; focus to `h1` on navigation, to the entry on Back, to the first added entry after Load more; 44 px; axe in every component test and the e2e.                                                                                           | ✅     |
| IX   | Performance              | Pages in their own lazy chunk; badge surface kept light (`index.ts` vs `pages.ts`); one shared read per 30 s; 20 per page; no new dependency.                                                                                                                                                                                                                        | ✅     |
| X    | Observability & privacy  | Logger only; failures log `read`, `status`, `code`; no ids, customer ids or messages. No request id documented (A-02): reference shown only when present.                                                                                                                                                                                                            | ✅     |
| XI   | Coverage                 | Every new module, hook, component and primitive has happy and error/edge tests; 80 % gate.                                                                                                                                                                                                                                                                           | ✅     |
| XII  | Testing strategy         | Unit (helpers, time, store), hook and component tests with axe and fake timers, extended Notifications contract test, e2e for the badge → feed → detail → order flow. Behavioural names, role queries, no sleeps.                                                                                                                                                    | ✅     |
| XIII | Branching                | `feature/US-05-notifications`; `feat(US-05): …`; screenshots listed in the quickstart.                                                                                                                                                                                                                                                                               | ✅     |
| XIV  | Build integrity          | `npm run check` after every task; `npm run e2e` before finishing.                                                                                                                                                                                                                                                                                                    | ✅     |
| Docs | Documentation standards  | ADR 0006 + index; `docs/api-assumptions.md` (A-20 to A-23, drafted); `docs/design-system.md` + `/styleguide`; README feature list; `src/features/README.md`; `src/shared/lib/README.md`; `src/shared/store/README.md`.                                                                                                                                               | ✅     |

**Result**: PASS, no violations.

**Post-design re-check (after Phase 1)**: PASS.

- Only documented fields and endpoints appear; `type` is never sent (A-22), nothing is written
  (the API is `GET`-only).
- Server data stays in TanStack Query: the head merge (`mergeHead`) writes into the query cache;
  the seen store holds ids and a timestamp only, and the feed's visit state holds ids only.
- Feed and detail list every state in [contracts/ui.md](contracts/ui.md).
- The only new live loop is the 30 s badge refresh, documented in ADR 0006; it pauses while
  hidden as principle IV requires of polling.
- `useRouteFocus` (app) gains a history-state focus target; it still falls back to the `h1`, so
  no other route changes behaviour.

## Project Structure

### Documentation (this feature)

```text
specs/005-notifications/
├── spec.md
├── plan.md                        # this file
├── research.md                    # Phase 0: R1–R16
├── data-model.md                  # Phase 1
├── quickstart.md                  # Phase 1: automated, e2e and manual validation
├── contracts/
│   ├── notifications-api.md       # list + detail as used here; answers; contract test; MSW
│   ├── notifications-module.md    # shared / feature / app module surfaces
│   └── ui.md                      # routes, copy, states, primitives, keyboard order
├── checklists/requirements.md
└── tasks.md                       # Phase 2 (/speckit-tasks)
```

### Source code (repository root)

```text
src/
├── app/
│   ├── AppLayout.tsx                  # CHANGE: useNotificationBadge → AppHeader
│   ├── routes.tsx                     # CHANGE: notifications pages + notifications/:notificationId
│   ├── sessionWiring.ts               # CHANGE: resetSeenMarker on start and end
│   ├── useRouteFocus.ts               # CHANGE: history-state focusTarget
│   ├── main.tsx                       # CHANGE: focusManager listens to window focus too
│   └── styleguide/StyleguidePage.tsx  # CHANGE: AssistantExplanation, RefundIcon, badge 9+
├── features/
│   ├── notifications/                 # FILL (placeholder replaced)
│   │   ├── index.ts, pages.ts, notificationsKeys.ts
│   │   ├── lib/feedFilter.ts, lib/mergeHead.ts                               (+ tests)
│   │   ├── hooks/useNotificationBadge, useNotificationsFeed, useNotification, useFeedFilter (+ tests)
│   │   ├── components/NotificationTypeLabel, NotificationEntry, NotificationList,
│   │   │              NotificationsEmpty, NotificationTime                   (+ tests)
│   │   └── NotificationsPage.tsx, NotificationDetailPage.tsx                 (+ tests)
│   └── orders/components/OrderOutcome.tsx   # CHANGE: uses AssistantExplanation
└── shared/
    ├── api/services/
    │   ├── notifications.ts           # CHANGE: getNotification
    │   └── notifications.contract.test.ts  # CHANGE
    ├── lib/
    │   ├── notifications.ts           # NEW: kinds, words, badge text/label, dedupe, isNew, messages
    │   ├── time.ts                    # CHANGE: formatRelativeTime
    │   └── useNow.ts                  # NEW
    ├── store/notificationsSeen.ts     # NEW
    ├── ui/
    │   ├── AssistantExplanation.tsx   # NEW (+ test)
    │   ├── AppHeader.tsx              # CHANGE: count | null, cap 9, announcement
    │   └── icons.tsx                  # CHANGE: RefundIcon
    └── test/handlers/notifications.ts # CHANGE: stateful feed, detail, every-type fixtures

e2e/notifications.spec.ts (NEW), e2e/support/notifications.ts (CHANGE)
docs/adr/0006-session-only-new-notifications.md (NEW), docs/adr/README.md, docs/design-system.md,
docs/api-assumptions.md, README.md, src/features/README.md, src/shared/lib/README.md,
src/shared/store/README.md   # CHANGE
```

**Structure Decision**: The existing `app → features → shared` layout is kept. `features/notifications`
owns both screens and every notifications hook, including the badge hook that `AppLayout` calls.
The explanation block becomes a `shared/ui` primitive so `orders` and `notifications` never import
each other. The feature splits an eager `index.ts` (badge) from lazy `pages.ts` (screens), as
`orders` does.

## Delivery order (input for /speckit-tasks)

1. **Foundation**: `shared/lib/notifications.ts`, `formatRelativeTime`, `useNow`;
   `notificationsSeen` store + `sessionWiring`; `getNotification` + contract tests; MSW feed,
   detail and every-type fixtures; `notificationsKeys`, `index.ts` / `pages.ts`, routes;
   `AssistantExplanation` + `RefundIcon` (tests, styleguide, design-system doc); `OrderOutcome`
   on the primitive (US-04 tests green).
2. **US1 Feed (P1)**: `useNotificationsFeed` (head as page 0, scoping, dedupe, load more, New
   snapshot), `NotificationTypeLabel`, `NotificationTime`, `NotificationEntry`,
   `NotificationList`, `NotificationsEmpty`, `NotificationsPage` (all states).
3. **US2 Badge (P1)**: `useNotificationBadge` (select-derived count, 30 s / focus / hidden,
   announcement), `AppHeader` cap and `null`, `AppLayout` wiring, `focusManager` window focus,
   `mergeHead` + feed arrivals (FR-018).
4. **US3 Detail (P1)**: `useNotification` (UUID, not-found rules, placeholder, `markOpened`),
   `NotificationDetailPage` with the explanation block; focus return (`useRouteFocus`
   `focusTarget`, Back).
5. **US4 Shared explanation (P2)**: verify both blocks identical (test comparing rendered label
   and text handling), US-04 suite unchanged.
6. **US5 Filter (P3)**: `useFeedFilter`, `Tabs`, filtered-empty state.
7. **Polish**: ADR 0006 + index; READMEs; api-assumptions final pass; `e2e/notifications.spec.ts`;
   screenshots; `npm run check` + `npm run e2e`; manual acceptance (quickstart).

## Complexity Tracking

No constitution violations to justify.
