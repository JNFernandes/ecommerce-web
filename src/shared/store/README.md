# src/shared/store

The in-memory session store (access token, roles, customer id), the small Zustand UI store, the
in-memory cart, the notifications seen marker and the open assistant conversation's id. Server state never goes here: it lives in TanStack Query.

- `session.ts`: credentials and profile; `onSessionEnd(listener)` passes the `EndReason`
  (`signedOut`, `unauthorized`, `expired`) and `onSessionStart(listener)` passes the confirmed
  profile.
- `cart.ts`: lines capped by last known stock and undo of the latest add, never persisted (a page
  reload empties it). It has an `owner` (the `userId` that last claimed it, `null` for a visitor).
  Each line keeps the catalog `unitPrice` seen at the last add or stock check (`null` when the
  product has no usable price). `claim(userId)` keeps a visitor's or the same user's cart and
  empties another user's; `clear()` also forgets the owner, while `empty()` (after an order is
  placed) keeps it. The app (`src/app/sessionWiring.ts`) claims the cart on every session
  start and clears it on `signedOut` only, so it survives a `401` or an expiry (US-03 research
  R11).
- `ui.ts`: toasts, the sign-in notice and the `checkoutNotice` (`{ kind: 'unconfirmed' }`, set
  when a placement is abandoned mid-request; the cart page shows it until it is dismissed or an
  order is placed).
- `notificationsSeen.ts`: the session's seen marker for notifications (US-05 research R5):
  `watermark` (newest `createdAt` seen in the feed, `null` before the feed is first opened),
  `watermarkIds` (ids at exactly that time) and `openedIds`. Ids and one timestamp only, never
  text, never browser storage. It belongs to one `userId` (`useSeenMarker`/`getSeenMarker` give
  another owner an empty marker); `markFeedSeen` never moves the watermark back; the app resets it
  on every session start and end (ADR 0006).
- `assistant.ts`: the open assistant conversation's id (`conversationId`, `openConversation`,
  `closeConversation`; specs/006-assistant-approval R3). Memory only, never browser storage, never
  message text (the conversation is server state in TanStack Query). The app resets it with
  `resetAssistantConversation()` on every session start and end, so nothing passes from one person
  to the next.

**Allowed imports:** `src/shared/lib`.
