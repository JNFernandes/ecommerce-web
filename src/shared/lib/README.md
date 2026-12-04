# src/shared/lib

Pure helpers plus the logger (the only code allowed to use `console`) and the error-report hook.

**Allowed imports:** `src/shared/lib` only.

| Module                      | Purpose                                                                                                                                                                                                              |
| --------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `stock.ts`                  | Stock state from a quantity snapshot (`stockStateOf`, `canAdd`); `gone`                                                                                                                                              |
| `cart.ts`                   | Pure cart line transitions capped by known stock; stock and price revalidation (`reconcileLines`, `lineAvailability`, `checkoutReadiness`, `priceBlockers`), `estimateOf` (minor units) and the `CheckoutInput` type |
| `useDebouncedValue.ts`      | A value once it has stopped changing (250 ms default), for typed search                                                                                                                                              |
| `useDelayedFlag.ts`         | True once work has run for 300 ms, so loading states never flash                                                                                                                                                     |
| `polling.ts`                | `pendingPollDelay(attempt)`: 3 s × 10, then 6 s, 12 s and 15 s onwards                                                                                                                                               |
| `usePendingPolling.ts`      | The single pending-order polling schedule as a TanStack `refetchInterval` (`pendingPollDelay`, restart on change or focus, stop on error) plus `isPolling` (ADR 0005)                                                |
| `orders.ts`                 | Pure order helpers: `shortOrderId`, `isPendingStatus`, `statusWord`, `itemCount`, `statusChangeMessage`, `buildOrderTimeline`, `deriveOrderNotices`, `cancellationOutcome`, `uniqueOrders`, `dedupeOrders`           |
| `useStatusAnnouncements.ts` | The polite status-change text of a page ("Order 2EF4C203 is now confirmed"): first sightings never announced, statuses remembered by id; shared by the customer orders and admin features                            |
| `time.ts`                   | Clock helpers plus `formatDate` ("2 Dec 2026"), `formatDateTime` (with `HH:MM`), `isToday` and `formatRelativeTime` ("5 minutes ago", future → "just now"); invalid input shows "—"                                  |
| `useNow.ts`                 | The current time, re-read every interval while the tab is visible (relative times only, never "new")                                                                                                                 |
| `notifications.ts`          | Pure notification helpers: `notificationKind`, `kindWord`, `isOrderUpdate`, `newNotificationsMessage`, `badgeText`, `badgeLabel`, `dedupeNotifications`, `isNewNotification` and the `SeenMarkerView` type           |
| `money.ts`                  | `Money`, the single currency formatter `formatMoney`, `formatAmount` (two decimals, no currency), `minorUnits`/`fromMinorUnits`, `isSupportedCurrency`, `sameMoney`                                                  |
| `useCanGoBack.ts`           | True when the tab's router history has an earlier entry (`history.state.idx > 0`), so "Go back" never leaves the app                                                                                                 |
| `useCopyToClipboard.ts`     | `copy(text)` with an `idle` / `copied` (2 s) / `failed` state; logs only the error name, never throws                                                                                                                |
| `useOnlineStatus.ts`        | The browser's online signal (`navigator.onLine` and the `online` / `offline` events), no pinging                                                                                                                     |
