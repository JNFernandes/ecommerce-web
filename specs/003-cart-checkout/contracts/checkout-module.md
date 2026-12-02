# Contract: modules and hooks (US-03)

Public surfaces between layers. Milestone markers: **A** is buildable now, **B** waits for the
Inventory price ([inventory-price.md](inventory-price.md)).

## shared

| Module                          | Exports                                                                                                                                                           | M   |
| ------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------- | --- |
| `shared/api/services/orders`    | `placeOrder`, `getOrder`, `placeOrderResponseSchema`, `placedOrderSchema`, `PlacedOrder`, `ORDERS_QUERY_ROOT`, `ordersPaths`, `ORDER_STATUSES` (existing)         | A   |
| `shared/api/services/inventory` | `priceOf(product): Money \| null`, price fields in `productSchema`                                                                                                | B   |
| `shared/lib/cart`               | `reconcileLines`, `lineAvailability`, `checkoutReadiness`, types `StockSnapshot`, `CartChange`, `LineAvailability`, `Readiness`, `CheckoutInput`, `RecheckResult` | A   |
| `shared/lib/cart`               | `estimateOf(lines): Money \| null`, `unitPrice` on `CartLine`, the `priceChanged` change                                                                          | B   |
| `shared/lib/money`              | `Money`, `formatMoney`, `formatAmount`, `minorUnits`, `isSupportedCurrency`                                                                                       | B   |
| `shared/lib/polling`            | `pendingPollDelay(attempt)`                                                                                                                                       | A   |
| `shared/store/cart`             | `applyStock`, `claim`, `owner`; `clear` also resets `owner`                                                                                                       | A   |
| `shared/store/session`          | `onSessionStart(listener)`; `onSessionEnd` listeners receive `EndReason`                                                                                          | A   |
| `shared/store/ui`               | `checkoutNotice`, `setCheckoutNotice`, `clearCheckoutNotice`                                                                                                      | B   |
| `shared/test/handlers/orders`   | MSW handlers and fixtures for `POST /api/orders` and the `order` query                                                                                            | A   |

## features/cart

```ts
// index.ts: CartPage, cartKeys
CartPage(props: { renderCheckout?: (input: CheckoutInput) => ReactNode })

// hooks/useCart.ts: the cart page's view model
useCart(): {
  status: 'empty' | 'ready';                 // the store is the source; no loading state for lines
  lines: readonly CartLineView[];             // line + availability + StockBadge state
  notices: readonly CartNotice[]; dismissNotice(id: string): void;
  announcement: string;                       // polite live region text
  setQuantity(productId: string, quantity: number): void;
  remove(productId: string): void;            // also moves focus (returns the next focus target id)
  retryStock(): void;
  checkout: CheckoutInput;                    // B: passed to renderCheckout
}

// hooks/useCartStock.ts
useCartStock(productIds: readonly string[]): { snapshots: readonly StockSnapshot[];
  refetchAll(): Promise<readonly StockSnapshot[]> }
```

Components: `CartLineItem`, `CartNotices`, `CartSummary` (B: the estimate), `CartEmpty`
(EmptyState wrapper).

## features/checkout

```ts
// index.ts: CheckoutPanel, checkoutKeys; pages.ts: OrderPlacedPage (lazy)
CheckoutPanel(props: { cart: CheckoutInput })

// hooks/useCheckout.ts (B)
useCheckout(cart: CheckoutInput): {
  phase: 'idle' | 'checking' | 'placing' | 'failed';
  canPlace: boolean;                          // ready && customer && phase === 'idle'
  blockedReason: BlockedReason | null;        // first reason, for the sentence under the button
  failure: CheckoutFailure | null;
  placeOrder(): void;                         // guarded; never throws
  acknowledgeUnconfirmed(): void;
}

// lib/checkoutFailure.ts
checkoutFailureOf(error: unknown): CheckoutFailure | 'unauthorized'

// hooks/usePlacedOrder.ts (A)
usePlacedOrder(orderId: string): {
  state: 'loading' | 'recording' | 'order' | 'notFound' | 'error';
  order: PlacedOrder | null; justPlaced: boolean; currency: string | null;
  error: ApiError | null; retry(): void; announcement: string;
}
```

Components: `CheckoutPanel` (review list, estimate, "what happens next", Place order, blocked
reason, `CheckoutError`), `CheckoutError` (copy per kind plus request id), `OrderPlacedPage`.

## app

- `routes.tsx` composes `/cart` as `CartPage` with `renderCheckout` (B), and adds
  `orders/placed/:orderId` under `RequireSession` (A).
- `App.tsx`: `onSessionEnd(reason)` clears the cart on `signedOut` only;
  `onSessionStart(profile) → claim(profile.userId)` (A).
