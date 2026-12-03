# Research: US-05 Notifications

Phase 0 decisions for [plan.md](plan.md). Every contract fact cited here is recorded in
[docs/api-assumptions.md](../../docs/api-assumptions.md) ("Verified Notifications feed facts
(US-05)", A-02, A-03, A-20 to A-23). The spec's two open questions were answered in its
Clarifications (2026-12-02), so no NEEDS CLARIFICATION remains; the items below are the technical
choices the spec leaves to the plan.

## R1. Routes: a feed page and a detail page

**Decision**: `/notifications` (feed, `?filter=orders` for "Order updates") and
`/notifications/:notificationId` (detail) are two lazy routes of the `notifications` feature
inside `RequireSession`, loaded from a new `features/notifications/pages.ts` (as `orders` does).
The feature's `index.ts` becomes the light, eager surface (the badge hook, R3), so the header can
use it without pulling the pages into the initial bundle.

**Rationale**: FR-008 requires a notification to be openable by its own link, so the detail must
be a route. A full page gives one `h1` for `useRouteFocus` (FR-027), its own error boundary and
page title. The current placeholder route already points at `@/features/notifications`; it is
moved to `pages`.

**Alternatives considered**: A `Dialog` over the feed bound to a nested route (focus trap, but two
headings and an extra state for direct links); an inline expanding entry (no direct link, fails
FR-008).

## R2. One "head" read shared by the badge and the feed

**Decision**: A single query, `notificationsKeys.head(customerId)`, reads
`GET /notifications?customerId={own}&limit=20&offset=0` (the newest page). It is the badge's data
on every page and the feed's first page. `HEAD_LIMIT = 20` (the feed's page size and the
platform's default).

**Rationale**: The badge only needs the newest items (spec Assumptions: "enough to know whether
there are more than 9 new ones"); 20 ≥ 10 covers "9+". Sharing one key means opening the feed
costs no extra request when the head is fresh, refreshing the feed also refreshes the badge, and
there is exactly one 30-second loop in the app (R4).

**Alternatives considered**: A separate `limit=10` badge read plus the feed's own first page (two
loops and two requests per tick while the feed is open); `limit=1` with `total` comparison
(`total` cannot tell which items are new once anything is opened one by one).

## R3. Where the badge lives: a feature hook used by `AppLayout`

**Decision**: `useNotificationBadge()` in `features/notifications/hooks` owns the head query, the
"new" count and the arrival announcement; `AppLayout` (app layer) calls it and passes
`unreadNotifications: number | null` and `notificationsAnnouncement: string` to `AppHeader`.
`AppHeader` stays a render-only primitive. The count is computed in the query's `select`, so a
throw while deriving it becomes a query error (badge hidden, FR-017) instead of a render crash;
`AppHeader` renders nothing for `null`.

**Rationale**: app → features is the allowed direction (AppLayout already uses
`@/features/auth`); feature hooks own queries (principle I); the header must not fetch. `select`
errors are caught by TanStack Query, which gives the "failing region never takes down the header"
guarantee (principle IV) without a new error-boundary primitive.

**Alternatives considered**: A `HeaderNotifications` component passed to `AppHeader` as a slot
(changes the primitive's API for one control); a React error boundary around the bell (still
needed only if rendering a number could throw, which it cannot once derivation is in `select`).

## R4. Refresh rhythm: 30 s while visible, at once on return

**Decision**: The head query uses `refetchInterval: 30_000`, `refetchIntervalInBackground: false`,
`refetchOnWindowFocus: 'always'`, `staleTime: 25_000`, `enabled` only for an active session with a
`customerId`. The app's `focusManager` gains a `window` `focus` listener next to TanStack's
`visibilitychange` (set once in `src/app/main.tsx` via `focusManager.setEventListener`), so
FR-015's "the window regains focus" refreshes too. A failed read (any error) leaves the query in
error, which hides the badge; the next interval or focus tries again (`refetchInterval` keeps
running for queries in error, unlike the order polling, because nothing is shown in error here).

**Rationale**: Constitution IV allows bounded retries for safe reads only (the client already
retries a GET twice on 502/503/504, network and timeout) and asks every request to be abortable:
TanStack aborts the head read on sign-out (session signal) and when the query is cancelled. 30 s
matches FR-015 and SC-002 and is far below any load concern (no rate limit documented). TanStack
never runs two fetches of one query at once, so a slow read cannot pile up.

**Alternatives considered**: Reusing `usePendingPolling` (its back-off is for pending orders,
ADR 0005; the badge needs a flat 30 s); a `setInterval` in the component (duplicates what TanStack
already does with visibility); push or SSE (none documented for Notifications; constitution IV
requires an ADR for push).

## R5. "New": a session-only seen marker in a small store

**Decision**: `shared/store/notificationsSeen.ts`, a Zustand store held in memory only:

```text
SeenMarker = { ownerId: string; watermark: string | null; watermarkIds: Set<string>;
               openedIds: Set<string>; feedOpened: boolean }
```

- An item is **new** ⇔ `id ∉ openedIds` ∧ (`watermark = null` ∨ `createdAt > watermark` ∨
  (`createdAt = watermark` ∧ `id ∉ watermarkIds`)). Times compare as `Date.parse` values of the
  platform's `createdAt` (never `Date.now()`); an unparsable `createdAt` counts as not new.
- `markFeedSeen(items)` moves the watermark to the newest `createdAt` of `items` (never
  backwards) and records the ids at that time; `markOpened(id)` adds to `openedIds`.
- Before the feed is first opened (`watermark = null`), every own item counts (clarification
  2026-12-02).
- `ownerId` is the session's `userId`; `wireSession` resets the marker on every session start and
  end, and any read for another owner is ignored, so nothing passes between people (spec edge
  case "sign-out, then sign-in as another person").

**Rationale**: Notifications has no read state and no write endpoint (A-20), so "new" can only be
client memory. It is cross-component UI state (header badge, feed markers, detail), which
principle I puts in `shared/store`; it holds ids and one timestamp, never notification content, so
it is not a copy of server state. Nothing touches browser storage (principle II, FR-013); a reload
ends the session anyway (ADR 0001).

**Alternatives considered**: `sessionStorage` (prohibited); keeping only a watermark (ties on the
same `createdAt` would hide or repeat items); keeping the whole set of seen ids (unbounded and
still needs a rule for unseen older items on later pages).

## R6. Feed paging and live head merge

**Decision**: `useNotificationsFeed(filter)` uses `useInfiniteQuery` (`notificationsKeys.feed(customerId)`),
20 per page, `initialPageParam: 0`; page 0's `queryFn` is
`queryClient.fetchQuery({ queryKey: head, staleTime: 0 })` (one request that also refreshes the
badge), later pages call `listNotifications` with `offset` = items received so far. Rows are pages
flattened, **de-duplicated by `id`** (first wins) and filtered to `customerId === own`
(`dedupeNotifications`, a pure helper). While the feed is mounted, each new head answer is merged
into the feed cache by `mergeHead(queryClient, customerId, head)`: items whose ids are not yet in
the feed are prepended to page 0 and `total` is taken from the head. If the head shares **no** id
with the loaded feed and is full (more than 20 arrived since the last refresh), the feed is reset
to the head (`resetQueries`), so there is never a silent gap. "Showing X of total" uses the
distinct own rows and the latest `total`; "Load more" shows while received < `total`.

**Rationale**: FR-018 asks only the first page to refresh; refetching an infinite query refetches
every page. New items only ever enter at the top (newest first, stable ordering), so offset
shifts cause duplicates, never gaps: de-duplication handles them, and counting received items for
the next offset keeps prepended arrivals from shifting the next page. Writing into the query cache
is how US-04 patches rows (`applyOrderUpdate`): server state stays in TanStack Query.

**Alternatives considered**: `refetchInterval` on the infinite query (N requests per tick, rows
jump); head items kept in component state (copies server state, prohibited); numbered pages (spec
asks for "Load more").

## R7. "New" markers during a visit

**Decision**: When the feed first has data in a visit, `useNotificationsFeed` takes a snapshot of
which loaded rows are new by the marker (R5), keeps that set for the visit (component state of ids
only), then calls `markFeedSeen(rows)`, which clears the badge. Rows merged in later by R6 are
added to the visit's new set, announced (R9) and passed to `markFeedSeen` at once, so the badge
stays clear while the feed is open (FR-004, FR-014, FR-018). Rows from "Load more" are never new
(they are older than the watermark).

**Rationale**: Without the snapshot, marking seen would remove the "New" markers on the same render
the customer is meant to see them.

**Alternatives considered**: Marking seen on unmount (badge would stay lit while reading the feed,
contradicting FR-014 and acceptance US2-5).

## R8. Detail read, not-found rules and placeholder

**Decision**: New `getNotification(id)` → `GET /notifications/{id}` with the item schema. The
`useNotification(id)` hook:

- id not a UUID (`z.uuid()`), or no `customerId` → **not found** without a request (A-22: the
  platform answers `422` for a malformed UUID).
- `404`, `422` and an item whose `customerId` is not the session's → the same **not found**
  (FR-010; ADMIN tokens can read others').
- `403` → no access; `5xx`, timeout, network, invalid body → error with Retry and the reference
  when present.
- The matching row from the cached feed or head is the query's `placeholderData`, so a detail
  opened from the feed shows at once while the read confirms it.
- When the item is shown, `markOpened(id)` (FR-014); nothing is sent.

**Rationale**: Mirrors `useOrder` (US-04 R5/R6), so the two not-found behaviours match and no
request is made for an id the platform would reject.

**Alternatives considered**: Detail from the feed cache only (fails direct links and stale
cache); treating `422` as an error (would reveal the id format check).

## R9. Announcements

**Decision**: Two polite live regions, never both active for the same arrival:

- **Header** (`AppHeader`, a `role="status"` `sr-only` span like `CartAnnouncement`):
  `useNotificationBadge` produces "1 new notification" / "N new notifications" when the new count
  rises between two successful answers of the same session; the first count after sign-in, a
  decrease, an error and a recovery from error are silent (FR-016).
- **Feed** (`useNotificationsFeed`): the same wording when R6 merges arrivals while the feed is
  open; since R7 marks them seen at once, the header count stays 0 and says nothing.

The words come from one helper, `newNotificationsMessage(n)` in `shared/lib/notifications.ts`.

**Rationale**: Principle VIII asks for polite announcements without moving focus; one source of
wording keeps both identical.

**Alternatives considered**: A toast (visual noise, and a toast region already announces other
things); assertive (reserved for blocking errors).

## R10. Type presentation and headings

**Decision**: `shared/lib/notifications.ts` maps a type to `{ kind, word }`:

| type                        | kind          | word / heading         | icon (shared/ui/icons) |
| --------------------------- | ------------- | ---------------------- | ---------------------- |
| `ORDER_RECEIVED`            | `received`    | Order received         | `ClockIcon`            |
| `ORDER_CONFIRMED`           | `confirmed`   | Order confirmed        | `CheckIcon`            |
| `ORDER_CANCELLED`           | `cancelled`   | Order cancelled        | `CrossIcon`            |
| `PAYMENT_REFUNDED`          | `refunded`    | Payment refunded       | `RefundIcon` (new)     |
| `ORDER_FAILURE_EXPLANATION` | `explanation` | Cancellation explained | `ChatIcon`             |
| anything else               | `unknown`     | Update                 | `InfoIcon`             |

Lookups use `Object.hasOwn` (as `statusWord` does), so `__proto__` or `constructor` are unknown,
never a crash. Order updates (FR-007) = `received`, `confirmed`, `cancelled`. Colours follow the
status tokens (spruce for confirmed and refunded, brick for cancelled, amber for received, ink-soft
for explanation and unknown), always with the icon and the word (FR-020).

**Rationale**: The heading is the type word because there is no title (A-21). Icons reuse the set
already in `shared/ui/icons.tsx`; only a refund icon is missing.

## R11. Relative and exact time

**Decision**: `formatRelativeTime(iso, nowMs)` in `shared/lib/time.ts` with
`Intl.RelativeTimeFormat('en', { numeric: 'auto' })`: under 60 s and any future time → "just now";
then minutes, hours, days up to 6 days; older → `formatDate`. The entry renders
`<time dateTime={iso} title={formatDateTime(iso)}>{relative}<span className="sr-only">,
{exact}</span></time>`. `useNow(60_000)` in `shared/lib` re-renders the feed's times once a
minute, paused while hidden (TanStack's `focusManager`).

**Rationale**: FR-003 requires the exact time on hover (`title`) and for assistive technology
(text, since `title` is not reliably read). The device clock is used only for the "5 minutes ago"
wording, never to decide "new" (FR-013); the "future → just now" rule covers device clock skew
(spec edge case).

**Alternatives considered**: A tooltip primitive (not needed: `title` + text covers both).

## R12. One explanation block for the order page and the detail

**Decision**: Move the explanation markup out of `features/orders/components/OrderOutcome.tsx`
into a new primitive `shared/ui/AssistantExplanation.tsx` (`{ text: string; children?: ReactNode }`
— children for the detail's "View order" link), which renders `EXPLANATION_LABEL` (kept in `shared/lib/orders.ts`,
where US-04 defined it) and the text as a
React text node with `break-words whitespace-pre-line max-w-prose`. `OrderOutcome` uses it; its
US-04 tests run unchanged (FR-011, US4).

**Rationale**: Principle VI: a pattern used in two places becomes a primitive with tests, a
styleguide entry and a design-system entry; and it guarantees the two can never drift.

## R13. Focus return from the detail

**Decision**: Choosing an entry first replaces the feed's own history entry state with
`{ focusTarget: 'notification-<id>' }` and then navigates to the detail with
`{ state: { fromFeed: true } }`. The detail's "Back to notifications" calls `navigate(-1)` when
`fromFeed`, else links to `/notifications`. `useRouteFocus` (app) is extended: when the new
location's state carries a `focusTarget` and that element exists, it is focused instead of the
`h1` (falling back to the `h1`). The browser's Back button therefore returns focus to the entry
too (FR-026, US3-5).

**Rationale**: Effects run child-first, so a feed-level focus would be overridden by the layout's
`h1` focus; the rule belongs in `useRouteFocus`. Using history state (not the URL) keeps ids out
of the address bar's visible state while keeping Back working.

**Alternatives considered**: `sessionStorage` (prohibited); a focus id in the URL (noise in the
address and shareable links).

## R14. Badge cap and accessible name

**Decision**: `AppHeader`'s `CountBadge` gets a `max` (cart keeps 99, notifications 9); the
notifications label becomes "Notifications, N unread" for 1–9 and "Notifications, more than 9
unread" above 9; `null` or 0 → "Notifications" and no badge. A visible badge is a decorative
duplicate (`aria-hidden`), the count lives in the accessible name (FR-012).

## R15. Testing approach

**Decision**:

- **Contract**: extend `notifications.contract.test.ts` with `getNotification` (path encoding,
  `404`/`422`/`403`/`503`/timeout/invalid body) and the feed's `offset`/`limit`.
- **MSW**: extend `shared/test/handlers/notifications.ts` with a stateful `feed(fixtures)` handler
  that honours `limit`/`offset`/`customerId` and lets a test `push()` a new arrival, a `one(id)`
  detail handler (`404` for unknown and foreign), and fixtures for every type plus an unknown one.
- **Hooks**: `useNotificationBadge` (count, 9+, first count silent, arrival announced once,
  hidden while error, no request signed out or without customer, 30 s with fake timers, no request
  while hidden via `focusManager.setFocused(false)`), `useNotificationsFeed` (scoping, dedupe,
  load more, merge, gap reset, filter, new snapshot), `useNotification` (not-found rules,
  placeholder, `markOpened`).
- **Store**: `notificationsSeen` pure tests (ties, never backwards, reset, owner mismatch).
- **Components**: entry, list, detail, explanation primitive, header badge — axe in each.
- **E2E**: `e2e/notifications.spec.ts` with `page.route` mocks and Playwright's `page.clock` to
  advance 30 s: badge → feed → detail → View order; arrival increments badge; axe.

No fixed sleeps: fake timers in Vitest, `page.clock` in Playwright.

## R16. Logging and documents

**Decision**: Failures log `logger.warn('notifications read failed', { status, code, read:
'head' | 'feed' | 'detail' })` only. Documents changed in this story: `docs/api-assumptions.md`
(A-20 to A-23, already drafted), a new ADR 0006 "Session-only new notifications and badge refresh"
(records R4 and R5, which have lasting consequences: the 30 s loop on every page and memory-only
read state) and the ADR index, `docs/design-system.md` + `/styleguide` (`AssistantExplanation`,
`RefundIcon`, the badge cap), README feature list, `src/features/README.md`,
`src/shared/lib/README.md`, `src/shared/store/README.md`.
