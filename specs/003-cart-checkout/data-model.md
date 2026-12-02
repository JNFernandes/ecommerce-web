# Data Model: US-03 Cart and Checkout

Client-side entities only. Nothing is persisted, and nothing goes into browser storage. Where each
entity lives follows principle I: the cart in the Zustand store (`shared/store/cart`), product
stock and orders in TanStack Query, the checkout phase in the hook, and the route in the URL.

## Money (`shared/lib/money.ts`), milestone B

| Field      | Type   | Rule                                                                 |
| ---------- | ------ | -------------------------------------------------------------------- |
| `amount`   | number | finite, `> 0` for prices; shown only through `formatMoney`           |
| `currency` | string | ISO 4217, three upper-case letters, supported by `Intl.NumberFormat` |

Derived: `minorUnits(money)` = `round(amount × 10^d)`, where `d` is the currency's fraction
digits.

## CartLine (`shared/lib/cart.ts`, store `shared/store/cart`)

The US-02 line, plus one field in milestone B.

| Field       | Type            | Rule                                                                          |
| ----------- | --------------- | ----------------------------------------------------------------------------- |
| `productId` | string          | Inventory `id`; also the SKU shown; sent as `productId`                       |
| `name`      | string          | refreshed on add and on every stock check                                     |
| `quantity`  | integer         | `1 ≤ quantity ≤ available`, always (US-02 invariant kept)                     |
| `available` | integer ≥ 1     | the last known stock that is ≥ 1                                              |
| `unitPrice` | `Money \| null` | **B**: the catalog price at the last add or check; `null` = price unavailable |

## Cart store state

| Field     | Type             | Change in US-03                                                    |
| --------- | ---------------- | ------------------------------------------------------------------ |
| `lines`   | `CartLine[]`     | –                                                                  |
| `lastAdd` | as US-02         | –                                                                  |
| `owner`   | `string \| null` | **new**: the `userId` that last claimed the cart; `null` = visitor |

New actions:

- `applyStock(snapshots: StockSnapshot[]): CartChange[]` applies `reconcileLines`.
- `claim(userId)` keeps the cart for the same user or a visitor's cart, and clears it for another
  user.
- `clear()` now also resets `owner`.

Session wiring (app layer): the cart is cleared on `onSessionEnd('signedOut')` only, and
`onSessionStart(profile) → claim(profile.userId)`.

## StockSnapshot (derived from `cartKeys.stock(id)` queries)

| Variant                                     | Meaning                                       |
| ------------------------------------------- | --------------------------------------------- |
| `{ productId, kind: 'found', product }`     | `200`; `product` as parsed (incl. price in B) |
| `{ productId, kind: 'gone' }`               | `404` or `400` (an id the server refuses)     |
| `{ productId, kind: 'failed', requestId? }` | network, timeout, `5xx`, invalid response     |
| `{ productId, kind: 'pending' }`            | not settled yet this visit                    |

## CartChange (result of `reconcileLines`, shown as notices)

| Kind              | Fields                             | Notice copy (see [contracts/ui.md](contracts/ui.md))                 |
| ----------------- | ---------------------------------- | -------------------------------------------------------------------- |
| `quantityLowered` | `productId, name, from, to`        | "Only {to} of {name} left, so we lowered your quantity from {from}." |
| `nameChanged`     | `productId, from, to`              | none (the line just shows the new name)                              |
| `priceChanged`    | **B**: `productId, name, from, to` | "The price of {name} changed from {from} to {to}."                   |

## LineAvailability (derived per line, never stored)

`checking` | `available` | `low` | `reduced` | `unavailable` | `unknown`. The rules are in
[research.md R5](research.md#r5-stock-revalidation-on-open).

## CheckoutInput (`shared/lib/cart.ts`): the contract between the cart and checkout features

| Field       | Type                                                | Meaning                                 |
| ----------- | --------------------------------------------------- | --------------------------------------- |
| `items`     | `{ productId, name, quantity, unitPrice: Money }[]` | the orderable lines (available, priced) |
| `estimate`  | `Money \| null`                                     | `null` when empty or mixed currencies   |
| `readiness` | `Readiness`                                         | below                                   |
| `recheck`   | `() => Promise<RecheckResult>`                      | refetch stock and reconcile             |

`Readiness` = `{ kind: 'empty' } | { kind: 'checking' } | { kind: 'ready' } | { kind: 'blocked';
reasons: ('unavailable' | 'unknown' | 'priceMissing' | 'mixedCurrency')[] }`.

`RecheckResult` = `{ kind: 'unchanged'; input: CheckoutInput } | { kind: 'changed' } |
{ kind: 'blocked' }`.

## Checkout phase (`useCheckout`, in the hook)

```text
idle ──placeOrder()──▶ checking ──unchanged──▶ placing ──201 + valid body──▶ (navigate to placed)
  ▲                       │                       │
  │                 changed/blocked           failure
  │                       ▼                       ▼
  └────────────────── idle + notice        failed{ CheckoutFailure }
  ▲                                               │
  └──── retry allowed (unconfirmed: after "I've checked Orders") ┘
```

The latch (a `useRef`) is held from the first `placeOrder()` call until the phase is back in
`idle` or `failed`.

## CheckoutFailure

`{ kind: 'rejected' | 'notAllowed' | 'accountNotReady' | 'busy' | 'unavailable' | 'server' |
'unconfirmed'; requestId?: string }`. The mapping is in [research.md R8](research.md#r8-failure-mapping).
`401` never becomes a `CheckoutFailure`.

## UI store addition (`shared/store/ui`)

`checkoutNotice: { kind: 'unconfirmed' } | null`. It is set when a placement is aborted by
leaving the page mid-request, and cleared when the cart page's notice is dismissed or a new
placement succeeds.

## PlaceOrderRequest / Response (`shared/api/services/orders.ts`)

- Request: `{ items: { productId: string; quantity: integer ≥ 1; unitPrice: number > 0 }[] }`
  with at least one item, one per product (the cart already merges).
- Response `201`: `{ orderId: uuid }`.

## PlacedOrder (`order(orderId)` read model)

| Field         | Type           | Use                                                              |
| ------------- | -------------- | ---------------------------------------------------------------- |
| `orderId`     | string         | shown as the order id                                            |
| `status`      | string         | `StatusBadge`; unknown → neutral "Unknown"                       |
| `totalAmount` | number \| null | the total (never recomputed); `null` → "Total not available yet" |
| `placedAt`    | string \| null | not shown in US-03 (kept for US-04)                              |

The query answer is `PlacedOrder | null`.

Placed screen states: `loading` (skeleton after 300 ms) → `recording` (null, ≤ 60 s) | `order`
(PENDING/CONFIRMED/CANCELLED/unknown) | `notFound` (invalid id, or null after 60 s) | `error`.
Polling runs while the state is `recording`, or `order` with `PENDING`
([research.md R10](research.md#r10-polling-while-pending-constitution-iv-adr-0005)).

## Navigation state to the placed screen

`{ justPlaced: true; currency: string | null }`. It is read once, never trusted for anything but
the Pending badge while the order is `null` and the currency of the total. It is lost on reload.

## Query keys

- `cartKeys` (`features/cart/cartKeys.ts`): `all = ['cart']`, `stock(id) = ['cart', 'stock', id]`.
- `checkoutKeys` (`features/checkout/checkoutKeys.ts`): `placedOrder(id) = [...ORDERS_QUERY_ROOT,
'placed', id]`.
- `ORDERS_QUERY_ROOT = ['orders'] as const` in `shared/api/services/orders.ts`. It is invalidated
  after a successful placement. US-04's orders key factory builds on it.
