# Contract: admin reads (consumed APIs)

Every call goes through `shared/api` (bearer token, timeout, abort signal, zod) under `/api` on the
same origin. All of them are **reads**: no mutation is called anywhere in the admin area (FR-006).

## 1. All orders: GraphQL `AdminOrders`

`POST /api/graphql` (safe read, bounded retries)

```graphql
query AdminOrders($status: OrderStatus, $limit: Int!, $offset: Int!) {
  orders(status: $status, limit: $limit, offset: $offset) {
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

- `customerId` is **not** sent. For an `ADMIN`, the documented behaviour is every order, newest
  first.
- `status` is sent only when a filter is chosen (`PENDING`, `CONFIRMED`, `CANCELLED`).
- `limit` is 20, and `offset` is the number of rows received so far.
- Errors: `FORBIDDEN` → 403 / `forbidden`. `UNAUTHENTICATED` → the central 401 handler.
  `SERVICE_UNAVAILABLE` → `unavailable`.

Function: `listAllOrders({ status?, offset, limit? }, { signal }) → OrdersPage`.

## 2. One order: GraphQL `OrderDetail` (existing)

`getOrderDetail(orderId, { signal }) → OrderDetail | null`. It is unchanged. For an `ADMIN` it
returns any order. `null` or `BAD_USER_INPUT` means not found. A non-UUID id is not found without a
request.

## 3. Usage summary: `GET /api/ai/usage/summary`

Routed by the gateway once `chore/gateway-ai-usage-route` is merged in ecommerce-infra (A-28,
research R1). Headers: `Authorization: Bearer …`, `Accept: application/json` and a fresh
`X-Request-Id`.

| Query     | Sent                                 |
| --------- | ------------------------------------ |
| `from`    | always (`YYYY-MM-DD`, UTC, included) |
| `to`      | always (`YYYY-MM-DD`, UTC, included) |
| `groupBy` | always (`day`, `model` or `kind`)    |

The page always sends all three, so the result never depends on the service's own "today".

**200** (example, `groupBy=model`):

```json
{
  "from": "2026-11-28",
  "to": "2026-12-04",
  "groupBy": "model",
  "groups": [
    {
      "key": "claude-sonnet-fake",
      "calls": 42,
      "inputTokens": 51234,
      "outputTokens": 8120,
      "estimatedCostUsd": "0.275142",
      "latencyP50Ms": 910,
      "latencyP95Ms": 2480,
      "errorRate": 0.0238,
      "fallbackRate": 0.0,
      "guardrailBlocks": null
    },
    {
      "key": null,
      "calls": 3,
      "inputTokens": 0,
      "outputTokens": 0,
      "estimatedCostUsd": "0.000000",
      "latencyP50Ms": null,
      "latencyP95Ms": null,
      "errorRate": 0.0,
      "fallbackRate": 1.0,
      "guardrailBlocks": null
    }
  ],
  "totals": {
    "calls": 45,
    "inputTokens": 51234,
    "outputTokens": 8120,
    "estimatedCostUsd": "0.275142",
    "latencyP50Ms": 910,
    "latencyP95Ms": 2480,
    "errorRate": 0.0222,
    "fallbackRate": 0.0667,
    "guardrailBlocks": null
  }
}
```

(Model ids in fixtures are obviously fake.)

| Answer                | `ApiError`                       | Page                                                                 |
| --------------------- | -------------------------------- | -------------------------------------------------------------------- |
| `401`                 | `unauthorized` → central handler | Session handling, never the no-access state                          |
| `403`                 | `forbidden`                      | "You do not have access" (no data)                                   |
| `422`                 | `badRequest`                     | "This date range can't be shown. Choose a range of 90 days or less." |
| `503` (after retries) | `unavailable`                    | Error state "try again shortly", Retry, reference id                 |
| Invalid body          | `invalidResponse`                | Error state, Retry, reference id                                     |

Function: `getUsageSummary({ from, to, groupBy }, { signal }) → UsageSummary` in
`shared/api/services/aiUsage.ts`, with `AI_USAGE_QUERY_ROOT = ['ai-usage']`.

## 4. Documented but not used

| Endpoint                                                                    | Why not                     |
| --------------------------------------------------------------------------- | --------------------------- |
| Identity `GET /users`, `GET /users/{id}`, `GET /audit`                      | Read-only follow-up stories |
| Identity `POST /users`, `PATCH /users/{id}/status`, `PUT /users/{id}/roles` | Mutating: out of scope      |
| Orders `POST /orders/:id/confirm`, `POST /orders/:id/cancel`                | Mutating: out of scope      |
| Notifications feed for an order                                             | Customer-scoped (FR-016)    |

These are recorded in `docs/api-assumptions.md` (FR-051).

## 5. Contract tests

- `orders.contract.test.ts`: an `AdminOrders` fixture across all three statuses plus an unknown
  status parses. The variables never contain `customerId`.
- `aiUsage.contract.test.ts`: the observability doc's fields for each `groupBy`. `key: null`.
  `null` latencies, rates and blocks. The cost string keeps its digits (`"0.275142"`,
  `"12.000000"`). A numeric cost, a rate outside `[0, 1]`, a missing `totals` and a negative count
  are each rejected.

## 6. MSW handlers (`src/shared/test/handlers/admin.ts`)

- `adminOrdersHandlers`: `allStatuses`, `paged(n)`, `cancelledOnly`, `empty`, `forbidden`,
  `unavailable`, `invalid` and `unknownStatus`. They record variables for assertions.
- `usageHandlers`: `byDay(7)`, `byModel`, `byKind`, `noUsage`, `forbidden`, `rangeRefused` (422),
  `unavailable` (503 with `X-Request-Id`), `invalid` and `unauthorized`. They record the query
  string.
- Orders detail handlers are reused from `handlers/orders.ts`. Customers and models in fixtures
  are fake.

## 7. Cross-repo change (ecommerce-infra, separate PR)

`gateway/dynamic/routes.yml`:

```yaml
# US-07 admin usage summary: a plain JSON GET; ecommerce-ai enforces ADMIN itself.
ai-usage:
  entryPoints: [web]
  rule: Path(`/api/ai/usage/summary`)
  middlewares: [rate-limit-ai, api, strip-ai]
  service: ai
```

The header comment of `routes.yml` gains the line `/api/ai/usage/summary -> ai:8002/usage/summary`.
Use the existing routers' `entryPoints` and field order when writing it.
