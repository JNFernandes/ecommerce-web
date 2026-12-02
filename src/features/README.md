# src/features

One folder per feature (`auth`, `catalog`, `cart`, `checkout`, `orders`, `notifications`,
`assistant`, `admin`), each holding its screens, components, hooks, local types and tests.

- **Responsibility:** product behaviour. Feature hooks (`use<Feature…>`) are the view model: they
  own queries, mutations, derived state and actions. Components only render.
- **Allowed imports:** files of the **same** feature and `src/shared/*`.
- **Forbidden:** another feature (move shared code to `src/shared`), `src/app`.
- Each feature has exactly one TanStack Query key factory.

Features so far (US-01, US-02, US-03):

- `auth`: sign-in and register screens, `useSignOut`, the `authKeys` factory. The screens are
  exported from `auth/pages` (loaded lazily by the router) and the hooks from `auth/index`, so
  the shell can import the hooks without pulling the screens into the initial bundle.
- `cart` (US-03): the `/cart` page (lines with unit prices, quantities, removal, empty state)
  built on the in-memory cart store, the stock and price re-check on every open (`useCartStock`:
  lowered quantities and changed prices as notices, unavailable and unknown lines, checkout
  readiness), the "Order summary" (`CartSummary`: review list and estimated subtotal), and the
  `cartKeys` factory. It never imports `checkout`; the app passes the checkout panel in through
  the page's `renderCheckout` slot, inside the "Order summary" section.
- `checkout` (US-03): `CheckoutPanel` in `checkout/index` (Place order through `useCheckout`: a
  synchronous latch, the re-check, one never-retried `POST /api/orders`, the failure messages of
  `checkoutFailureOf`, the customer-only guard), the "Order placed" screen (exported lazily from
  `checkout/pages`; reads the order from the read model and polls with `pendingPollDelay` while
  it is pending), and the `checkoutKeys` factory.
- `orders`, `notifications`: signed-in placeholder pages (empty states).
- `admin`: the administrators-only placeholder page, in its own chunk.
- `catalog` (US-02): the Shop (home page) and the product detail page, the `catalogKeys` factory.
  The screens are exported from `catalog/pages` (lazy) and the key factory from `catalog/index`.

The other features arrive with their user stories.
