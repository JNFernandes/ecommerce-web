# API assumptions

Everything this app relies on that cannot be verified in a service README, `ecommerce-infra`
docs or `ecommerce-ai/docs/chat-contract.md` (constitution principle V). Code that depends on an
entry is isolated behind `src/shared/api`. Each entry names the question that resolves it; when
it is answered, update the code and move the entry to **Resolved**.

Sources read for this list (2026-11-30; Inventory re-read for US-02 on 2026-12-01; Orders, the gateway and `ecommerce-orders/docs/us-01-place-order.md` re-read for US-03 on 2026-12-01; Orders read model, Notifications and events re-read for US-04 on 2026-12-02; Orders `docs/schema.gql`, `ecommerce-ai/docs/observability.md`, `ecommerce-ai/docs/known-limitations.md`, `ecommerce-ai/src/ecommerce_ai/api/usage.py` and the gateway re-read for US-07 on 2026-12-04): `ecommerce-identity/README.md`,
`ecommerce-orders/README.md`, `ecommerce-inventory/README.md`,
`ecommerce-notifications/README.md`, `ecommerce-infra/README.md`,
`ecommerce-infra/gateway/dynamic/routes.yml`, `ecommerce-infra/docs/events.md`,
`ecommerce-ai/docs/chat-contract.md`, `ecommerce-ai/docs/reference.md`.

## Open

