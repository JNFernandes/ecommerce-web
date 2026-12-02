# Contract: screens, copy and states (US-03)

All copy is rendered as text. Status is colour + icon + word. Targets are at least 44×44 px.
Screens work from 360 px. A request id, when present, shows as "Reference: {id}".

## Routes

| Path                      | Guard            | Feature (lazy)           | Title (`<title>`) | `h1`           |
| ------------------------- | ---------------- | ------------------------ | ----------------- | -------------- |
| `/cart`                   | `RequireSession` | `cart` (+ checkout slot) | "Your cart"       | "Your cart"    |
| `/orders/placed/:orderId` | `RequireSession` | `checkout/pages`         | "Order placed"    | "Order placed" |

The header cart link already points to `/cart`. A visitor is sent to
`/sign-in?returnTo=%2Fcart` by the existing guard, and the cart is kept (R11).

## `/cart`

| State   | What shows                                                                                                                                        |
| ------- | ------------------------------------------------------------------------------------------------------------------------------------------------- |
| empty   | `EmptyState` "Your cart is empty", "Find something you like in the shop.", link "Go to the shop" (`/`)                                            |
| loading | lines from the store at once; per-line "Checking availability…" skeleton text and a disabled Place order, both only after 300 ms                  |
| error   | per line "Availability unknown" (`StockBadge` unknown) + one `Alert` "We couldn't check availability. Try again." with Retry; Place order blocked |
| success | lines, notices, summary/review                                                                                                                    |

**Line** (`article`, labelled by the product name): `ProductPlate` (decorative), name (link to
`/products/{id}`), "SKU {id}", unit price (B, `formatMoney`, or "Price unavailable"),
`StockBadge` when low or unknown, `QuantityStepper` (label "Quantity of {name}", `max` = known
stock), and a "Remove" button (accessible name "Remove {name}"). An unavailable line shows the
badge "No longer available" (`StockBadge` sold-out style, word overridden) and only Remove; it is
dimmed (`ProductPlate dimmed`).

**Notices** (`Alert` tone `info` with a Dismiss button, announced once):

- "Only {n} of {name} left, so we lowered your quantity from {from}."
- (B) "The price of {name} changed from {from} to {to}."
- (B, `checkoutNotice`) "We couldn't confirm whether your last order was placed. Check Orders
  before trying again so you don't order twice." with a link to Orders.

**Summary / review (B)**, a `section` labelled "Order summary":

- A list "{quantity} × {name}" for the orderable lines.
- "Estimated subtotal" + `formatMoney`, with the note "Estimate based on current prices. The
  order total is confirmed when your order is placed." Mixed currencies show "We can't estimate a
  total for items in different currencies."
- "What happens next": "Payment and stock are confirmed after you place the order. This usually
  takes a few seconds. There is no payment step here."
- Primary button "Place order" (busy: "Placing order…" with `aria-busy`, disabled).
- When blocked, one sentence under the button (`aria-describedby`):
  - unavailable: "Remove the items that are no longer available to place your order."
  - unknown: "We need to check availability before you can order. Try again."
  - priceMissing: "Some items have no price right now. Remove them to place your order."
  - mixedCurrency: "Items in different currencies can't be ordered together."
  - not a customer: "This account can't place orders. Sign in with a customer account to order."
  - changed on recheck: "Your cart changed. Check it and place your order again."

**Failures** (`Alert` tone `danger`, `role="alert"`, cart unchanged):

| Kind              | Copy                                                                                                                                                                 |
| ----------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `rejected`        | "We couldn't place this order because some items in your cart weren't accepted. Check the quantities and try again."                                                 |
| `notAllowed`      | "This account can't place orders. Sign in with a customer account to order."                                                                                         |
| `accountNotReady` | "Your account is still being set up. Please try again in a minute."                                                                                                  |
| `busy`            | "Too many requests right now. Your order was not placed. Please try again in a moment."                                                                              |
| `unavailable`     | "Ordering is temporarily unavailable. Your order was not placed. Please try again shortly."                                                                          |
| `server`          | "Something went wrong on our side. Your order was not placed. Please try again."                                                                                     |
| `unconfirmed`     | "We couldn't confirm whether your order was placed. Check Orders before trying again so you don't order twice." + link "Check Orders" + button "I've checked Orders" |

**Live region** (polite, one per page), for example: "Quantity of {name} set to {n}. Estimated
subtotal {amount}." (A: without the subtotal), "{name} removed.", "{name} removed. Your cart is
empty."

**Layout**: one column below `lg`; from `lg`, the lines span 2 of 3 grid columns and the summary
takes the third. The DOM order is the lines, then the summary.

## `/orders/placed/:orderId`

| State     | What shows                                                                                                                        |
| --------- | --------------------------------------------------------------------------------------------------------------------------------- |
| loading   | skeleton of the summary card after 300 ms                                                                                         |
| recording | "Order placed", "Order {id}", (if `justPlaced`) `StatusBadge` PENDING, "We're recording your order.", the explanation, the links  |
| order     | "Order placed", "Order {id}", `StatusBadge` {status}, "Total {amount}" (or "Total not available yet"), the explanation, the links |
| notFound  | `h1` "We can't find this order yet", "It may take a little longer to appear under Orders.", the links                             |
| error     | `ErrorState` "We couldn't load this order." + Retry + Reference; the order id is still shown                                      |

Explanation (always in `recording` and `order`): "We are confirming payment and stock. This
usually takes a few seconds. You can follow it under Orders."

Links: "View orders" (`/orders`, the placeholder until US-04) and "Continue shopping" (`/`).

The `h1` keeps "Order placed" while the status changes; a change is announced politely as
"Order status: {word}".

## Primitives

No new primitive. Changes, each reflected in `docs/design-system.md` and `/styleguide`:

- `StockBadge`: `StockState` gains `{ kind: 'gone' }`, shown as "No longer available" (sold-out styling, cross
  icon). `stockStateOf` never returns it; the cart maps a `404` or zero stock to it.
- `Alert`: an optional `onDismiss` (and `dismissLabel`, default "Dismiss"). When present, it renders a
  44×44 px icon button named "Dismiss".
- `QuantityStepper`: an optional `describedBy` (id list) passed to its input, linking the "Only N
  left" badge text.

`EmptyState`, `ErrorState`, `StatusBadge`, `ProductPlate`,
`Button`, `Skeleton` are used as they are.
