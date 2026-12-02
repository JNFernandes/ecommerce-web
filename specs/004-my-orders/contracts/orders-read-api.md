# Contract: Orders read model (GraphQL) consumed by US-04

Source: `ecommerce-orders/README.md` (GraphQL read path, Who sees what), `docs/schema.gql`,
`docs/read-model.md`, read 2026-12-02 and recorded in `docs/api-assumptions.md`. Transport:
`POST /api/graphql` through `graphqlQuery` (bearer token, safe read, `errors` checked first). Ids
and filters travel only as **variables** (constitution II).

## `MyOrders`: the list (`listMyOrders`)

```graphql
query MyOrders($customerId: ID, $status: OrderStatus, $limit: Int!, $offset: Int!) {
  orders(customerId: $customerId, status: $status, limit: $limit, offset: $offset) {
    items {
      orderId
      customerId
      status
      placedAt
      totalAmount
      items {
        quantity
      }
    }
    totalCount
    hasNextPage
  }
}
```

- `customerId`: always the session's own; `status`: omitted for All; `limit`: 20; `offset`: R2.
- zod: `items[].status` free text; `placedAt`, `totalAmount`, `items` nullable; `totalCount` int
  ≥ 0; `hasNextPage` boolean. Any other shape → `invalidResponse` (error state).

## `PendingOrders`: the pending watch (`listPendingOrderIds`)

```graphql
query PendingOrders($customerId: ID, $limit: Int!) {
  orders(customerId: $customerId, status: PENDING, limit: $limit, offset: 0) {
    items {
      orderId
      customerId
      status
    }
    hasNextPage
  }
}
```

`limit: 100` (the documented maximum). Only used while a visible row is PENDING (research R3).

## `OrderDetail`: one order (`getOrderDetail`)

```graphql
query OrderDetail($orderId: ID!) {
  order(orderId: $orderId) {
    orderId
    customerId
    status
    placedAt
    confirmedAt
    cancelledAt
    cancellationReason
    totalAmount
    items {
      productId
      quantity
      unitPrice
      subtotal
    }
  }
}
```

The existing `getOrder`/`PLACED_ORDER_QUERY` of US-03 is left unchanged (the placed screen keeps
its smaller query).

## Answers and how the web treats them

| Answer                                                 | Web                                                                   |
| ------------------------------------------------------ | --------------------------------------------------------------------- |
| `data.order` = order with own `customerId`             | success                                                               |
| `data.order` = order with another `customerId` (ADMIN) | **not found** (same screen as `null`)                                 |
| `data.order: null`                                     | not found (unknown, another customer's, or not yet projected) + Retry |
| `BAD_USER_INPUT` ("orderId must be a UUID")            | not found (also prevented by the UUID check)                          |
| `UNAUTHENTICATED`                                      | central `handleUnauthorized` only                                     |
| `FORBIDDEN`                                            | "This account can't view orders", no Retry                            |
| `GRAPHQL_VALIDATION_FAILED`                            | error state (a bug: the web only sends valid enums)                   |
| `SERVICE_UNAVAILABLE`, `5xx`, timeout, network         | error state with Retry (+ request id when present)                    |
| body not matching the schema                           | error state (`invalidResponse`), logged without content               |
| list item with another `customerId`                    | dropped from the rows                                                 |
| unknown `status` value                                 | neutral "Unknown" badge, not pending                                  |

## Contract test (`shared/api/services/orders.contract.test.ts`, extended)

Fixtures mirroring the README examples (fake UUIDs, fake amounts): a page with PENDING,
CONFIRMED and CANCELLED orders; an order with `placedAt/items/totalAmount = null`; `""` and
`"payment failed: card declined"` reasons; an unknown status; each error code above. Each
function is checked to send variables only (the document contains no id).
