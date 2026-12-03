# Contract: UI of US-05

Routes, copy, states and primitives. Copy is sentence case and final.

## Routes

| Path                             | Guard            | Title (`<title>`)                                              | `h1`          |
| -------------------------------- | ---------------- | -------------------------------------------------------------- | ------------- |
| `/notifications[?filter=orders]` | `RequireSession` | Notifications                                                  | Notifications |
| `/notifications/:notificationId` | `RequireSession` | {heading} (e.g. "Order confirmed") or "Notification not found" | same          |

Signed-out visitors are sent to sign-in and returned (existing guard, FR-001).

## Header (every page)

- Bell link to `/notifications`, 44×44. Badge: none (0, signed out, no customer, error, loading),
  `1`–`9`, `9+`. Accessible name: "Notifications", "Notifications, 3 unread",
  "Notifications, more than 9 unread". The visible badge is `aria-hidden`.
- Polite status (sr-only): "1 new notification" / "N new notifications" on a rise only.

## Feed (`/notifications`)

Layout top to bottom: `h1` "Notifications" · `Tabs` "Show" with **All** / **Order updates**
(`?filter=orders`) · polite status · list · "Showing 20 of 45" · **Load more**.

Entry (an `li`, whole heading is the link to the detail, `id="notification-{id}"` on the link):

```text
[icon] Order confirmed                           [New]
Your order 2EF4C203 was confirmed.  (≤ 2 lines, line-clamp, full text in detail)
5 minutes ago                                   View order →
```

- Type: icon + word, colour from the status tokens; never colour alone.
- "New": `spruce-tint` pill with the word "New"; part of the link's accessible name
  ("Order confirmed, New", so the visible word is in the name).
- Time: `<time title="2 Dec 2026, 14:05">5 minutes ago<span class="sr-only">, 2 Dec 2026,
14:05</span></time>`.
- "View order" (`/orders/{encodeURIComponent(orderId)}`), only with an `orderId`; visible text
  "View order", described by the entry's heading (`aria-describedby`) so each link is
  distinguishable to screen readers.
- Message rendered as text, `break-words`; 360 px without horizontal scroll.

States:

| State          | Shows                                                                                                                     |
| -------------- | ------------------------------------------------------------------------------------------------------------------------- |
| Loading        | 4 entry-shaped skeletons after 300 ms (`LoadingRegion` label "Loading notifications")                                     |
| Empty          | `EmptyState` "No notifications yet" / "Updates about your orders appear here." + link "Go to the shop" (`/`)              |
| Filtered empty | "No order updates in the notifications loaded so far." + **Load more** (when more exist) + "Show all notifications" (All) |
| No customer    | `NoAccessState` title "Notifications are available for customer accounts." (no request made)                              |
| Forbidden      | `NoAccessState` "You don't have access to notifications." (no Retry)                                                      |
| Error          | `ErrorState` "We couldn't load your notifications." + **Retry** + "Reference: {id}" when present                          |
| More failed    | Loaded entries stay; inline `Alert` "We couldn't load more notifications." + **Retry** next to Load more                  |
| Success        | list; after Load more, focus to the first added entry's link; button gone when everything is loaded                       |

## Detail (`/notifications/:notificationId`)

```text
← Back to notifications
[icon] Order confirmed                (h1)
2 Dec 2026, 14:05                     (<time>)
Your order 2EF4C203 was confirmed.    (full message, text)
[View order]
```

For `ORDER_FAILURE_EXPLANATION`: the message is inside `AssistantExplanation` ("Written by the
assistant from the order events") with **View order** inside the block. Never shown: suggested
action, confidence, source, prompt version.

States: loading (skeleton after 300 ms), not found (`h1` "Notification not found", "It may have
been removed, or the link is wrong." + "Back to notifications"; same for unknown, foreign,
malformed), forbidden (as the feed), error (`ErrorState` "We couldn't load this notification." +
Retry + reference), success.

Back: `navigate(-1)` when opened from the feed (focus returns to the entry), else a link to
`/notifications` (focus on its `h1`).

## Primitives used

`Tabs`, `EmptyState`, `ErrorState`, `NoAccessState`, `Alert`, `Button`, `LoadingRegion`/`Skeleton`,
`AssistantExplanation` (new), `AppHeader` (changed), icons (`RefundIcon` new). No hex, arbitrary
px or inline styles.

## Keyboard order

Header bell → (page) Back link (detail) → filter tabs (arrows within, one tab stop) → each entry's
link → its "View order" → … → Load more / Retry.
