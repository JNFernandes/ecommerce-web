# Data model: US-05 Notifications

Client-side types and their rules. Server shapes come only from
`ecommerce-notifications/README.md` (see [contracts/notifications-api.md](contracts/notifications-api.md));
decisions are in [research.md](research.md).

## Server data (TanStack Query only)

### NotificationItem (existing, `shared/api/services/notifications.ts`)

| Field        | Type             | Rule                                                                                      |
| ------------ | ---------------- | ----------------------------------------------------------------------------------------- |
| `id`         | string (UUID)    | Unique; de-duplication key in the feed.                                                   |
| `customerId` | string           | Must equal the session's `customerId`, else the item is dropped (feed, badge, detail).    |
| `orderId`    | string \| `null` | "View order" only when present (A-23).                                                    |
| `type`       | string           | Free text; mapped by `notificationKind` (R10); unknown → `unknown`.                       |
| `message`    | string           | Plain text, one line, ≤ ~500 chars for reasons/explanations; always a React text node.    |
| `createdAt`  | string (ISO UTC) | Ordering is the platform's; "new" compares it (R5); unparsable → never new, time shows —. |

Stripped at the boundary (never reach the UI): `channel`, `status`, `sourceEventId`,
`suggestedAction`, `source`, `confidence`, `promptVersion`.

### NotificationsPage (existing)

`{ items: NotificationItem[]; total: int ≥ 0; limit: int; offset: int }`.

### Queries (`features/notifications/notificationsKeys.ts`, the feature's single factory)

| Key                                   | Read                                                    | Used by                       | Rhythm                                                         |
| ------------------------------------- | ------------------------------------------------------- | ----------------------------- | -------------------------------------------------------------- |
| `['notifications','head',customerId]` | `list({ customerId, limit: 20, offset: 0 })`            | badge (every page), feed p. 0 | 30 s while visible; at once on focus/visible; none when hidden |
| `['notifications','feed',customerId]` | infinite: p. 0 = head (`fetchQuery`), then `offset = n` | feed                          | never refetched as a whole; head merged in (R6)                |
| `['notifications','detail',id]`       | `getNotification(id)`                                   | detail                        | once; `placeholderData` from feed/head cache                   |

Customer-scoped keys carry `customerId`; `wireSession` clears the whole cache on session end
(existing).

## UI state

### SeenMarker (`shared/store/notificationsSeen.ts`, memory only)

| Field          | Type                  | Meaning                                                                |
| -------------- | --------------------- | ---------------------------------------------------------------------- |
| `ownerId`      | string \| `null`      | Session `userId` the marker belongs to; a mismatch means "no marker".  |
| `watermark`    | ISO string \| `null`  | Newest `createdAt` seen when the feed was open; `null` = never opened. |
| `watermarkIds` | `ReadonlySet<string>` | Ids whose `createdAt` equals `watermark` (tie handling).               |
| `openedIds`    | `ReadonlySet<string>` | Ids opened one by one in the detail.                                   |

Actions: `markFeedSeen(ownerId, items)`, `markOpened(ownerId, id)`, `reset()`.

**isNew(item, marker)** ⇔ `item.id ∉ openedIds` ∧ (`watermark = null` ∨ `t(item) > t(watermark)`
∨ (`t(item) = t(watermark)` ∧ `item.id ∉ watermarkIds`)), with `t = Date.parse`; `NaN` → not new.

Transitions:

```text
(reset) ──sign-in──▶ { owner: userId, watermark: null }        every own item is new
   │                       │ feed shows data
   │                       ▼
   │            { watermark: newest seen, watermarkIds }       only later items are new
   │                       │ detail shown        │ feed merges arrivals
   │                       ▼                     ▼
   │            openedIds += id          watermark advances (never backwards)
   └──── sign-out / 401 / expiry / sign-in as anyone ──▶ (reset)
```

### Feed visit state (component state in `useNotificationsFeed`, ids only)

- `visitNewIds: Set<string>` — snapshot at first data of the visit, plus merged arrivals (R7).
- `loadedFrom: number | null` — row count when "Load more" was chosen (focus target after load).
- `announcement: string` — text of the feed's polite region.

### Routing state (URL and history)

| Where                       | Value                      | Rule                                                            |
| --------------------------- | -------------------------- | --------------------------------------------------------------- |
| `/notifications?filter=`    | `orders` \| absent         | Anything else → All (`replace`, no history entry).              |
| `/notifications/:id`        | notification id            | Not a UUID → not found without a request.                       |
| history state of the feed   | `{ focusTarget?: string }` | Set (replace) before opening a detail; read by `useRouteFocus`. |
| history state of the detail | `{ fromFeed?: true }`      | Back = `navigate(-1)` when true, else link to the feed.         |

## Derived view types

### NotificationKind (`shared/lib/notifications.ts`)

`'received' | 'confirmed' | 'cancelled' | 'refunded' | 'explanation' | 'unknown'`

- `notificationKind(type)` → kind (via `Object.hasOwn`).
- `kindWord(kind)` → "Order received" … "Update" (also the heading, A-21).
- `isOrderUpdate(kind)` → `received | confirmed | cancelled` (FR-007).
- `newNotificationsMessage(n)` → "1 new notification" | "N new notifications".
- `badgeText(n)` → `null` (0) | "1"…"9" | "9+"; `badgeLabel(n)` → "Notifications" |
  "Notifications, N unread" | "Notifications, more than 9 unread".
- `dedupeNotifications(pages, customerId)` → own items, first occurrence by id.

### NotificationRow (feed entry view model)

`{ id, kind, word, message, createdAt, orderId: string | null, isNew: boolean }`

### FeedView (`useNotificationsFeed` result)

```text
state: 'loading' | 'noCustomer' | 'forbidden' | 'error' | 'empty' | 'filteredEmpty' | 'success'
rows: NotificationRow[]            (after the filter)
loadedCount, total                 ("Showing X of total": distinct own rows, latest total)
hasMore, isLoadingMore, loadMore, moreError, retryMore
error: ApiError | null, retry
filter: 'all' | 'orders', setFilter
announcement: string
firstNewRowId: string | null       (focus after Load more)
```

### DetailView (`useNotification` result)

`state: 'loading' | 'notFound' | 'forbidden' | 'error' | 'notification'`, `notification:
NotificationRow | null`, `isExplanation: boolean`, `error`, `retry`.

### BadgeView (`useNotificationBadge` result)

`{ count: number | null; announcement: string }` — `null` when signed out, without
`customerId`, before the first answer, or while the head read is in error.
