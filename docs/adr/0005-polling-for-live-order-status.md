# 0005. Polling for live order status

- Status: Accepted
- Date: 2026-12-02

## Context

An order is placed `PENDING` and decided later by the Kafka saga (payment and stock), usually
within seconds. The "Order placed" screen (US-03), the order list and the order page (US-04) must
show the decision without a reload (constitution IV, FR-019 to FR-024). The platform offers no
push channel to the browser: Orders exposes only GraphQL reads (`order`, `orders`), and the
gateway has no WebSocket or SSE route for order events. The checks must stay cheap for the
services, stop when nothing is pending, never retry silently forever, and never send anything
while the tab is hidden.

## Decision

- **Polling is the mechanism** for live order status, through TanStack Query's
  `refetchInterval` (ADR 0002). No hand-written timers.
- **One schedule for the whole app**: `pendingPollDelay` in `src/shared/lib/polling.ts`: every 3 s
  for ten checks, then 6 s, then 12 s, then every 15 s.
- **One hook owns it**: `usePendingPolling({ active, watch })` in
  `src/shared/lib/usePendingPolling.ts` turns the schedule into a `refetchInterval` function and
  an `isPolling` flag (the "Updating" indicator). It is used by the order page (`useOrder`), the
  list's pending watch (`useOrdersLiveStatus`) and the placed screen (`usePlacedOrder`).
  - It polls only while `active` (an order shown is `PENDING`; an unknown status is never polled).
  - The schedule **restarts at 3 s** when `watch` changes (a status changed) and when the tab is
    focused or visible again; TanStack then also checks at once (`refetchOnWindowFocus`).
  - **Paused while hidden**: callers pass `refetchIntervalInBackground: false`, so no request is
    sent from a hidden tab.
  - **Stops on error**: a query in the `error` state is not polled. The screen keeps what it
    showed, hides "Updating" and shows "We couldn't check for updates" with Retry; Retry checks
    at once and restarts the fast interval. `shared/api` may still retry one failed read on a
    network error or a 502/503/504 before the query fails, as for every safe read.
- **The list sends one request per check**, whatever the number of pending rows: the "pending
  watch" (`PendingOrders`: `orders(customerId, status: PENDING, limit: 100)` for ids only). Each
  shown pending order missing from the answer is read once (`OrderDetail`) and patched in place
  into every cached list page and its detail (`applyOrderUpdate`); orders still pending are not
  read. The order page reads its own order (`OrderDetail`).
- After an order turns `CANCELLED` on screen, its Notifications read is repeated every 5 s at most
  3 times until the assistant's explanation arrives (research R8). It is bounded, not open-ended.

## Consequences

- A decision shows within about 3 s while the customer watches and within 15 s after a long wait
  (SC-002), at a cost of one small request per check per screen, and none when nothing is pending
  or the tab is hidden (SC-003).
- One mechanism and one curve to test and reason about; the hook and the curve have their own
  unit tests, and each screen tests its own schedule with fake timers.
- A failing service stops the checks rather than being hammered; the customer decides when to
  retry.
- More than 100 pending orders for one customer would make some shown pending ids absent from the
  watch: they are then read one by one, which is correct but costlier (research R3).
- **Moving to push** (WebSocket, SSE or a notification stream) requires a new ADR that supersedes
  this one, and a documented platform contract for the channel (constitution IV, FR-024).
