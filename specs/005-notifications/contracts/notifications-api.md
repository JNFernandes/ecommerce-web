# Contract: Notifications read API consumed by US-05

Source: `ecommerce-notifications/README.md` (HTTP API, Authentication and access, Response
fields, Errors), `ecommerce-infra/docs/events.md` (Notifications read API) and
`ecommerce-infra/gateway/dynamic/routes.yml`, read 2026-12-02 and recorded in
`docs/api-assumptions.md` ("Verified Notifications feed facts (US-05)", A-20 to A-23). Extends
[specs/004-my-orders/contracts/notifications-api.md](../../004-my-orders/contracts/notifications-api.md);
everything there still holds.

## Functions (`shared/api/services/notifications.ts`)

| Function                                 | Request                                                                 | Status   |
| ---------------------------------------- | ----------------------------------------------------------------------- | -------- |
| `listNotifications(filters, { signal })` | `GET /api/notifications?customerId&orderId&type&limit&offset` (encoded) | existing |
| `getNotification(id, { signal })`        | `GET /api/notifications/{encodeURIComponent(id)}`                       | **new**  |

Both: `auth: 'session'`, safe reads (bounded client retries on network, timeout, 502/503/504),
`DEFAULT_TIMEOUT_MS`, abortable, zod-validated with `notificationItemSchema` /
`notificationsPageSchema`. No other method or path is called (the API answers `405` to anything
but `GET`).

```ts
getNotification(id: string, options?: { signal?: AbortSignal }): Promise<NotificationItem>
```

## Requests this story sends

| Use               | Query                                         | When                                                            |
| ----------------- | --------------------------------------------- | --------------------------------------------------------------- |
| Head (badge+feed) | `customerId={own}&limit=20&offset=0`          | signed in with `customerId`; every 30 s while visible; on focus |
| Feed, more        | `customerId={own}&limit=20&offset={received}` | "Load more"                                                     |
| Detail            | path id (UUID-checked first)                  | opening `/notifications/:id`                                    |

Never sent: `type` (the filter is applied in the browser, A-22), a request without `customerId`,
any request while signed out, without a customer profile or while the tab is hidden.

## Answers

| Answer                                | Head / badge                                                         | Feed                                                 | Detail                            |
| ------------------------------------- | -------------------------------------------------------------------- | ---------------------------------------------------- | --------------------------------- |
| `200` valid                           | count new (own only)                                                 | rows (own only, de-duplicated)                       | item if own, else not found       |
| `401`                                 | central `handleUnauthorized` only; badge disappears with the session | same                                                 | same                              |
| `403`                                 | badge hidden                                                         | "You don't have access to notifications." (no Retry) | same, no Retry                    |
| `404`                                 | —                                                                    | —                                                    | "Notification not found"          |
| `422`                                 | badge hidden, logged                                                 | error state                                          | "Notification not found"          |
| `5xx`, timeout, network, invalid body | badge hidden                                                         | error state + Retry (+ reference)                    | error state + Retry (+ reference) |

Every failure logs `logger.warn('notifications read failed', { read, status, code })` — no id,
customer id or text. Error bodies (`{"detail": …}`) are never shown (A-03). A request reference
appears only when the response carries `X-Request-Id` (none documented, A-02).

## Contract test (`notifications.contract.test.ts`, extended)

- `getNotification` encodes the id in the path and sends the bearer token.
- Parses an item and strips every advisory and delivery field (as the list does).
- `404` → `ApiError` `notFound`; `422` → `badRequest`; `403` → `forbidden`; `401` → central
  handler; `503` after the bounded retries; timeout; invalid body → `invalidResponse`.
- `listNotifications` sends `limit` and `offset` for a later page.

## MSW handlers (`shared/test/handlers/notifications.ts`, extended)

- `feed(fixtures)`: stateful; honours `customerId`, `limit`, `offset`; newest first as given;
  `push(item)` adds an arrival at the top; records requests.
- `one(fixtures)`: `GET /api/notifications/:id` → the fixture, `404 {"detail": …}` for unknown
  ids, the foreign fixture as-is (ADMIN scenario), `failure(status)`, `timeout`, `invalidBody`.
- `everyType()`: one fixture per documented type plus `SOMETHING_NEW`, plus a markup message
  (`<b>card</b> declined <script>x</script>`) and a 500-character message.

All values obviously fake; ids are fake UUIDs (`00000000-0000-4000-8000-0000000000NN`).
