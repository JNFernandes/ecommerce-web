# Quickstart: validating US-03 Cart and Checkout

See [contracts/ui.md](contracts/ui.md) for the copy and states, and
[contracts/orders-api.md](contracts/orders-api.md) for the requests.

## Automated (after every task)

```bash
npm run check                                   # lint, format, typecheck, coverage ≥ 80%, build budgets
npx vitest run src/shared/api/services/orders.contract.test.ts
npx vitest run src/shared/lib src/features/cart src/features/checkout
npm run e2e                                     # before finishing: cart.spec.ts (A), checkout.spec.ts (B)
```

Expected: everything is green, with no axe violations. The `/cart` and placed chunks each stay at
or under 100 kB gzipped, and the initial bundle stays at or under 200 kB.

## Manual: milestone A (cart, no prices)

Prerequisite: the stack from `ecommerce-infra` (`docker compose --profile apps up -d`), then
`npm run dev`. Sign in as `ana@example.com`.

1. Add two products from the Shop, then open the header cart link. Each line shows its plate,
   name, SKU, stepper and Remove. No price or estimate is shown in milestone A.
2. Raise a quantity to the stock: the increase button disables, and typing more is clamped. A
   screen reader hears "Quantity of … set to N."
3. Lower a product's stock below the cart quantity (Inventory reservations, or the MSW override
   in dev tests), then reopen the cart. You see "Only N left", the lowered quantity and the
   notice.
4. Make a product's stock 0: the line shows "No longer available" with only Remove.
5. Remove everything: "Your cart is empty" with "Go to the shop".
6. Sign out with products in the cart: it is empty afterwards. Sign out of an empty cart, add
   products as a visitor, open the cart (you are sent to sign in), and sign in: the cart is intact.
7. At 360 px wide, nothing scrolls sideways. Tab through every control; each is reachable, with a
   visible focus.

## Manual: milestone B (checkout; needs the Inventory price)

1. With priced products in the cart: unit prices and the "Estimated subtotal" with its note
   appear, and so does the review panel with "What happens next".
2. Open DevTools → Network and press **Place order** twice quickly. Exactly one
   `POST /api/orders` is sent, it answers **201**, and its body holds only
   `items[{productId, quantity, unitPrice}]`.
3. You land on `/orders/placed/{id}`: "Order placed", the id, the Pending badge, then the total
   once the read model has it, and the explanation. Within a few seconds the badge changes to
   Confirmed (or Cancelled) and the change is announced; polling stops (no more `/api/graphql`
   calls).
4. Reload the placed page. The session is memory-only, so you are sent to sign in; after signing
   in you are back on the placed page. There is **no second** `POST /api/orders`.
5. A sold-out item in the cart: Place order is disabled with "Remove the items that are no longer
   available…".
6. Stop Orders (`docker compose stop orders`) and place an order. You see the "temporarily
   unavailable" or "couldn't confirm" message, the cart is unchanged, and no success screen
   appears.
7. Sign in as an administrator: Place order is disabled with "This account can't place orders…".
