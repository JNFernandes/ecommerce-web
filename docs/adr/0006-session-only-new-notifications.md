# 0006. Session-only "new" notifications

- Status: Accepted
- Date: 2026-12-02

## Context

US-05 shows a header badge with the number of new notifications on every page, "New" markers in
the feed, and announces arrivals (specs/005-notifications). Notifications keeps **no read state**:
`status` is always `SENT`, there is no mark-as-read endpoint and the API is `GET`-only (A-20). There
is also no push channel to the browser: no WebSocket, SSE or event route for notifications is
documented. Constitution II forbids keeping anything about the session in browser storage, and
constitution IV requires an ADR before any push mechanism.

## Decision

- **A 30-second head read** (research R4): one query, `GET /notifications?customerId={own}&limit=20&offset=0`
  under `notificationsKeys.head(customerId)`, used by the badge on every page and as the feed's
  first page. It refreshes every 30 s while the page is visible (`refetchInterval: 30_000`,
  `refetchIntervalInBackground: false`), at once when the tab becomes visible or the window
  regains focus (`refetchOnWindowFocus: 'always'`, plus a window `focus` listener set up once by
  `setupFocusEvents()` in `src/app/main.tsx`), and never while the tab is hidden. Any failure
  hides the badge until the next good answer.
- **An in-memory seen marker** (research R5): `src/shared/store/notificationsSeen.ts` holds, for
  the session's `userId` only, a watermark (the newest `createdAt` seen in the feed), the ids seen
  at exactly that time (ties), and the ids opened one by one in the detail. A notification is new
  when it was not opened and was recorded after the watermark (or at it without having been seen);
  before the feed is first opened every notification counts. Only the platform's `createdAt` is
  compared, never the device clock. The marker is reset on every session start and end
  (`app/sessionWiring`) and is never written to browser storage.
- **Arrivals while the feed is open** are merged at its top from the same head answer
  (`mergeHead`), marked New for the visit, counted as seen at once and announced politely.

## Consequences

- A reload, sign-out or session expiry resets "new": after signing in again every notification
  counts until the feed is opened. Another tab or device never shares what was seen. This is
  documented as A-20 and is the accepted cost of having no read state.
- One small request per 30 s per signed-in visible tab, whatever page is open; none while hidden.
  No rate limit is documented for Notifications.
- The badge, the feed and the detail agree because they read one marker and one head query.
- If Notifications adds a per-customer read state or a mark-as-read endpoint, the badge and the
  markers move to it and the marker store goes. A push channel (WebSocket or SSE) would replace
  the 30 s read and needs a new ADR.
