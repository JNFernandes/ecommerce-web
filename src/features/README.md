# src/features

One folder per feature (`auth`, `catalog`, `cart`, `checkout`, `orders`, `notifications`,
`assistant`, `admin`), each holding its screens, components, hooks, local types and tests.

- **Responsibility:** product behaviour. Feature hooks (`use<Feature…>`) are the view model: they
  own queries, mutations, derived state and actions. Components only render.
- **Allowed imports:** files of the **same** feature and `src/shared/*`.
- **Forbidden:** another feature (move shared code to `src/shared`), `src/app`.
- Each feature has exactly one TanStack Query key factory.

Features so far (US-01 to US-05):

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
  `checkout/pages`; reads the order from the read model and polls with the shared
  `usePendingPolling` while it is pending), and the `checkoutKeys` factory. Its "View order" link
  opens the order page.
- `orders` (US-04): `OrdersPage` (`/orders`: URL tabs through `useOrdersTab`, the infinite list of
  `useOrdersList` with "Load more" and focus on the first new row, live status through
  `useOrdersLiveStatus`: one pending-watch request per check, changed orders read once and
  patched in place by `lib/applyOrderUpdate`) and `OrderDetailPage` (`/orders/:orderId`:
  `useOrder` with UUID check, customer scoping, one not-found state and polling while pending;
  `useProductNames`, `useOrderNotices` for the explanation, reason and refund, `useOrderAgain`),
  both exported lazily from `orders/pages`; `useStatusAnnouncements` feeds each page's polite
  status region. The `ordersKeys` factory is the only export of `orders/index`.
- `notifications` (US-05): the eager `notifications/index` exports only `useNotificationBadge`
  (the header count from the shared 30 s head read, ADR 0006) and the `notificationsKeys` factory,
  so the app layout can show the badge without the screens; `notifications/pages` (lazy) exports
  `NotificationsPage` (`useNotificationsFeed`: infinite feed whose first page is the head read,
  "New" markers from the session's seen marker, arrivals merged at the top by `lib/mergeHead`, the
  All / Order updates filter of `useFeedFilter` kept in `?filter=`) and `NotificationDetailPage`
  (`useNotification`: UUID check, customer scoping, one not-found state, cached rows shown at
  once). `useOpenNotification` notes the entry before opening a detail so Back returns focus.
- `admin`: the administrators-only placeholder page, in its own chunk.
- `catalog` (US-02): the Shop (home page) and the product detail page, the `catalogKeys` factory.
  The screens are exported from `catalog/pages` (lazy) and the key factory from `catalog/index`.

The other features arrive with their user stories.