| Id   | Assumption                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        | Where it is used                                                                                                    | Question to resolve                                                                                                                                                  | Owner                                 |
| ---- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------- |
| A-02 | Only ecommerce-ai documents `X-Request-Id` (accepted on the request, echoed on the response). The client sends one on assistant calls only, and reads `X-Request-Id` from any response so error states can show it. Inventory (US-02) documents none either: the catalog calls send no request id, and a reference shows only if a response happens to carry one.                                                                                                                                                                                                                                                                                                                                                                                                                                 | `buildHeaders`, `errorFromResponse`, `streamSse`                                                                    | Will the gateway or the other services generate or propagate a request id header? If so, which name?                                                                 | ecommerce-infra                       |
| A-03 | Error bodies differ per service (Identity: `{statusCode, message, error}`; Notifications: `{detail}`; Inventory: RFC 9457 problem details; AI: `{code, message}`; Orders REST: not documented). The client uses only the HTTP status, plus AI's documented `code`, and never shows a body.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        | `errorFromResponse`                                                                                                 | What is the error body of Orders' REST endpoints (`400`, `404`, `409`)? Is a common error shape planned?                                                             | ecommerce-orders                      |
| A-05 | No idempotency key is documented for `POST /orders`, so double submission is prevented only by disabling the trigger while the request is in flight (principle IV). **Progress (US-03 milestone A, 2026-12-01):** the web sends no `POST /orders` yet (the e2e tests assert zero); milestone B adds a synchronous latch, a disabled busy button and `retry: 0`. **Done (US-03 milestone B, 2026-12-01):** `useCheckout` takes a synchronous latch before anything is awaited, disables Place order ("Placing order…") while checking and placing, and sends with `retry: 0`; a timeout, network failure or abort is reported as "couldn't confirm" and Place order stays disabled until the customer says they checked Orders (unit and e2e tests assert exactly one request for a double click). | `placeOrder`, `useCheckout` (US-03)                                                                                 | Will Orders accept an idempotency key header? (The gateway CORS policy allows only `Authorization` and `Content-Type`, so a new header also needs a gateway change.) | ecommerce-orders                      |
| A-06 | Order amounts carry no documented currency (`totalAmount` only; the assistant's approval summary has `currency: null` unless Orders reports one). The single currency formatter needs a currency. **Progress (US-03 milestone A, 2026-12-01):** the placed screen shows `totalAmount` with `formatAmount` (two decimals, no currency symbol), see A-16. **Progress (US-03 milestone B, 2026-12-01):** the _catalog_ price now has a documented currency (A-04 resolved), so the cart and estimate use `formatMoney`; the _order_ amount still has none, so the placed screen uses the cart's currency from the navigation state, else `formatAmount` (A-16).                                                                                                                                      | `formatAmount` (`shared/lib/money`), placed screen (A-16), order list and detail (US-04, always without a currency) | Which currency do Orders amounts use, and will it be part of the API?                                                                                                | ecommerce-orders                      |
| A-07 | The response body of `POST /orders/{orderId}/cancel` (`200`) is not documented; the client will treat it as having no usable body and refetch the order.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          | Future order stories                                                                                                | What does a successful cancel return?                                                                                                                                | ecommerce-orders                      |
| A-08 | Gateway rate-limit `429` responses (Traefik) document no body and no `Retry-After`; the client shows a generic "try again shortly" unless `Retry-After` is present.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               | `errorFromResponse`                                                                                                 | Does the gateway send `Retry-After` on its `429`s?                                                                                                                   | ecommerce-infra                       |
| A-09 | Products have no image field (`TODO(IMAGES)` in the constitution), so `ProductPlate` renders a placeholder.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       | `ProductPlate`                                                                                                      | Will Inventory document an image field?                                                                                                                              | ecommerce-inventory                   |
| A-10 | `POST /auth/login` and `POST /auth/refresh` return `expiresIn` in **seconds**, equal to `JWT_ACCESS_TTL_SECONDS` (the README gives `iat + JWT_ACCESS_TTL_SECONDS` for `exp` but no unit for `expiresIn`). The session clock computes `expiresAt = receivedAt + expiresIn × 1000`.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 | `credentialsFrom` (`shared/api/auth/sessionClock`)                                                                  | Confirm the unit of `expiresIn` in the README.                                                                                                                       | ecommerce-identity                    |
| A-12 | The catalog is loaded with **one** request of the first 200 products (`GET /api/inventory/products?limit=200&offset=0`, the documented maximum page size). Search (name or SKU), the in-stock filter, sorting and paging (24 per page) all happen in the browser over those products, because Inventory documents no search, filter or sort parameters. When `total` exceeds what was loaded, the Shop says "Showing the first 200 of {total} products. Search and filters apply to these."                                                                                                                                                                                                                                                                                                       | `listProducts`, `useCatalog`, `shopResults`                                                                         | Will Inventory offer server-side search, filtering and sorting (and stable paging) for larger catalogs?                                                              | ecommerce-inventory                   |
| A-11 | `POST /identity/auth/logout` is reached through the generic `identity` router (no gateway `rate-limit-auth`), so only Identity's 30/min limit applies.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            | `logout`, `signOut`                                                                                                 | Is that intended, or should logout join `identity-auth-strict`?                                                                                                      | ecommerce-infra                       |
| A-13 | Orders trusts the client's `items[].unitPrice` and computes `totalAmount` from it (us-01-place-order AC-01); it checks neither product existence nor price. The web sends the catalog price exactly as shown, and shows a total only from the read model. **Kept as a platform risk (US-03 milestone B, 2026-12-01):** Inventory now documents the list price (A-04 resolved, ADR 0008 in ecommerce-inventory) but Orders still records whatever `unitPrice` the client sends. The web re-reads the price just before placing and stops with "Your cart changed" if it moved, but that is a UI guard, not enforcement.                                                                                                                                                                            | `placeOrder` (US-03)                                                                                                | Should Orders take prices from Inventory instead of the client? (Platform risk: a client can choose its own price.)                                                  | ecommerce-orders, ecommerce-inventory |
| A-14 | The `400` body of `POST /orders` is `{ statusCode, message: string[], error }` (us-01 doc example). The messages are free text with no item index or field path, so the web cannot mark the offending line and shows a cart-level message; the body is never shown.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               | `errorFromResponse`, checkout errors (US-03)                                                                        | Will Orders return structured validation errors (field path, item index)?                                                                                            | ecommerce-orders                      |
| A-15 | `404` from `POST /orders` means "customer unknown to Orders" (created asynchronously from `identity.user-registered`); the web says "Your account is still being set up. Please try again in a minute." and does not retry.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       | checkout errors (US-03)                                                                                             | Will Orders expose a distinct code for "customer not yet known"?                                                                                                     | ecommerce-orders                      |
| A-16 | Orders documents no currency for `totalAmount` (A-06). The placed screen (US-03) formats the total with the cart's catalog currency, passed in the navigation state at placement; when that state is gone (reload and sign-in), it shows the amount without a currency symbol under "Total". In milestone A no order is placed from the web, so the placed screen always uses `formatAmount`. **US-04:** the order list and the order page have no cart currency to borrow, so they always show `totalAmount`, `unitPrice` and `subtotal` with `formatAmount` under "Total", "Unit price" and "Subtotal".                                                                                                                                                                                         | `OrderPlacedPage`, `usePlacedOrder` (US-03)                                                                         | Will Orders expose the order currency (or will the platform document a single currency)?                                                                             | ecommerce-orders                      |
| A-17 | Orders exposes no per-order step history to clients: the read model has only `placedAt`, `confirmedAt`, `cancelledAt`, `status` and `cancellationReason` (`updatedAt` is stored but not in the GraphQL schema). Payment and stock outcomes (`payments.*`, `inventory.*`) are Kafka-only. The order timeline therefore shows Order placed, Waiting, Confirmed or Cancelled, plus Payment refunded when a `PAYMENT_REFUNDED` notification exists; it never shows "payment held", "stock reserved" or "stock rejected" steps.                                                                                                                                                                                                                                                                        | `OrderRail` data for the order detail (US-04)                                                                       | Will Orders (or another read API) expose the payment and stock outcomes per order, with their times?                                                                 | ecommerce-orders                      |
| A-18 | The number of failure explanations per order is documented inconsistently: `ecommerce-infra/docs/events.md` says the triage worker publishes one result per order and lists the topic as `planned` with no consumer, while `ecommerce-notifications` (README, ADR 0005) records `ORDER_FAILURE_EXPLANATION` as implemented and says a failed order usually gets two. The web shows the most recent `ORDER_FAILURE_EXPLANATION` for the order and customer (the first one of the newest-first list, read once with `limit=20`); when an order turns cancelled while shown, it reads again every 5 s, at most 3 times, until one arrives.                                                                                                                                                           | order detail explanation (US-04)                                                                                    | Which is current? events.md should list Notifications as a consumer of `ai.order-triage-completed` (as ADR 0005 of ecommerce-notifications asks).                    | ecommerce-infra, ecommerce-ai         |
| A-19 | Order items carry only `productId` (no name or SKU). The web takes it to be the Inventory product id (true for orders placed by the web, US-03, which sends the catalog product id) and looks the name up in the catalog; when the product is unknown it shows a neutral reference ("Product" and the first 8 characters of the id). "Order again" reads the same product id fresh and uses the current catalog price, never the ordered `unitPrice`.                                                                                                                                                                                                                                                                                                                                             | order detail items, Order again (US-04)                                                                             | Will the order read model carry the product name (as ordered)?                                                                                                       | ecommerce-orders                      |
| A-20 | Notifications keeps **no read state** (`status` is always `SENT`, the simulated email) and the API is read-only (`405` for any method other than `GET`), so there is no way to mark a notification read. "New" is kept in memory for the session only: a notification is new when it was recorded after the newest `createdAt` seen the last time the feed was opened, and was not opened one by one; before the feed is first opened in a session, every notification counts (clarified 2026-12-02). Times are compared from `createdAt` only, never the device clock. Nothing is written to browser storage, so a reload, sign-out or expiry starts over, and another device or tab never shares it.                                                                                            | header badge, "New" markers (US-05)                                                                                 | Will Notifications add a per-customer read state or a mark-as-read endpoint? Then the badge uses it and the memory marker goes.                                      | ecommerce-notifications               |
| A-21 | Notifications sends **no title**, only `message` (plain text, one line). The web derives each heading from `type` ("Order received", "Order confirmed", "Order cancelled", "Payment refunded", "Cancellation explained"; "Update" for any other value).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           | notification list and detail (US-05)                                                                                | Will Notifications add a title or subject field?                                                                                                                     | ecommerce-notifications               |
| A-22 | `GET /notifications` filters by **one** `type` at a time (an unknown value answers `422`), and every type is about an order. "Order updates" (clarified 2026-12-02: `ORDER_RECEIVED`, `ORDER_CONFIRMED`, `ORDER_CANCELLED`) is therefore applied in the browser to the pages already loaded; when it hides everything loaded while more pages exist, the feed says so and keeps "Load more".                                                                                                                                                                                                                                                                                                                                                                                                      | feed filter (US-05)                                                                                                 | Will the list accept several `type` values (or a category)? Then the filter moves to the server.                                                                     | ecommerce-notifications               |
| A-23 | `orderId` is documented as a UUID on every notification (README "Response fields", events.md "Notification fields"), without saying it can be `null`. The web's schema still accepts `null` (as in US-04) and shows "View order" only when it is present, so a notification without an order would still render.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  | `notificationItemSchema`, "View order" (US-04, US-05)                                                               | Can `orderId` ever be `null` or missing?                                                                                                                             | ecommerce-notifications               |
| A-24 | The `approval.resolved` `outcome` (and `decision`) values are documented in prose only: `cancelled`, `rejected`, `not_cancellable` and `failed`; `withdrawn` and `expired` appear in `tool.result` summaries but not as outcomes. The web maps those four (R9) and any other value to the warning "We couldn't tell what happened. Check the Orders page." with orders and notifications invalidated.                                                                                                                                                                                                                                                                                                                                                                                             | `outcomeForResolved` (US-06)                                                                                        | Is the outcome set closed at `cancelled                                                                                                                              | rejected                              | not_cancellable | failed`? | ecommerce-ai |
| A-25 | `Retry-After` on a `429` from the chat API is readable by the browser through the gateway (same origin; Traefik passes it). Without it the rate-limit message says "in a little while" instead of a time.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         | `errorFromResponse`, `failureFromError`, `formatRetryAfter` (US-06)                                                 | Does the gateway keep `Retry-After` on the assistant's `429` (and on its own `rate-limit-ai` refusals)?                                                              | ecommerce-infra                       |
| A-26 | The stream `error` code `TOOL_FAILED` is documented as "Your session has expired", so the web treats it as a `401`: the event is delivered and then `handleUnauthorized()` ends the session (spec assumption).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    | `stream` in `shared/api/services/assistant`, `failureFromEvent` (US-06)                                             | Will a dedicated code be used if `TOOL_FAILED` ever covers upstream failures that are not about the session?                                                         | ecommerce-ai                          |
| A-27 | **Contract mismatch seen on the real stack (2026-12-03).** The chat contract says a replaced answer sends `message.replaced` (the full new text) before `message.end`. On the real stack, an answer the gatekeeper flags (`violations: ["ungrounded_fact"]`) instead streams the safe message as a plain `token` after the original text and ends with `finishReason: "replaced"`, with no `message.replaced`. The stored message holds both texts. The web follows the contract: it drops the original only on `message.replaced`, so in this case the unverified text stays visible and no replacement note is shown.                                                                                                                                                                           | `applyEvent` (`message.replaced`), `historyToTurns` (US-06)                                                         | Is this a bug in the gatekeeper path (expected: `message.replaced` with only the safe text, and only that text stored)?                                              | ecommerce-ai                          |
| A-29 | `errorRate` and `fallbackRate` are **fractions of `calls` in [0, 1]**. The observability doc calls them a "share" and the response model types them as a `float` share; the web validates `[0, 1]` (anything else is an invalid response) and shows them × 100 as a percentage with one decimal.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  | `usageMeasuresSchema`, `formatRate` (US-07)                                                                         | Are the rates always 0–1 fractions (never already percentages)?                                                                                                      | ecommerce-ai                          |
| A-30 | The AI usage page's default range (the last 7 UTC days, today included) and the Overview's "today (UTC)" come from the **browser's clock**, read once when the page opens. The page always sends `from` and `to`, so the service's own "today" is never used; a browser clock off by a day shifts the default range by a day, and the service does not refuse future days.                                                                                                                                                                                                                                                                                                                                                                                                                        | `useUsageQuery`, `useAdminOverview`, `utcToday` (US-07)                                                             | Should the service return its own "today" (or a default range) so the browser clock never matters?                                                                   | ecommerce-ai                          |

## Verified Inventory facts (US-02, 2026-12-01)

From `ecommerce-inventory/README.md` and the gateway routes, as consumed by
[specs/002-catalog/contracts/inventory-api.md](../specs/002-catalog/contracts/inventory-api.md):

- `GET /api/inventory/products` and `GET /api/inventory/products/{id}` are **public**: the client
  sends no `Authorization` header (`auth: 'none'`).
- A product has exactly three fields: `id` (also the SKU shown to visitors), `name` and
  `availableQuantity`. Extra fields are stripped by the zod schema; a missing field makes the whole
  response invalid.
- The list takes `limit` (at most 200) and `offset`, returns `{ items, total, limit, offset }` in id
  order, and has no search, filter or sort parameters (see A-12).
- An unknown id answers `404` with a problem detail; an id the HTTP server refuses (an encoded
  slash) answers `400`. Both show "Product not found"; the body is never shown.
- No image, category or description exists (see A-09). Since US-05 (2026-12-01) each product also
  carries `price` (`{ amount, currency }` or `null`, always present), see the Resolved A-04.

## Verified Orders facts (US-03, 2026-12-01)

From `ecommerce-orders/README.md`, `ecommerce-orders/docs/us-01-place-order.md` and
`ecommerce-infra/README.md`, for [specs/003-cart-checkout](../specs/003-cart-checkout/spec.md):

- `POST /api/orders` (gateway path, forwarded as `/orders`) needs `Authorization: Bearer` and the
  `CUSTOMER` role with a `customerId` in the token.
- Request body: `{ "items": [{ "productId": string (non-empty), "quantity": integer > 0,
"unitPrice": number > 0 }] }`, `items` non-empty. The customer comes from the token; a
  `customerId` in the body is a `400`. Orders merges duplicate `productId`s. **No shipping,
  address, payment, coupon or currency field exists.**
- `201` body: `{ "orderId": uuid }` only, with **no status and no total**. Every placed order
  starts `PENDING`. The total (`totalAmount`) and status come from the GraphQL read model
  `order(orderId)`, which is eventually consistent and may return `null` right after placing.
- Errors: `400` invalid input (A-14); `401` no or rejected token (`WWW-Authenticate: Bearer`, fixed
  body); `403` a valid token without the customer role (administrators cannot place orders);
  `404` unknown customer (A-15); `503` Identity keys not loaded yet (retry later); the gateway's
  `429` (A-08) and `413` (body over 1 MB).
- **No synchronous stock or product check**: stock is reserved asynchronously and a rejection
  cancels the order later (`cancellationReason` `stock rejected: …`). "Out of stock" and
  "unknown product" are therefore never answers to `POST /orders`; the cart's revalidation is the
  only up-front guard.
- **No idempotency key** is documented (A-05), and the gateway's CORS policy allows only the
  `Authorization` and `Content-Type` request headers.
- No request id header is documented for Orders (A-02).
- Payments has no HTTP API, so there is no payment step.

## Verified Orders read and Notifications facts (US-04, 2026-12-02)

From `ecommerce-orders/README.md` (GraphQL read path, Who sees what), `ecommerce-orders/docs/schema.gql`,
`ecommerce-orders/docs/read-model.md`, `ecommerce-notifications/README.md`,
`ecommerce-notifications/docs/adr/0005-show-ai-order-failure-explanations.md`,
`ecommerce-infra/docs/events.md` and `ecommerce-infra/gateway/dynamic/routes.yml`, for
[specs/004-my-orders](../specs/004-my-orders/spec.md):

- **Route:** `POST /api/graphql` (gateway, forwarded to `orders:3000/graphql`); every operation needs
  `Authorization: Bearer`.
- **`orders(status: OrderStatus, customerId: ID, limit: Int! = 20, offset: Int! = 0): OrdersPage!`**:
  `limit` 1–100, `offset` ≥ 0, filters combine with AND; newest first by `placedAt` (orders without
  a placement time last). `OrdersPage { items: [Order!]!, totalCount: Int!, hasNextPage: Boolean! }`.
  Paging is offset-based (no cursor).
- **`order(orderId: ID!): Order`**: `null` for an unknown id **and** for another customer's order
  (CUSTOMER caller), with no `errors`. A malformed id gives `BAD_USER_INPUT` ("orderId must be a
  UUID"). A just-placed order can briefly be `null` (eventually consistent). Check `errors` first.
- **`Order` fields:** `orderId: ID!`, `customerId: ID!`, `status: OrderStatus!`
  (`PENDING` | `CONFIRMED` | `CANCELLED`), `placedAt: DateTime`, `confirmedAt: DateTime` (only when
  CONFIRMED), `cancelledAt: DateTime` (only when CANCELLED), `cancellationReason: String` (null when
  none; may be `""`; values like `payment failed: <reason>` or `stock rejected: <reason>`),
  `totalAmount: Float`, `items: [OrderItem!]`. `items`, `totalAmount` and `placedAt` are all null
  or all set (null when the outcome was projected before the placement).
- **`OrderItem` fields:** `productId: String!`, `quantity: Int!`, `unitPrice: Float!`,
  `subtotal: Float!` (quantity × unitPrice, 2 decimals). **No `name`, `sku` or currency.**
- **Not in the API:** `id` (it is `orderId`), `createdAt` (it is `placedAt`), `updatedAt` (stored in
  the read model, not exposed), `currency` (A-06), step history (A-17), a cancellation cause enum
  (only the free-text `cancellationReason`).
- **Scope (US-12 of Orders):** CUSTOMER A gets only A's orders (`customerId: A` is the same as
  omitting it; another id gives an empty page). **ADMIN gets every order** and can open any order.
  A caller with neither role, or CUSTOMER without a `customerId` claim, gets `FORBIDDEN`. The
  customer area therefore always sends `customerId` = the session's own customer id and discards
  any returned order with another `customerId`; `order(orderId)` results with another `customerId`
  are treated as not found.
- **Errors:** GraphQL errors keep HTTP `200`; codes `UNAUTHENTICATED` (no `data`), `FORBIDDEN`,
  `BAD_USER_INPUT`, `GRAPHQL_VALIDATION_FAILED` (e.g. unknown `status`), `SERVICE_UNAVAILABLE`
  (Identity keys not loaded, or MongoDB down).
- **Notifications:** `GET /api/notifications` (gateway, forwarded to `notifications:8000/notifications`)
  with query `customerId`, `orderId`, `type`, `limit` (1–100, default 20), `offset`; newest first
  (`createdAt` desc, `id` desc); body `{ items, total, limit, offset }`. CUSTOMER sees only their
  own notifications, **ADMIN sees all**. Every item has `id`, `customerId`, `orderId`, `type`,
  `channel`, `message`, `status`, `createdAt`, `sourceEventId`, plus nullable `suggestedAction`,
  `source`, `confidence`, `promptVersion` (set only for `ORDER_FAILURE_EXPLANATION`).
  Errors: `401`, `422` (bad filter), `503`.
- **`ORDER_FAILURE_EXPLANATION` is documented** (Notifications README, ADR 0005): produced from
  `ai.order-triage-completed`; `message` is the AI explanation cleaned to one line of at most 500
  characters, plain text, **not HTML-escaped** (clients must render it as text); advisory only.
  It is linkable to the order through `orderId` (see A-18 for how many there can be).
- **Other order notification types:** `ORDER_RECEIVED`, `ORDER_CONFIRMED`, `ORDER_CANCELLED`
  (message includes the reason), `PAYMENT_REFUNDED` (with amount and currency).

## Verified Notifications feed facts (US-05, 2026-12-02)

From `ecommerce-notifications/README.md` (HTTP API, Authentication and access, Response fields,
Errors), `ecommerce-infra/docs/events.md` (Notifications read API) and
`ecommerce-infra/gateway/dynamic/routes.yml`, for
[specs/005-notifications](../specs/005-notifications/spec.md). Everything in the US-04 section above
still holds; this adds what the feed and the badge rely on:

- **Routes:** `GET /api/notifications` and `GET /api/notifications/{id}` (gateway rule
  `Path(/api/notifications) || PathPrefix(/api/notifications/)`, `/api` stripped). No other
  notifications path is routed.
- **Read-only:** no create, update, read/unread, mark-as-read or delete endpoint; any method
  other than `GET` answers `405`. Deleting notifications is therefore not possible and is not a
  follow-up (A-20).
- **Item fields:** `id`, `customerId`, `orderId`, `type`, `channel` (always `email`), `message`,
  `status` (always `SENT`), `createdAt` (ISO 8601, UTC), `sourceEventId`, plus `suggestedAction`,
  `source`, `confidence`, `promptVersion` (non-null only for `ORDER_FAILURE_EXPLANATION`,
  advisory, never shown or used). **No title** (A-21) and **no read state** (A-20).
- **Types:** `ORDER_RECEIVED`, `ORDER_CONFIRMED`, `ORDER_CANCELLED`, `PAYMENT_REFUNDED`,
  `ORDER_FAILURE_EXPLANATION`. `message` is plain text on one line (reasons and explanations cut
  at 500 characters with `…`), not HTML-escaped: render it as text.
- **Paging and order:** `limit` 1–100 (default 20), `offset` ≥ 0; newest first by `createdAt`
  desc then `id` desc, stable for an unchanged data set; `total` is exact. Offset paging can shift
  when new notifications arrive between pages, so the web de-duplicates by `id`.
- **Filters:** `customerId`, `orderId`, `type` (one value), combined with AND (A-22).
- **Ownership:** a CUSTOMER sees only their own notifications; a `customerId` filter for another
  customer returns an empty page; another customer's notification by id answers the **same `404`**
  as an unknown id (`{"detail": "notification <id> not found"}`). An **ADMIN sees every
  notification**, so the feed and the badge always send the session's own `customerId` and discard
  any item with another `customerId`; an account with no `customerId` makes no request.
- **Errors:** `401` (any invalid or missing token, with `WWW-Authenticate: Bearer`), `403` (valid
  token without `ADMIN` or `CUSTOMER` + `customerId`), `404` (detail), `422` (unknown `type`,
  `limit`/`offset` out of range, malformed UUID in a filter or the path), `503` (database or
  authentication unavailable), `405`. Bodies are `{"detail": ...}` and are never shown (A-03). No
  request id is documented (A-02), so error states show a reference only if a response happens to
  carry one.
- **Malformed ids:** the detail checks that the path id is a UUID before sending anything; a `422`
  that still comes back is shown as the same "Notification not found" as a `404` and another
  customer's notification, so nothing reveals whether a notification exists.
- **What the web relies on, in short:** no title (A-21), no read state and no mark-as-read or
  delete (A-20, recorded in [ADR 0006](adr/0006-session-only-new-notifications.md)), a single-type
  filter applied in the browser (A-22), ADMIN tokens scoped in the browser to the session's own
  `customerId` (above), `orderId` possibly `null` (A-23).
- **No rate limiting** is documented for this API; the badge refresh (every 30 s while visible)
  stays well within normal load.

## Verified admin facts (US-07, 2026-12-04)

From `ecommerce-orders/README.md` ("Who sees what", GraphQL read path) and `docs/schema.gql`,
`ecommerce-ai/docs/observability.md` ("Usage summary"), `ecommerce-ai/docs/reference.md`,
`ecommerce-ai/docs/known-limitations.md`, the ecommerce-ai route and response model
(`src/ecommerce_ai/api/usage.py`) and `ecommerce-infra/gateway/dynamic/routes.yml`, for
[specs/007-admin-area](../specs/007-admin-area/spec.md). The admin area is **read-only**: it calls
no mutation.

- **All orders:** there is no separate admin list. The documented `orders` query **without**
  `customerId` returns every order on the platform to an `ADMIN`, newest first (the web's
  `AdminOrders` operation). `status` (`PENDING`, `CONFIRMED`, `CANCELLED`) filters on the service
  and is sent only when chosen. A customer token gets `FORBIDDEN`.
- **Paging:** `limit` and `offset`; the web asks for 20 rows (`ORDERS_PAGE_SIZE`) and the next
  offset is the number of rows received. Each page carries `totalCount` (every matching order) and
  `hasNextPage`. Offset paging can shift when orders arrive between pages, so rows are
  de-duplicated by `orderId`.
- **One order:** the existing `OrderDetail` query returns any order to an `ADMIN`; `null` (or
  `BAD_USER_INPUT` for a malformed id) means not found.
- **Usage summary:** `GET /usage/summary` on ecommerce-ai, `ADMIN` only (`403` otherwise),
  routed as `/api/ai/usage/summary` (A-28, resolved). Query: `from` and `to` (`YYYY-MM-DD`,
  **UTC days, both included**) and `groupBy`, all three always sent by the web.
- **`groupBy` values:** `day`, `model`, `kind` (`chat`, `triage`). The web sends only these and
  renders any other grouping or key it receives as plain text.
- **Range:** at most **90 days inclusive**, `from ≤ to`; otherwise `422`. The web checks both rules
  before sending (no request for a refused range) and still handles a `422` with a plain message.
- **Fields:** `from`, `to`, `groupBy`, `groups[]` (`key` plus the measures) and `totals` (the same
  measures over the whole range). Measures: `calls`, `inputTokens`, `outputTokens` (non-negative
  integers), `estimatedCostUsd`, `latencyP50Ms`, `latencyP95Ms`, `errorRate`, `fallbackRate`
  (A-29) and `guardrailBlocks`.
- **Groups and totals:** groups come in the service's key order and are never re-sorted. Totals
  are read from `totals`, never summed from the groups (percentiles cannot be summed). A model
  group's `key` is `null` when no model answered (shown as "No model answered").
- **Cost:** `estimatedCostUsd` is a **decimal string** (Pydantic `Decimal`), an estimate in US
  dollars. The web never parses or rounds it and shows it exactly as returned (`US$ 0.275142`).
- **Nullable measures:** latencies and rates are `null` without calls; `guardrailBlocks` is
  provided for `groupBy=day` only and `null` otherwise. `null` renders as a dash read "not
  available"; zero calls is a value, not missing data.
- **Errors:** `401` (central handler), `403` (no access), `422` (range refused), `503`
  (retried as a safe read, then "unavailable"). ecommerce-ai echoes `X-Request-Id`, shown as the
  error reference.

### Documented but not built

| Endpoint                                                                    | Why not                                                         |
| --------------------------------------------------------------------------- | --------------------------------------------------------------- |
| Identity `GET /users`, `GET /users/{id}`, `GET /audit`                      | Read-only follow-up stories                                     |
| Identity `POST /users`, `PATCH /users/{id}/status`, `PUT /users/{id}/roles` | Mutating (user creation, status and role changes): out of scope |
| Orders `POST /orders/:id/confirm`, `POST /orders/:id/cancel`                | Mutating: out of scope                                          |
| Notifications feed for an order                                             | Customer-scoped (US-05): the admin area does not show it        |

## Decisions recorded elsewhere

- Roles and `customerId` for the session come from `GET /api/identity/users/me` (server-verified),
  not from decoding the token in the browser, which cannot verify the signature because the
  gateway does not expose the JWKS. A token issued before a role change keeps its old roles until
  it expires, so services may still answer `403` while `/users/me` already shows the new role. See
  [ADR 0001](adr/0001-access-token-in-memory-and-session-handling.md).

## Resolved

- **A-28 Usage summary route**, resolved by the ecommerce-infra PR #30
  (`chore(gateway): route the AI usage summary`, merged 2026-12-04): the router `ai-usage` routes
  ``Path(`/api/ai/usage/summary`)`` to ecommerce-ai `/usage/summary` with the buffered chain
  `[rate-limit-ai, api, strip-ai]`; ecommerce-ai enforces `ADMIN` itself. Checked on the real stack
  the same day: through `:8090` the page's cost matched a direct read digit for digit (SC-002).
  `aiUsagePaths.summary` and `getUsageSummary` call it like every other route; nothing changed in
  the web.

- **A-01 Approval decision route**, resolved by the ecommerce-infra PR #27
  (`chore(gateway): route the assistant approval decision`, found merged on 2026-12-04): the router
  `ai-chat-decision` routes `POST /api/ai/chat/conversations/{id}/approvals/{approvalId}`
  (``PathRegexp(`^/api/ai/chat/conversations/[^/]+/approvals/[^/]+$`)``, middlewares
  `[rate-limit-ai, api-stream, strip-ai]`, since it answers with SSE). `assistantPaths.approval`
  and `decideApproval` call it through the gateway like every other call; nothing changed in the
  web.

- **A-04 Product price and currency**, resolved by ecommerce-inventory US-05 Product price
  (2026-12-01, ADR 0008): `GET /products` and `GET /products/{id}` carry
  `"price": {"amount": 19.99, "currency": "EUR"}` (amount `> 0`, two decimals, ISO 4217 currency,
  always `EUR` today) or `"price": null` when the product has no price; the field is always present.
  The web reads it through one adapter, `priceOf` in `shared/api/services/inventory.ts`, which
  turns a missing, non-positive or unsupported price into `null` ("Price unavailable", blocks
  checkout); it never invents a price. The cart keeps the price seen at the last add or stock
  check, shows an estimate labelled as one, and sends that price as `items[].unitPrice`. Orders
  still does not check it (A-13 stays open). See
  [contracts/inventory-price.md](../specs/003-cart-checkout/contracts/inventory-price.md).

- **Refresh flow (`TODO(REFRESH_FLOW)`)**, resolved by US-01 (2026-11-30): the refresh token is
  kept in memory with the access token and used once, single-flight, about a minute before the
  access token expires (`POST /api/identity/auth/refresh`, never retried); a refused renewal or an
  expired token ends the session through the central handler. Sign-out revokes the refresh token
  with `POST /api/identity/auth/logout`. See the US-01 amendment in
  [ADR 0001](adr/0001-access-token-in-memory-and-session-handling.md).
