---
description: 'Task list for US-05 Notifications'
---

# Tasks: US-05 Notifications

**Input**: Design documents from `specs/005-notifications/`

**Prerequisites**: [plan.md](plan.md), [spec.md](spec.md), [research.md](research.md) (R1–R16),
[data-model.md](data-model.md), [contracts/](contracts/), [quickstart.md](quickstart.md)

**Tests**: Required. The constitution (XI, XII) asks for happy and error tests for every new
module, an axe check in every component test, a contract test per consumed API, and an e2e test
for each critical flow (badge → feed → detail → order). Test tasks come before the code they cover
within each phase; write them first and see them fail.

**Organization**: One phase per user story, in the plan's delivery order: US1 (feed), US2 (badge),
US3 (detail), US4 (shared explanation), US5 (filter). US2's live merge of arrivals into the feed
(FR-018) is built in US2 because it rides on the badge's 30-second head read.

## Format: `[ID] [P?] [Story] Description`

- **[P]**: Can run in parallel (different files, no dependency on an unfinished task)
- **[Story]**: US1 Read my notifications (P1), US2 See at a glance that something new arrived
  (P1), US3 Open one notification (P1), US4 The same explanation on the order page (P2), US5
  Narrow the feed to order updates (P3)

## Rules that apply to every task

- After every task, run `npm run check` (lint with zero warnings, format, typecheck, coverage ≥ 80%
  on `src/features` and `src/shared`, build budgets). Never move on with a failing gate.
- Layers: `app → features → shared`. `features/notifications` never imports `features/orders` (or
  any other feature); the explanation block is the `shared/ui` primitive `AssistantExplanation`.
  Components render; hooks own queries and logic. One key factory:
  `src/features/notifications/notificationsKeys.ts`. The eager surface is
  `src/features/notifications/index.ts` (badge hook, keys); screens live only in the lazy
  `src/features/notifications/pages.ts`.
- Tests: MSW for HTTP (unhandled requests fail; register scenarios per test with `server.use` from
  `src/shared/test/server.ts`), query by role and name, names like
  `should_show_9_plus_when_more_than_9_notifications_are_new`, fake timers instead of sleeps (30 s
  rhythm, 300 ms skeleton, `useNow`), `focusManager.setFocused(false | true | undefined)` for
  hidden/visible, fake fixtures with fake UUIDs (`00000000-0000-4000-8000-0000000000NN`),
  `expectNoAxeViolations` (from `src/shared/test/axe.ts`) in every component test,
  `renderWithProviders` from `src/shared/test/render.tsx`.
- Copy comes verbatim from [contracts/ui.md](contracts/ui.md). Fields come only from
  [contracts/notifications-api.md](contracts/notifications-api.md): no title, no read state, no
  write request (the API is `GET`-only), `type` is never sent as a filter (A-22).
- "New" is decided only from the platform's `createdAt` and the in-memory seen marker
  (`src/shared/store/notificationsSeen.ts`); never `Date.now()`, never browser storage.
- Message and explanation text are React text nodes only (no `dangerouslySetInnerHTML`, no
  markdown). Ids go through `encodeURIComponent` / `URLSearchParams`.
- Logging only through `src/shared/lib/logger.ts`:
  `logger.warn('notifications read failed', { read, status, code })`; never tokens, customer ids,
  notification ids, order ids or message text.
- Commits: `feat(US-05): …` on `feature/US-05-notifications`.

---

## Phase 1: Setup

**Purpose**: A green baseline and the notifications feature's eager/lazy split.

- [x] T001 Confirm the branch is `feature/US-05-notifications`, run `npm ci` and `npm run check` from the repository root (`package.json`), and record any pre-existing failure before changing code
- [x] T002 Create `src/features/notifications/pages.ts` (doc comment "Lazy route pages of the notifications feature.") re-exporting the existing placeholder `NotificationsPage`; point the `notifications` route in `src/app/routes.tsx` at `(await import('@/features/notifications/pages')).NotificationsPage`; reduce `src/features/notifications/index.ts` to a doc-commented public surface without screens (it gains `notificationsKeys` in T017 and `useNotificationBadge` in T046); keep `src/app/routes.test.tsx` and `src/features/notifications/NotificationsPage.test.tsx` green

---

## Phase 2: Foundational (blocking)

**Purpose**: Pure helpers, relative time, the seen marker and its session wiring, the detail read,
the MSW feed/detail handlers, the query keys and the explanation primitive. Every user story phase
depends on this.

**⚠️ CRITICAL**: No user story work can begin until this phase is complete.

### Shared helpers (R5, R9, R10, R11, R14, data-model "Derived view types")

