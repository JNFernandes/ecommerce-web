# src/shared/test

Test-only utilities: the Vitest setup, the MSW server, render helpers and the axe helper. Never
imported by application code.

**Allowed imports:** any `src/shared/*` module.

MSW handlers, one file per service, shaped exactly like the service's documented contract:

- `handlers/identity.ts`: ecommerce-identity (US-01).
- `handlers/inventory.ts`: ecommerce-inventory products (US-02): the five seeded products with
  their seeded EUR prices, `catalogFixture`, `inventoryError`, `inventoryInvalid`,
  `inventoryPending`; and, for one product only (US-03 revalidation),
  `withStock(id, availableQuantity, name?)`, `withPrice(id, price | null)`,
  `withOtherCurrency(id)` (the seeded amount in USD, for a mixed-currency cart),
  `withProductGone(id)` and `withStockFailure(id, status, headers?)`. Other ids fall through to
  the handlers registered before them.
- `handlers/orders.ts`: ecommerce-orders (US-03). `placeOrderHandlers.<scenario>()` for
  `POST /api/orders` (`created`, `badRequest`, `unauthorized`, `forbidden`, `customerNotFound`,
  `tooLarge`, `rateLimited`, `unavailable`, `server`, `invalidCreated`, `networkError`, `never`)
  and `orderQueryHandlers.<scenario>()` for the `PlacedOrder` GraphQL query (`pending`,
  `confirmed`, `cancelled`, `unknownStatus`, `notProjected`, `badUserInput`, `unauthenticated`,
  or `order(fixture)`). Each factory returns `{ handler, requests }`; pass `handler` to
  `server.use` and count `requests` to prove how many calls were sent. `PLACED_ORDER_ID` is the
  fake order id.
