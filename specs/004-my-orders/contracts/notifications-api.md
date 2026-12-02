# Contract: Notifications list consumed by US-04

Source: `ecommerce-notifications/README.md` ("GET /notifications", "Who sees what", the
`ORDER_FAILURE_EXPLANATION` fields) and `docs/adr/0005-show-ai-order-failure-explanations.md`,
read 2026-12-02 and recorded in `docs/api-assumptions.md`.

## `listNotifications` (`shared/api/services/notifications.ts`)

`GET /api/notifications?customerId={uuid}&orderId={uuid}&limit=20` — each value URL-encoded with
`URLSearchParams`; `auth: 'session'`; GET is a safe read; default client timeout; abortable.

```ts
listNotifications(
  filters: { customerId?: string; orderId?: string; type?: string; limit?: number; offset?: number },
  options?: { signal?: AbortSignal },
): Promise<NotificationsPage>
```

## Response schema (zod)

```text
{ items: NotificationItem[], total: int ≥ 0, limit: int, offset: int }
NotificationItem = { id: string, customerId: string, orderId: string | null,
                     type: string (free text), message: string, createdAt: string }
```

Every other documented field (`channel`, `status`, `sourceEventId`, `suggestedAction`, `source`,
`confidence`, `promptVersion`) is allowed in the body and **stripped** by the schema, so nothing
downstream can show or act on them (FR-017). An unknown `type` is kept and ignored by US-04.

## Use in US-04

- Only for a `CANCELLED` order; filtered client-side again to the session's `customerId` and the
  order's `orderId` (ADMIN tokens see every notification).
- `ORDER_FAILURE_EXPLANATION.message`: plain text, at most 500 characters, **not HTML-escaped** →
  rendered as a React text node only, wrapped with `break-words` (no horizontal scroll at 360 px).
- `PAYMENT_REFUNDED.createdAt`: the "Payment refunded" timeline step. Its `message` is not shown.

| Answer                                                     | Web                                                                                            |
| ---------------------------------------------------------- | ---------------------------------------------------------------------------------------------- |
| `200` valid                                                | derive explanation and refund (data-model "OrderNotice")                                       |
| `401`                                                      | central `handleUnauthorized`                                                                   |
| `403`, `422`, `503`, `5xx`, timeout, network, invalid body | neutral cancellation message; no error state (FR-015); `logger.warn` with status and code only |

## MSW handlers (`shared/test/handlers/notifications.ts`, new)

Scenarios as factories that record requests (like `handlers/orders.ts`): `withExplanation`,
`withTwoExplanations` (newest first), `withRefund`, `reasonOnly` (no matching items),
`foreignCustomer` (items for another customer), `markupMessage` (`<b>card</b> declined`),
`explanationAfter(n)` (empty for the first n reads), `failure(status)`, `timeout`, `invalidBody`.
All values obviously fake.
