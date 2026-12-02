# Contract: Orders API as consumed by US-03

Sources: `ecommerce-orders/README.md` (Endpoints, Authentication, GraphQL),
`ecommerce-orders/docs/us-01-place-order.md`, `ecommerce-orders/docs/schema.gql`, and
`ecommerce-infra/README.md` (gateway routes, CORS, middlewares). The verified facts and open
questions are in [docs/api-assumptions.md](../../../docs/api-assumptions.md).

## `placeOrder`: `POST /api/orders`

```ts
placeOrder(
  items: readonly { productId: string; quantity: number; unitPrice: number }[],
  options: { signal?: AbortSignal; timeoutMs?: number },
): Promise<{ orderId: string }>
```

- Auth `'session'` (`Authorization: Bearer <token>`); a `401` goes to `handleUnauthorized`
  (client). Headers are only `Authorization` and `Content-Type: application/json`. There is no
  idempotency key (A-05) and no request id header (A-02).
- Body, exactly: `{ "items": [{ "productId": "SKU-001", "quantity": 2, "unitPrice": 19.99 }] }`.
  It never contains `customerId`, an address, payment or currency.
- `timeoutMs: 20_000`. **Never retried** (not a safe read; the mutation sets `retry: 0`).

| Answer                                           | Result                                              |
| ------------------------------------------------ | --------------------------------------------------- |
| `201 { "orderId": uuid }`                        | resolves `{ orderId }`                              |
| `201` with any other body                        | `ApiError` `invalidResponse` → `unconfirmed`        |
| `400` `{ statusCode, message: string[], error }` | `badRequest` → `rejected` (body ignored, A-14)      |
| `401`                                            | central handler; the promise rejects `unauthorized` |
| `403`                                            | `forbidden` → `notAllowed`                          |
| `404` `{ …, "message": "Customer not found" }`   | `notFound` → `accountNotReady` (A-15)               |
| `413` (gateway)                                  | `tooLarge` → `rejected`                             |
| `429` (gateway, A-08)                            | `rateLimited` → `busy`                              |
| `502`/`503`/`504`                                | `unavailable`                                       |
| other `5xx`                                      | `server`                                            |
| no response / timeout / abort                    | `network`/`timeout`/`aborted` → `unconfirmed`       |

Fixtures (MSW and contract test) use the README example and a fake UUID:
`{ "orderId": "7c9e6679-7425-40de-944b-e07fc1f90ae7" }`.

## `getOrder`: GraphQL `order(orderId)` at `POST /api/graphql`

```graphql
query PlacedOrder($orderId: ID!) {
  order(orderId: $orderId) {
    orderId
    status
    totalAmount
    placedAt
  }
}
```

```ts
getOrder(orderId: string, options: { signal?: AbortSignal }): Promise<PlacedOrder | null>
```

- Through `graphqlQuery` (variables only, safe read, retried by the client's safe-read policy).
- `{ "data": { "order": null } }` with no `errors` means not projected yet, or not this
  customer's order (indistinguishable by design). It resolves `null`.
- `errors`: `UNAUTHENTICATED` → central handler; `BAD_USER_INPUT` (malformed id) → the screen
  shows not found (the screen also validates the UUID first); `FORBIDDEN`, `SERVICE_UNAVAILABLE`
  and others → the error state.
- `status` is any string (unknown → neutral badge); `totalAmount` is `Float` and nullable, never
  recomputed.

## Query root

`ORDERS_QUERY_ROOT = ['orders'] as const` is exported next to these functions. It is
invalidated after a successful `placeOrder`.

## Contract test (`src/shared/api/services/orders.contract.test.ts`)

1. `should_send_only_the_documented_items_when_placing_an_order`: path `/api/orders`, method
   `POST`, JSON body deep-equals the README shape, no `customerId` key, `Authorization` present,
   no other custom header.
2. `should_accept_the_documented_created_response`: the README `201` body parses.
3. `should_reject_a_created_response_without_an_order_id`: `invalidResponse`.
4. `should_parse_the_documented_order_query_result`: the README `order` example (with
   `status: PENDING`) and `null`.
5. `should_keep_an_unknown_status_as_text`: `status: "ON_HOLD"` parses.
