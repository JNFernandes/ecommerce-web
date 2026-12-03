# Contract: module surfaces of US-05

What each new or changed module exposes. Layering: app → features → shared (lint-enforced); no
feature imports another.

## `src/shared/lib/notifications.ts` (new, pure)

```ts
type NotificationKind = 'received' | 'confirmed' | 'cancelled' | 'refunded' | 'explanation' | 'unknown';
notificationKind(type: string): NotificationKind
kindWord(kind: NotificationKind): string                  // also the heading (A-21)
isOrderUpdate(kind: NotificationKind): boolean            // received | confirmed | cancelled
newNotificationsMessage(n: number): string                // "1 new notification" | "N new notifications"
badgeText(n: number | null): string | null                // null | "1".."9" | "9+"
badgeLabel(n: number | null): string                      // "Notifications[, N unread | , more than 9 unread]"
dedupeNotifications<T extends { id: string; customerId: string }>(
  pages: readonly { items: readonly T[] }[], customerId: string): T[]
isNewNotification(item: { id: string; createdAt: string }, marker: SeenMarkerView): boolean
```

## `src/shared/lib/time.ts` (changed)

```ts
formatRelativeTime(iso: string | null, nowMs: number): string   // "just now" for < 60 s and future
```

## `src/shared/lib/useNow.ts` (new)

```ts
useNow(intervalMs: number): number   // Date.now(), re-read every intervalMs while the tab is visible
```

## `src/shared/store/notificationsSeen.ts` (new)

```ts
interface SeenMarkerView { watermark: string | null; watermarkIds: ReadonlySet<string>; openedIds: ReadonlySet<string> }
useSeenMarker(ownerId: string | null): SeenMarkerView          // empty marker for another owner
markFeedSeen(ownerId: string, items: readonly { id: string; createdAt: string }[]): void
markOpened(ownerId: string, id: string): void
resetSeenMarker(): void                                        // called by app/sessionWiring
```

Memory only; never touches browser storage; no notification text stored.

## `src/shared/api/services/notifications.ts` (changed)

`getNotification(id, { signal })` — see [notifications-api.md](notifications-api.md).

## `src/shared/ui` (new and changed primitives)

| Primitive                | Change | Props / behaviour                                                                                       |
| ------------------------ | ------ | ------------------------------------------------------------------------------------------------------- |
| `AssistantExplanation`   | new    | `{ text: string; headingLevel?: 2 \| 3; children?: ReactNode }`; label `EXPLANATION_LABEL`, text node   |
| `icons.RefundIcon`       | new    | decorative SVG, `aria-hidden`                                                                           |
| `AppHeader`              | change | `unreadNotifications: number \| null`, `notificationsAnnouncement?: string`; notifications cap 9 ("9+") |
| `OrderOutcome` (feature) | change | renders `AssistantExplanation` (no visible change)                                                      |

## `src/features/notifications` (filled)

```text
index.ts             eager: useNotificationBadge, notificationsKeys
pages.ts             lazy:  NotificationsPage, NotificationDetailPage
notificationsKeys.ts head(customerId), feed(customerId), detail(id)
lib/feedFilter.ts    parseFilter(search) → 'all' | 'orders'
lib/mergeHead.ts     mergeHead(client, customerId, head): { added: string[]; reset: boolean }
hooks/useNotificationBadge.ts   → BadgeView (data-model)
hooks/useNotificationsFeed.ts   → FeedView
hooks/useNotification.ts        → DetailView
hooks/useFeedFilter.ts          → { filter, setFilter } (URL)
components/NotificationTypeLabel.tsx  icon + word (kind)
components/NotificationEntry.tsx      one list item (link, New marker, time, View order)
components/NotificationList.tsx       ul + Load more + "Showing X of Y"
components/NotificationsEmpty.tsx     empty and filtered-empty
components/NotificationTime.tsx       <time> relative + exact
NotificationsPage.tsx, NotificationDetailPage.tsx
```

## `src/app` (changed)

- `AppLayout.tsx`: calls `useNotificationBadge()`; passes count and announcement to `AppHeader`.
- `routes.tsx`: `notifications` and `notifications/:notificationId` from
  `@/features/notifications/pages`.
- `sessionWiring.ts`: `resetSeenMarker()` on every session start and end.
- `useRouteFocus.ts`: honours `location.state.focusTarget` (element id) before the `h1`.
- `main.tsx`: `focusManager.setEventListener` adds the window `focus` event to
  `visibilitychange`.
- `styleguide/StyleguidePage.tsx`: `AssistantExplanation`, `RefundIcon`, header badge 0 / 3 / 9+.