- [x] T003 [P] Write `src/shared/lib/notifications.test.ts` covering: `notificationKind` for each of `ORDER_RECEIVED`, `ORDER_CONFIRMED`, `ORDER_CANCELLED`, `PAYMENT_REFUNDED`, `ORDER_FAILURE_EXPLANATION` and for `SOMETHING_NEW`, `''`, `__proto__`, `constructor` (→ `unknown`, no throw); `kindWord` ("Order received", "Order confirmed", "Order cancelled", "Payment refunded", "Cancellation explained", "Update"); `isOrderUpdate` (true only for received, confirmed, cancelled); `newNotificationsMessage` (1 → "1 new notification", 3 → "3 new notifications"); `badgeText` (`null`/0 → `null`, 1 → "1", 9 → "9", 10 → "9+"); `badgeLabel` (`null`/0 → "Notifications", 3 → "Notifications, 3 unread", 10 → "Notifications, more than 9 unread"); `dedupeNotifications` (flattens pages, first occurrence by `id` wins, drops items whose `customerId` is not the given one); `isNewNotification` with a `SeenMarkerView` (watermark `null` → every item new; later `createdAt` → new; earlier → not new; equal `createdAt` → new only when the id is not in `watermarkIds`; id in `openedIds` → never new; unparsable `createdAt` → not new)
- [x] T004 Create `src/shared/lib/notifications.ts` per T003 and [contracts/notifications-module.md](contracts/notifications-module.md): export `NotificationKind`, `SeenMarkerView` (`{ watermark: string | null; watermarkIds: ReadonlySet<string>; openedIds: ReadonlySet<string> }`, defined here so the store imports it from `shared/lib` and not the reverse), `notificationKind` (lookup table with `Object.hasOwn`), `kindWord`, `isOrderUpdate`, `newNotificationsMessage`, `badgeText`, `badgeLabel`, `dedupeNotifications`, `isNewNotification` (times via `Date.parse`, `NaN` → not new); pure, no React, no I/O
- [x] T005 [P] Extend `src/shared/lib/time.test.ts` with `formatRelativeTime(iso, nowMs)`: < 60 s → "just now"; a future time (device clock behind) → "just now"; 5 min → "5 minutes ago"; 1 h → "1 hour ago"; 1 day → "yesterday"; 6 days → "6 days ago"; ≥ 7 days → the `formatDate` text; `null`, `''` and invalid ISO → "—"; fixed `nowMs`, no real clock
- [x] T006 Add `formatRelativeTime(iso: string | null, nowMs: number): string` to `src/shared/lib/time.ts` per T005 with `Intl.RelativeTimeFormat('en', { numeric: 'auto' })` (existing exports unchanged)
- [x] T007 [P] Write `src/shared/lib/useNow.test.ts`: returns `Date.now()` on mount; re-renders with the new time every `intervalMs` (fake timers); stops ticking while `focusManager.isFocused()` is false and re-reads at once when focus returns; clears its timer on unmount
- [x] T008 Create `src/shared/lib/useNow.ts` per T007 (`useNow(intervalMs: number): number`, a `setInterval` gated by TanStack's `focusManager.subscribe`), and document it in `src/shared/lib/README.md`

### Seen marker (R5, R7, data-model "SeenMarker", FR-013)

- [x] T009 [P] Write `src/shared/store/notificationsSeen.test.ts`: initial marker is empty (`watermark: null`); `markFeedSeen(owner, items)` sets the watermark to the newest `createdAt` and records the ids at that time; a later call with older items never moves it back; a call with items at the same time adds them to `watermarkIds`; items with an unparsable `createdAt` are ignored; `markOpened(owner, id)` adds to `openedIds`; `useSeenMarker(otherOwner)` returns an empty marker (watermark `null`, empty sets) while the store belongs to `owner`; a call for a different owner first resets the marker to that owner; `resetSeenMarker()` empties everything; no `localStorage`/`sessionStorage` access (spy)
- [x] T010 Create `src/shared/store/notificationsSeen.ts` per T009 (Zustand, memory only; state `{ ownerId, watermark, watermarkIds, openedIds }`; exports `useSeenMarker`, `markFeedSeen`, `markOpened`, `resetSeenMarker`; imports `SeenMarkerView` from `@/shared/lib/notifications`; stores ids and one timestamp only, never text) and document it in `src/shared/store/README.md`
- [x] T011 [P] Extend `src/app/sessionWiring.test.ts`: the seen marker is reset on every session start (sign-in as the same or another user) and on every session end (`signedOut`, `401`, expiry); existing cart and cache assertions unchanged
- [x] T012 Call `resetSeenMarker()` in both `onSessionStart` and `onSessionEnd` in `src/app/sessionWiring.ts` per T011 and update its doc comment

### Notifications read API ([contracts/notifications-api.md](contracts/notifications-api.md), R8, R15)

- [x] T013 [P] Extend `src/shared/test/handlers/notifications.ts`: switch fixture ids to fake UUIDs (`00000000-0000-4000-8000-0000000000NN`, keeping every existing factory and the US-04 tests green); add `notificationsUrls.one` (`*/api/notifications/:id`); add `feed(fixtures)` — stateful, honours `customerId`, `limit` and `offset`, returns `{ items, total, limit, offset }` newest first as given, `push(item)` prepends an arrival, records requests; add `one(fixtures)` — the fixture by id (foreign fixtures as they are, for the ADMIN scenario), `404 {"detail": "…"}` for unknown ids, plus `failure(status)`, `timeout`, `invalidBody` variants for the detail; add `everyType()` — one fixture per documented type, one `SOMETHING_NEW`, one with message `<b>card</b> declined <script>x</script>`, one with a 500-character message, one foreign-customer fixture; all values obviously fake
- [x] T014 [P] Extend `src/shared/api/services/notifications.contract.test.ts`: `getNotification` calls `GET /api/notifications/{encoded id}` with the bearer token; parses an item and strips `channel`, `status`, `sourceEventId`, `suggestedAction`, `source`, `confidence`, `promptVersion`; `404` → `ApiError` `notFound`, `422` → `badRequest`, `403` → `forbidden`, `401` → the central handler only, `503` after the bounded retries, timeout, invalid body → `invalidResponse`, abort via `signal`; `listNotifications` sends `limit` and `offset` for a later page
- [x] T015 Add `getNotification(id, { signal })` to `src/shared/api/services/notifications.ts` per T014 (`notificationsPaths.one`, `notificationItemSchema`, `auth: 'session'`, default timeout, abortable); update the module doc comment to cite specs/005-notifications/contracts/notifications-api.md

### Notifications feature cache (data-model "Queries", R2, R6)

- [x] T016 [P] Write `src/features/notifications/notificationsKeys.test.ts`: `notificationsKeys.head(c)` = `['notifications','head',c]`, `feed(c)` = `['notifications','feed',c]`, `detail(id)` = `['notifications','detail',id]`; `headQuery(customerId)` fetches `GET /api/notifications?customerId={c}&limit=20&offset=0` (MSW recorded request) and never sends `type`; `HEAD_LIMIT` is 20
- [x] T017 Create `src/features/notifications/notificationsKeys.ts` per T016: the key factory, `HEAD_LIMIT = 20`, and `headQuery(customerId)` (`queryOptions` with `queryFn: ({ signal }) => listNotifications({ customerId, limit: HEAD_LIMIT, offset: 0 }, { signal })` and `staleTime: 25_000`; the refresh rhythm is added by the badge hook in T046); export `notificationsKeys` from `src/features/notifications/index.ts`

### Primitives ([contracts/ui.md](contracts/ui.md#primitives-used), R10, R12)

- [x] T018 [P] Write `src/shared/ui/AssistantExplanation.test.tsx`: shows the label "Written by the assistant from the order events" (`EXPLANATION_LABEL` from `@/shared/lib/orders`) and the text; markup text (`<b>card</b> declined <script>x</script>`) appears literally and creates no element; line breaks are preserved; `children` render inside the block; `headingLevel` 2/3 render the label as that heading level when given (plain paragraph otherwise, matching US-04); a 500-character text wraps (`break-words`); axe passes
- [x] T019 Create `src/shared/ui/AssistantExplanation.tsx` per T018 (`{ text: string; headingLevel?: 2 | 3; children?: ReactNode }`, the markup and classes moved from `src/features/orders/components/OrderOutcome.tsx`: `rounded-panel bg-spruce-tint p-4`, label `text-sm font-semibold text-ink`, text `max-w-prose text-base break-words whitespace-pre-line text-ink`); tokens only, no inline styles
- [x] T020 [P] Add a decorative `RefundIcon` (`aria-hidden`, same `IconProps` and stroke style as its neighbours) to `src/shared/ui/icons.tsx`
- [x] T021 Add `AssistantExplanation` (short and 500-character text, with a "View order" child) and `RefundIcon` to `src/app/styleguide/StyleguidePage.tsx`, and document both in `docs/design-system.md` (usage, props, "text is always a text node")

**Checkpoint**: Helpers, seen marker, detail read, handlers, keys and the explanation primitive
tested; user stories can start.

---

## Phase 3: User Story 1 - Read my notifications (Priority: P1) 🎯 MVP

**Goal**: `/notifications` lists the signed-in customer's own notifications, newest first, each
with icon + word, heading, shortened text, relative + exact time, "View order", "New" markers for
unseen entries, "Load more" with "Showing X of Y", and every state.

**Independent Test**: Sign in as a customer with notifications of every known type plus one
unknown type (`everyType()`), open Notifications, check each entry, follow a "View order" link and
load a second page.

### Tests for User Story 1

- [x] T022 [P] [US1] Write `src/features/notifications/hooks/useNotificationsFeed.test.tsx`: no `customerId` → state `noCustomer` and zero requests; page 0 comes from the head query (one request, shared with `notificationsKeys.head`); rows newest first, own only (foreign fixture dropped), de-duplicated; each row is a `NotificationRow` (`kind`, `word`, `message`, `createdAt`, `orderId`, `isNew`); before the feed was ever opened every row is new, then `markFeedSeen` is called so the seen marker's watermark is the newest `createdAt` while the visit's rows keep `isNew` (snapshot, R7); a second visit shows only later items as new; `loadMore` requests `offset` = items received so far, appends without duplicates (MSW shifts the window by one), sets `firstNewRowId` to the first added row, `hasMore` false once `loadedCount` reaches `total`; rows from Load more are never new; a failed later page keeps the rows and exposes `moreError` + `retryMore`; `403` → `forbidden`; `401` → central handler only; `500`, timeout and invalid body → `error` with `retry` and the request reference when `X-Request-Id` is present; empty → `empty`; failures log `{ read: 'feed', status, code }` and no id or text
- [x] T023 [P] [US1] Write `src/features/notifications/components/NotificationTypeLabel.test.tsx`: every kind shows its icon and word (R10 table); `unknown` shows `InfoIcon` and "Update"; icons are `aria-hidden` and the word is text (greyscale-safe); axe passes
- [x] T024 [P] [US1] Write `src/features/notifications/components/NotificationTime.test.tsx`: renders `<time dateTime={iso}>` with the relative text, a `title` with `formatDateTime(iso)` and an `sr-only` ", {exact}" suffix; a future `createdAt` reads "just now"; invalid ISO shows "—" without a `title`; the text updates when `useNow` ticks (fake timers); axe passes
- [x] T025 [P] [US1] Write `src/features/notifications/components/NotificationEntry.test.tsx`: an `li` whose heading link (`id="notification-{id}"`) goes to `/notifications/{encoded id}` with the type word as visible text; "New" pill with the word "New" and the link's accessible name "Order confirmed, new" only when `isNew`; message rendered literally (markup fixture), clamped to two lines with `break-words`; "View order" links to `/orders/{encodeURIComponent(orderId)}` and is described by the heading (`aria-describedby`); no "View order" when `orderId` is `null`; unknown kind shows "Update"; link targets ≥ 44 px (`min-h-11`); axe passes
- [x] T026 [P] [US1] Write `src/features/notifications/components/NotificationList.test.tsx`: a `list` with one `listitem` per row in order; "Showing 20 of 45"; "Load more" only when `hasMore`, disabled with a busy label while loading; after a load the first added entry's link receives focus; a `moreError` shows the inline alert "We couldn't load more notifications." with **Retry** next to the button; axe passes
- [x] T027 [P] [US1] Write `src/features/notifications/components/NotificationsEmpty.test.tsx` (default variant): `EmptyState` "No notifications yet" / "Updates about your orders appear here." with the link "Go to the shop" to `/`; axe passes
- [x] T028 [P] [US1] Rewrite `src/features/notifications/NotificationsPage.test.tsx` for the real page (MSW `feed(everyType())`): `<title>` and `h1` "Notifications"; entries for every type, unknown as "Update", markup literal; "New" markers on first open; Load more flow; skeleton (`LoadingRegion` "Loading notifications", four entry-shaped skeletons) only after 300 ms (fake timers); empty state; no-customer `NoAccessState` "Notifications are available for customer accounts." with zero requests; `403` → "You don't have access to notifications." without Retry; `500`/timeout/invalid → `ErrorState` "We couldn't load your notifications." + Retry + "Reference: req-fake-notifications-1"; Retry recovers; no horizontal overflow classes at 360 px (`min-w-0`, `break-words`); axe in success, empty and error

### Implementation for User Story 1

- [x] T029 [US1] Create `src/features/notifications/hooks/useNotificationsFeed.ts` per T022 and data-model "FeedView" (without the head merge and the filter, added in T047 and T068): `useInfiniteQuery` on `notificationsKeys.feed(customerId)`, `initialPageParam: 0`, page 0 via `queryClient.fetchQuery({ ...headQuery(customerId), staleTime: 0 })`, later pages `listNotifications({ customerId, limit: 20, offset })`; rows from `dedupeNotifications`; New snapshot (`visitNewIds`) on first data then `markFeedSeen`; `loadMore` / `retryMore` / `firstNewRowId`; `ApiError` → state mapping; failure logging; `enabled` only with a session `customerId`
- [x] T030 [P] [US1] Create `src/features/notifications/components/NotificationTypeLabel.tsx` per T023 (kind → icon from `src/shared/ui/icons.tsx` and status colour token; word from `kindWord`)
- [x] T031 [P] [US1] Create `src/features/notifications/components/NotificationTime.tsx` per T024 (`formatRelativeTime(iso, useNow(60_000))`, `formatDateTime`)
- [x] T032 [US1] Create `src/features/notifications/components/NotificationEntry.tsx` per T025, using `NotificationTypeLabel` and `NotificationTime`
- [x] T033 [US1] Create `src/features/notifications/components/NotificationList.tsx` per T026 (`ul` of `NotificationEntry`, "Showing X of Y", `Button` "Load more", inline `Alert` + Retry, focus to `firstNewRowId`'s link after a load)
- [x] T034 [P] [US1] Create `src/features/notifications/components/NotificationsEmpty.tsx` per T027 (`EmptyState` + link; the filtered variant is added in T060)
- [x] T035 [US1] Replace `src/features/notifications/NotificationsPage.tsx` per T028: `<title>`, `h1 tabIndex={-1}`, the feed's polite `role="status"` region (empty until T047), and one view per `FeedView.state` (`LoadingRegion`/`Skeleton` after 300 ms via `useDelayedFlag`, `NotificationsEmpty`, `NoAccessState`, `ErrorState`, `NotificationList`); keep it exported from `src/features/notifications/pages.ts`

**Checkpoint**: US1 works on its own: the Notifications page shows the customer's own feed with New
markers, paging and every state.

---

## Phase 4: User Story 2 - See at a glance that something new arrived (Priority: P1)

**Goal**: The header bell shows the number of new notifications on every page ("9+" above 9),
refreshes every 30 s while visible and at once on focus/visible, never while hidden, announces
rises politely, hides on any failure, clears when the feed opens; arrivals while the feed is open
are merged at its top, marked New, announced and counted as seen.

**Independent Test**: Sign in, stay on the Shop page, push a new notification in the mock and
advance 30 s → badge increments and "1 new notification" is announced; hide the tab and advance
90 s → zero requests; show it → one request at once; open the feed → badge clears.

### Tests for User Story 2

- [x] T036 [P] [US2] Write `src/features/notifications/lib/mergeHead.test.ts`: head items not in the feed cache are prepended to page 0 in head order and their ids returned in `added`; `total` taken from the head; nothing changes when every head id is already loaded; a full head (20 items) sharing no id with the loaded feed resets the feed query (`reset: true`, `resetQueries` called) instead of leaving a gap; foreign items are ignored; no feed cache → no-op
- [x] T037 [P] [US2] Write `src/features/notifications/hooks/useNotificationBadge.test.tsx`: signed out or no `customerId` → `count: null` and zero requests; before the feed was opened every own item counts (12 items → 12, `badgeText` "9+"); after `markFeedSeen` only later items count; opened ids are excluded; foreign items never count; refetches every 30 s while focused (fake timers, MSW `push`), none while `focusManager.setFocused(false)` for 90 s, one at once on `setFocused(true)`; a rise between two successful answers sets `announcement` to "1 new notification" / "N new notifications" exactly once; first count after sign-in, decreases, errors and recovery are silent; `500`, timeout, invalid body and a throwing `select` → `count: null` (header unaffected), next successful refresh shows it again; failures log `{ read: 'head', status, code }` only; sign-out cancels the read and a new sign-in starts with a fresh count
- [x] T038 [P] [US2] Extend `src/shared/ui/layout.test.tsx` for `AppHeader`: `unreadNotifications: null` and `0` → no badge and accessible name "Notifications"; 3 → visible "3" (`aria-hidden`) and name "Notifications, 3 unread"; 10 → "9+" and "Notifications, more than 9 unread"; the cart badge keeps its 99 cap; `notificationsAnnouncement` is rendered in an `sr-only` `role="status"` region; every other header control still renders and works when the count is `null`; axe passes with a badge
- [x] T039 [P] [US2] Extend `src/app/AppLayout.test.tsx`: signed in with notifications (MSW `feed`) the bell shows the count and label; signed out → no bell request (no unhandled MSW request) and no badge; a failing head read leaves the header working without a badge
- [x] T040 [P] [US2] Write `src/app/queryClient.test.ts` for `setupFocusEvents()`: TanStack's `focusManager` reports focused after a window `focus` event and after `visibilitychange` to visible, unfocused when the document is hidden; the returned cleanup removes both listeners
- [x] T041 [P] [US2] Extend `src/features/notifications/hooks/useNotificationsFeed.test.tsx` (after T022): while the feed is mounted a head refresh with one arrival prepends it, marks it `isNew`, sets `announcement` "1 new notification" once, calls `markFeedSeen` so the badge count stays 0; a gap (full head, no shared id) resets the feed to the head; rows never duplicate across merge + Load more
- [x] T042 [P] [US2] Extend `src/features/notifications/NotificationsPage.test.tsx` (after T028): with the feed open, `push` + advance 30 s → the arrival appears at the top with "New" and the page status says "1 new notification"; the header badge (rendered via `AppLayout` route test helper) stays without a number

### Implementation for User Story 2

- [x] T043 [US2] Create `src/features/notifications/lib/mergeHead.ts` per T036 (`mergeHead(client, customerId, head): { added: string[]; reset: boolean }`, writes only through `client.setQueryData` / `client.resetQueries` on `notificationsKeys.feed`)
- [x] T044 [US2] Change `src/shared/ui/AppHeader.tsx` per T038: `unreadNotifications: number | null`, `notificationsAnnouncement?: string`; `CountBadge` gains `max` (cart 99, notifications 9) and renders nothing for `null`/0; the notifications `aria-label` uses `badgeLabel` from `@/shared/lib/notifications`; the visible badge is `aria-hidden`; an `sr-only` `role="status"` span for the announcement; update the existing `unreadNotifications` call sites in `src/app/styleguide/StyleguidePage.tsx`
- [x] T045 [US2] Add `setupFocusEvents()` to `src/app/queryClient.ts` per T040 (`focusManager.setEventListener` listening to `visibilitychange` and window `focus`/`blur`) and call it once in `src/app/main.tsx`
- [x] T046 [US2] Create `src/features/notifications/hooks/useNotificationBadge.ts` per T037 and data-model "BadgeView": `useQuery({ ...headQuery(customerId), enabled: signedIn && !!customerId, refetchInterval: 30_000, refetchIntervalInBackground: false, refetchOnWindowFocus: 'always', select })` where `select` counts `isNewNotification` over own items with the seen marker; rise detection between successful answers for the announcement (`newNotificationsMessage`); failure logging; export it from `src/features/notifications/index.ts`
- [x] T047 [US2] Extend `src/features/notifications/hooks/useNotificationsFeed.ts` per T041: subscribe to the head query while mounted, run `mergeHead` on each new head answer, add `added` ids to `visitNewIds`, call `markFeedSeen` with them, set `announcement` via `newNotificationsMessage`; render the announcement in the page's status region in `src/features/notifications/NotificationsPage.tsx` (T042)
- [x] T048 [US2] Wire the badge in `src/app/AppLayout.tsx`: call `useNotificationBadge()` and pass `unreadNotifications: count` and `notificationsAnnouncement: announcement` to `AppHeader` (replacing the hard-coded `0`)
- [x] T049 [US2] Show the header badge states 0, 3 and 9+ in `src/app/styleguide/StyleguidePage.tsx` and document the notifications cap, label wording and announcement in `docs/design-system.md`

**Checkpoint**: The badge works on every page without reloads and never breaks the header; the
open feed takes arrivals live.

---

## Phase 5: User Story 3 - Open one notification (Priority: P1)

**Goal**: `/notifications/:notificationId` shows icon + word, heading, full message, exact time
and "View order"; the explanation inside `AssistantExplanation`; one identical not-found for
unknown, foreign and malformed ids; opening removes it from the badge; Back returns focus to the
entry.

**Independent Test**: From the feed, open an "Order confirmed" notification and an explanation;
open an explanation by its own link; open another customer's notification and a malformed id.

### Tests for User Story 3

- [x] T050 [P] [US3] Write `src/features/notifications/hooks/useNotification.test.tsx`: a malformed id (`not-a-uuid`) or no `customerId` → `notFound` with zero requests; `404`, `422` and a foreign item (ADMIN fixture) → the same `notFound`; `403` → `forbidden`; `500`/timeout/invalid → `error` with `retry` and the reference; own item → `notification` as a `NotificationRow`, `isExplanation` true for `ORDER_FAILURE_EXPLANATION`; a row in the cached feed or head is shown at once as `placeholderData` while the read confirms; showing an item calls `markOpened` so the badge count drops by one; failures log `{ read: 'detail', status, code }` only
- [x] T051 [P] [US3] Write `src/features/notifications/NotificationDetailPage.test.tsx`: `<title>` and `h1` = the type word ("Order confirmed"), icon + word, `<time>` with the exact date and time, full 500-character message, "View order" to `/orders/{encoded id}`; explanation fixture → message inside the block labelled "Written by the assistant from the order events" with "View order" inside it, markup literal, and none of the fixture's suggested action, source, confidence or prompt version anywhere on the page; unknown type → "Update"; not found (`h1` "Notification not found", "It may have been removed, or the link is wrong.", "Back to notifications") identical for unknown, foreign and malformed ids; forbidden without Retry; `ErrorState` "We couldn't load this notification." + Retry + reference; skeleton after 300 ms; "Back to notifications" calls history back when `state.fromFeed`, else links to `/notifications`; axe in success, explanation, not-found and error
- [x] T052 [P] [US3] Extend `src/app/useRouteFocus.test.tsx`: when `location.state.focusTarget` names an existing element id it is focused instead of the `h1`; a missing element falls back to the `h1`; routes without state behave as before
- [x] T053 [P] [US3] Write `src/features/notifications/hooks/useOpenNotification.test.tsx`: `open(id)` first replaces the current history entry's state with `{ focusTarget: 'notification-{id}' }`, then navigates to `/notifications/{encoded id}` with `{ state: { fromFeed: true } }`; browser Back returns to the feed and the entry's link has focus (with `useRouteFocus` mounted); the URL's `?filter` is kept on the replaced entry

### Implementation for User Story 3

- [x] T054 [US3] Create `src/features/notifications/hooks/useNotification.ts` per T050 and data-model "DetailView" (`z.uuid()` check first; `useQuery` on `notificationsKeys.detail(id)` with `getNotification`; `placeholderData` from `notificationsKeys.feed`/`head` cache; foreign → not found; `markOpened` once shown)
- [x] T055 [US3] Create `src/features/notifications/NotificationDetailPage.tsx` per T051 (`NotificationTypeLabel`, `<time>` with `formatDateTime`, message as text or inside `AssistantExplanation` with the "View order" link as its child, `NoAccessState`, `ErrorState`, not-found view, Back link/`navigate(-1)`), export it from `src/features/notifications/pages.ts`
- [x] T056 [US3] Add the `notifications/:notificationId` route inside `RequireSession` in `src/app/routes.tsx` (lazy from `@/features/notifications/pages`) and cover it in `src/app/routes.test.tsx` (signed-out visitor is sent to sign-in and returned)
- [x] T057 [US3] Honour `location.state.focusTarget` in `src/app/useRouteFocus.ts` per T052
- [x] T058 [US3] Create `src/features/notifications/hooks/useOpenNotification.ts` per T053 and use it from `src/features/notifications/components/NotificationEntry.tsx` (the heading link's `onClick` calls `open(id)` with `preventDefault`, keeping the `href` for new-tab/middle-click); update `NotificationEntry.test.tsx` accordingly

**Checkpoint**: Feed → detail → View order works; direct links work; not-found never reveals
whether a notification exists; Back restores focus.

---

## Phase 6: User Story 4 - The same explanation on the order page (Priority: P2)

**Goal**: The cancelled order page (US-04) renders its explanation through the same
`AssistantExplanation` primitive as the notification detail, with no visible change and no US-04
regression.

**Independent Test**: Open a cancelled order with an explanation and the matching explanation
notification; compare label, wording and text handling; run the US-04 order page tests unchanged.

### Tests for User Story 4

- [x] T059 [P] [US4] Add one test to `src/features/orders/components/OrderOutcome.test.tsx`: the explained outcome renders the same label element, text classes and literal-markup handling as `AssistantExplanation` rendered alone with the same text (compare the two rendered blocks' text content and label); leave every existing assertion unchanged

### Implementation for User Story 4

- [x] T060 [US4] Replace the inline explanation markup in `src/features/orders/components/OrderOutcome.tsx` with `<AssistantExplanation text={outcome.text} />` from `@/shared/ui/AssistantExplanation` (reason and plain branches unchanged)
- [x] T061 [US4] Run `npx vitest run src/features/orders` and `npm run e2e -- e2e/orders.spec.ts` and confirm every US-04 test passes without edits other than T059

**Checkpoint**: One explanation block in the app; US-04 unchanged.

---

## Phase 7: User Story 5 - Narrow the feed to order updates (Priority: P3)

**Goal**: The feed switches between **All** and **Order updates** (`?filter=orders`), applied in
the browser to the loaded entries, with a filtered-empty state.

**Independent Test**: With every type loaded, switch to Order updates (only received, confirmed,
cancelled remain), reload with the filter kept, and see the filtered-empty state when nothing
loaded matches.

### Tests for User Story 5

- [x] T062 [P] [US5] Write `src/features/notifications/lib/feedFilter.test.ts`: `parseFilter` → `'orders'` for `?filter=orders`, `'all'` when absent, for any other value and for repeated params
- [x] T063 [P] [US5] Write `src/features/notifications/hooks/useFeedFilter.test.tsx`: reads the filter from the URL; `setFilter('orders')` pushes `?filter=orders`, `setFilter('all')` removes the param; an invalid value is replaced with All via `replace` (no history entry)
- [x] T064 [P] [US5] Extend `src/features/notifications/components/NotificationsEmpty.test.tsx` with the filtered variant: "No order updates in the notifications loaded so far.", **Load more** only when more exist, "Show all notifications" switches to All; axe passes
- [x] T065 [P] [US5] Extend `src/features/notifications/hooks/useNotificationsFeed.test.tsx` and `src/features/notifications/NotificationsPage.test.tsx`: Tabs "Show" with All / Order updates (one tab stop, arrow keys); Order updates shows only received, confirmed, cancelled entries; refunds, explanations and unknown types hidden; no `type` query parameter is ever sent (recorded requests); `filteredEmpty` when the loaded rows have no order update, Load more still pages; reload with `?filter=orders` keeps the filter; "Showing X of Y" keeps counting all loaded rows

### Implementation for User Story 5

- [x] T066 [P] [US5] Create `src/features/notifications/lib/feedFilter.ts` per T062
- [x] T067 [US5] Create `src/features/notifications/hooks/useFeedFilter.ts` per T063 (`useSearchParams`, `parseFilter`)
- [x] T068 [US5] Apply the filter in `src/features/notifications/hooks/useNotificationsFeed.ts` (`isOrderUpdate` on loaded rows, `filteredEmpty` state, `filter`/`setFilter` from `useFeedFilter`) per T065
- [x] T069 [US5] Add the filtered variant to `src/features/notifications/components/NotificationsEmpty.tsx` (T064) and the `Tabs` "Show" (All / Order updates) plus the filtered-empty view to `src/features/notifications/NotificationsPage.tsx` (T065)

**Checkpoint**: All five stories work independently.

---

## Phase 8: Polish & Cross-Cutting Concerns

**Purpose**: The refresh loop and session-only read state documented, docs complete, the critical
flow covered end to end, the full gate and acceptance walk green.

- [x] T070 [P] Write `docs/adr/0006-session-only-new-notifications.md` (context A-20; decision: the 30 s head read paused while hidden and refreshed on focus (R4), the in-memory seen marker with watermark + tie ids + opened ids reset per session (R5); consequences: a reload resets "new", one request per 30 s app-wide, push needs a new ADR) and add it to `docs/adr/README.md`
- [x] T071 [P] Update `README.md` (feature list: notifications with header badge), `src/features/README.md` (notifications: eager `index.ts` vs lazy `pages.ts`, hooks), `src/shared/lib/README.md` (`notifications.ts`, `formatRelativeTime`, `useNow`), `src/shared/store/README.md` (`notificationsSeen`) and `src/shared/ui/README.md` (`AssistantExplanation`, `RefundIcon`, header badge cap)
- [x] T072 [P] Final pass on `docs/api-assumptions.md` (A-20 to A-23): no title, no read state, no mark-as-read or delete, single-type filter applied in the browser, ADMIN sees all (client-side scoping), `422` for malformed ids treated as not found, no request id documented (A-02); link to ADR 0006
- [x] T073 [P] Extend `e2e/support/notifications.ts`: stateful list honouring `customerId`, `limit`, `offset`; detail by id with `404` for unknown; `push(item)` for an arrival; request counter; 12 fake fixtures of every type including an explanation
- [x] T074 Write `e2e/notifications.spec.ts` per [quickstart.md](quickstart.md) "End-to-end" steps 1–8 with `page.clock` (no sleeps): "9+" badge and label after sign-in; feed with New markers and badge cleared (axe); arrival at the top announced while open; badge "1" on Shop after an arrival; badge → feed → explanation → View order in ≤ 3 actions; Back twice restores focus to the explanation entry; hidden tab makes zero requests in 90 s and one at once when visible; 360 px without horizontal scroll and targets ≥ 44 px
- [x] T075 Check logs for privacy: search `src/features/notifications`, `src/shared/lib/notifications.ts`, `src/shared/store/notificationsSeen.ts` for `logger.` calls and confirm only `{ read, status, code }` are passed; confirm no `console`, `localStorage`, `sessionStorage` or `dangerouslySetInnerHTML` (SC-009, FR-028)
- [x] T076 Run `npm run check` and confirm the build budgets: `features/notifications/pages` chunk ≤ 100 kB gzipped, initial bundle ≤ 200 kB gzipped (the badge hook, seen store and helpers only); fix any warning
- [x] T077 Run `npm run e2e` (all specs, including `e2e/orders.spec.ts`) against the production build and fix any failure
- [ ] T078 Walk the manual acceptance in [quickstart.md](quickstart.md) "Manual acceptance" (local platform, `ana@example.com`, Chrome DevTools accessibility pane, greyscale, 360 px) and take the PR screenshots: header badge 0 / 3 / 9+, feed (loading, empty, filtered empty, error, success with New), detail (normal, explanation, not found), 360 px feed

---

## Dependencies & Execution Order

### Phase dependencies

- **Setup (Phase 1)**: none.
- **Foundational (Phase 2)**: after Setup; blocks every story.
- **US1 (Phase 3)**: after Phase 2.
- **US2 (Phase 4)**: after Phase 2 for the badge (T036–T040, T043–T046, T048–T049); its feed merge
  (T041, T042, T047) needs US1's feed hook and page.
- **US3 (Phase 5)**: after Phase 2; the placeholder and Back-to-entry focus (T053, T058) need US1's
  entry and feed.
- **US4 (Phase 6)**: after Phase 2 (T019) only; the side-by-side check needs US3.
- **US5 (Phase 7)**: after US1.
- **Polish (Phase 8)**: after the stories wanted for the release; T074 needs US1–US3 (the filter is
  not part of the e2e flow).

### Story dependencies

- **US1 (P1)**: Foundational only.
- **US2 (P1)**: Foundational for the badge; US1 for the live merge into the open feed.
- **US3 (P1)**: Foundational; US1 for opening from the feed and focus return.
- **US4 (P2)**: Foundational (`AssistantExplanation`).
- **US5 (P3)**: US1.

### Within each phase

- Tests first, failing; then pure helpers; then hooks; then components; then page and route
  wiring.
- Tasks editing the same file run in order: `useNotificationsFeed.ts` T029 → T047 → T068;
  `useNotificationsFeed.test.tsx` T022 → T041 → T065; `NotificationsPage.tsx` T035 → T047 → T069;
  `NotificationsPage.test.tsx` T028 → T042 → T065; `NotificationEntry.tsx` T032 → T058;
  `NotificationsEmpty.tsx` T034 → T069; `src/features/notifications/index.ts` T002 → T017 → T046;
  `pages.ts` T002 → T035 → T055; `src/app/routes.tsx` T002 → T056;
  `StyleguidePage.tsx` T021 → T044 → T049; `docs/design-system.md` T021 → T049.

## Parallel Opportunities

- Phase 2: T003, T005, T007, T009, T011, T013, T014, T016, T018, T020 are different files and can
  start together; each implementation task follows its own test (T010 after T004).
- After Phase 2, US1, the badge half of US2, US4 and the hooks of US3 can proceed in parallel;
  US5 joins after US1.
- Every phase's test tasks marked [P] can be written together.

### Parallel example: Foundational (Phase 2)

```text
Together: T003 notifications.test.ts · T005 time.test.ts · T007 useNow.test.ts ·
          T009 notificationsSeen.test.ts · T011 sessionWiring.test.ts · T013 handlers ·
          T014 contract test · T016 notificationsKeys.test.ts · T018 AssistantExplanation.test ·
          T020 RefundIcon
Then:     T004 → T010 → T012 · T006 · T008 · T015 · T017 · T019 → T021
```

### Parallel example: User Story 1 (Phase 3)

```text
Together: T022 useNotificationsFeed.test · T023 NotificationTypeLabel.test ·
          T024 NotificationTime.test · T025 NotificationEntry.test · T026 NotificationList.test ·
          T027 NotificationsEmpty.test · T028 NotificationsPage.test
Then:     T029 · T030 · T031 · T034 (parallel) → T032 → T033 → T035
```

### Parallel example: User Story 2 (Phase 4)

```text
Together: T036 mergeHead.test · T037 useNotificationBadge.test · T038 layout.test ·
          T039 AppLayout.test · T040 queryClient.test · T041 feed merge test · T042 page test
Then:     T043 · T044 · T045 (parallel) → T046 → T047 · T048 → T049
```

### Parallel example: User Story 3 (Phase 5)

```text
Together: T050 useNotification.test · T051 NotificationDetailPage.test ·
          T052 useRouteFocus.test · T053 useOpenNotification.test
Then:     T054 · T057 (parallel) → T055 → T056 → T058
```

### Parallel example: User Stories 4 and 5

```text
Together: T059 OrderOutcome.test · T062 feedFilter.test · T063 useFeedFilter.test ·
          T064 NotificationsEmpty.test · T065 feed/page filter tests
Then:     T060 → T061 · T066 → T067 → T068 → T069
```

## Implementation Strategy

### MVP first (US1 only)

1. Phases 1 and 2.
2. Phase 3 (US1). **Stop and validate**: the Notifications page replaces the placeholder with the
   customer's own feed, New markers, Load more and every state.

### Incremental delivery

1. Setup + Foundational → helpers, seen marker, detail read and primitive ready.
2. US1 → validate the feed.
3. US2 → validate the badge on every page, the 30 s / hidden / focus rhythm and live arrivals in
   the open feed (the acceptance's "updates without reload").
4. US3 → validate the detail, the explanation block, not-found and focus return.
5. US4 → validate one explanation block on both pages, US-04 green.
6. US5 → validate the filter in the URL.
7. Polish → ADR 0006, docs, e2e, `npm run check` + `npm run e2e`, manual acceptance, one PR
   (`feat(US-05): notifications with header badge`) with the screenshots.

## Notes

- `[P]` tasks touch different files and depend on no unfinished task.
- Never send a write request, a `type` filter, or a request without the own `customerId`.
- Never decide "new" from the device clock; never store the seen marker or any notification text
  outside memory.
- Never show or use the explanation's advisory fields.
- Commit after each task or logical group, with the gate green.
