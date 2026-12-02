# Contract: screens, copy and states (US-04)

Copy is sentence case, English only. `{SHORT}` is the short order id (8 characters, upper case).
Every state passes axe; every target is at least 44×44 px; no horizontal scroll at 360 px.

## Routes

| Route                     | Guard            | Chunk                          | Change                                      |
| ------------------------- | ---------------- | ------------------------------ | ------------------------------------------- |
| `/orders`                 | `RequireSession` | `features/orders/pages` (lazy) | placeholder replaced by `OrdersPage`        |
| `/orders/:orderId`        | `RequireSession` | same chunk                     | **new** `OrderDetailPage`                   |
| `/orders/placed/:orderId` | `RequireSession` | checkout (unchanged)           | primary link → `/orders/{orderId}` (FR-011) |

A signed-out visitor is sent to sign-in and returned to the same path (existing guard, FR-001).

## `/orders` — `OrdersPage`

Title and `h1` "Your orders" (focus target on navigation). Under it: `Tabs` labelled "Filter
orders" with **All**, **Active**, **Confirmed**, **Cancelled**; the tab panel holds the list.
Right of the heading (below on narrow screens): `UpdatingIndicator` while checking.

| State   | What is shown                                                                                                                                                                                                                                        |
| ------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Loading | after 300 ms: 4 row skeletons in the panel (tabs stay usable)                                                                                                                                                                                        |
| Empty   | All: "No orders yet" · "Orders you place will show up here with their live status." · link "Go to the shop" (`/`). Other tabs: "No active orders" / "No confirmed orders" / "No cancelled orders" + "Show all orders" (All tab) and "Go to the shop" |
| Error   | `ErrorState` "We couldn't load your orders" + cause + Retry + "Reference {id}" when present. `FORBIDDEN`: "This account can't view orders", no Retry                                                                                                 |
| Success | `ul` of rows; "Load more" button under the list while `hasNextPage`                                                                                                                                                                                  |

**Row** (`OrderRow`, one `li`, the whole row is one link to `/orders/{orderId}`):
`Order {SHORT}` · `StatusBadge` · "Placed {date}" (`formatDate`, `<time>`) or "Not available yet"
· "{n} items" / "1 item" · "Total {formatAmount}". Accessible name: "Order {SHORT}, {status word},
placed {date}, {n} items, total {amount}" (or "Order {SHORT}, {status word}, not available yet"):
only words that are visible, so the label is in the name (WCAG 2.5.3).

**Load more**: button "Load more orders", `aria-busy` while fetching; afterwards focus moves to
the first new row's link (R11). Page failure: inline danger `Alert` "We couldn't load more
orders" + Retry, rows kept.

**Live**: polite region announces "Order {SHORT} is now confirmed" / "… is now cancelled" / "…
status changed". Background check failure: danger `Alert` "We couldn't check for updates" +
Retry (+ reference), list kept, indicator hidden (R12).

## `/orders/:orderId` — `OrderDetailPage`

Link "Back to orders" (to the remembered tab). `h1` "Order {SHORT}" + `StatusBadge` +
`UpdatingIndicator` while checking. Layout: one column under 768 px; from 768 px, items left and
timeline + outcome right.

| State     | What is shown                                                                                                                                                                             |
| --------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Loading   | after 300 ms: heading, badge, 3 item rows and rail skeletons                                                                                                                              |
| Not found | `EmptyState` "Order not found" · "We can't find this order. If you just placed it, try again in a moment." · Retry · link "Back to orders". Same for unknown, malformed, foreign (FR-010) |
| Error     | `ErrorState` "We couldn't load this order" + cause + Retry + reference; `FORBIDDEN` as on the list                                                                                        |
| Success   | sections below                                                                                                                                                                            |

Sections (each with an `h2`):

1. **Summary**: "Placed {formatDateTime}" or "Not available yet".
2. **Items** (`ul`): name or "Product {SHORT PRODUCT ID}" · "Qty {n}" · "Unit price {amount}" ·
   "Subtotal {amount}"; then "Total {amount}". Missing items: `Alert` info "Order details will
   appear shortly" (US3-5) — items and total omitted, status and timeline still shown.
3. **Timeline**: `OrderRail` labelled "Order timeline" (data-model "TimelineStep"). Waiting step
   source text: "We are confirming payment and stock".
4. **Outcome** (CANCELLED only):
   - explained: panel with label "Written by the assistant from the order events" and the text;
   - reason: "This order was cancelled" + the reason as plain text;
   - plain: "This order was cancelled".
     Text wraps (`break-words`), max 65 characters per line.
5. **Order again** (CONFIRMED or CANCELLED with items): button "Order again" (busy while
   running). Result: polite `Alert` "Added {n} items to your cart" + link "Go to your cart"; then
   "Couldn't add: {labels}" when some were skipped; "None of these products can be ordered right
   now" when all were skipped.

No cancel button, no invoice, no tracking (FR-030).

## Primitives

| Primitive                 | Change                                                                                                                                                                                                                                                        |
| ------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `Tabs` (new)              | WAI-ARIA tab list, automatic activation; props `label`, `tabs: {id,label}[]`, `selected`, `onSelect`, `panelId`; arrow keys wrap, Home/End; 44 px min height; selected tab spruce underline + `spruce-tint`, never colour alone (selected weight + indicator) |
| `UpdatingIndicator` (new) | small text "Updating" with a dot that pulses only when motion is allowed; `aria-hidden` dot; the word is visible; not a live region (the status region announces changes)                                                                                     |
| `OrderRail`               | time column shows date + time when the step is not today (`formatDateTime`), `HH:MM` otherwise; props unchanged                                                                                                                                               |
| `StatusBadge`             | unchanged (FR-022 already met: `motion-safe:animate-ping`)                                                                                                                                                                                                    |

Each change: tests with axe, `/styleguide` entry in every state, `docs/design-system.md` row.
