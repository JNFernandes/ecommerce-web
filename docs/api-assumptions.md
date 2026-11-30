# API assumptions

Everything this app relies on that cannot be verified in a service README, `ecommerce-infra`
docs or `ecommerce-ai/docs/chat-contract.md` (constitution principle V). Code that depends on an
entry is isolated behind `src/shared/api`. Each entry names the question that resolves it; when
it is answered, update the code and move the entry to **Resolved**.

Sources read for this list (2026-11-30): `ecommerce-identity/README.md`,
`ecommerce-orders/README.md`, `ecommerce-inventory/README.md`,
`ecommerce-notifications/README.md`, `ecommerce-infra/README.md`,
`ecommerce-infra/gateway/dynamic/routes.yml`, `ecommerce-infra/docs/events.md`,
`ecommerce-ai/docs/chat-contract.md`, `ecommerce-ai/docs/reference.md`.

## Open

| Id   | Assumption                                                                                                                                                                                                                                                                                                                                                                 | Where it is used                                 | Question to resolve                                                                                         | Owner                                 |
| ---- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------ | ----------------------------------------------------------------------------------------------------------- | ------------------------------------- |
| A-01 | The approval decision route `POST /api/ai/chat/conversations/{id}/approvals/{approvalId}` will be routed by the gateway exactly as in the chat contract. Today `gateway/dynamic/routes.yml` only allows `/api/ai/chat/conversations[/{id}]` and `/messages`, so the call answers `404` through `:8090` (the ecommerce-ai README says the demo calls the service directly). | `assistantPaths.approval`, `decideApproval`      | When will the gateway route the decision endpoint (with the `api-stream` chain, since it answers with SSE)? | ecommerce-infra                       |
| A-02 | Only ecommerce-ai documents `X-Request-Id` (accepted on the request, echoed on the response). The client sends one on assistant calls only, and reads `X-Request-Id` from any response so error states can show it.                                                                                                                                                        | `buildHeaders`, `errorFromResponse`, `streamSse` | Will the gateway or the other services generate or propagate a request id header? If so, which name?        | ecommerce-infra                       |
| A-03 | Error bodies differ per service (Identity: `{statusCode, message, error}`; Notifications: `{detail}`; Inventory: RFC 9457 problem details; AI: `{code, message}`; Orders REST: not documented). The client uses only the HTTP status, plus AI's documented `code`, and never shows a body.                                                                                 | `errorFromResponse`                              | What is the error body of Orders' REST endpoints (`400`, `404`, `409`)? Is a common error shape planned?    | ecommerce-orders                      |
| A-04 | `POST /orders` takes `items[].unitPrice` from the client, but Inventory products expose no price (`id`, `name`, `availableQuantity` only).                                                                                                                                                                                                                                 | Future checkout story                            | Where does the storefront get a product's price? Does Orders validate or recompute it?                      | ecommerce-inventory, ecommerce-orders |
| A-05 | No idempotency key is documented for `POST /orders`, so double submission is prevented only by disabling the trigger while the request is in flight (principle IV).                                                                                                                                                                                                        | Future checkout story                            | Will Orders accept an idempotency key header?                                                               | ecommerce-orders                      |
| A-06 | Order amounts carry no documented currency (`totalAmount` only; the assistant's approval summary has `currency: null` unless Orders reports one). The single currency formatter needs a currency.                                                                                                                                                                          | Future money formatter                           | Which currency do Orders amounts use, and will it be part of the API?                                       | ecommerce-orders                      |
| A-07 | The response body of `POST /orders/{orderId}/cancel` (`200`) is not documented; the client will treat it as having no usable body and refetch the order.                                                                                                                                                                                                                   | Future order stories                             | What does a successful cancel return?                                                                       | ecommerce-orders                      |
| A-08 | Gateway rate-limit `429` responses (Traefik) document no body and no `Retry-After`; the client shows a generic "try again shortly" unless `Retry-After` is present.                                                                                                                                                                                                        | `errorFromResponse`                              | Does the gateway send `Retry-After` on its `429`s?                                                          | ecommerce-infra                       |
| A-09 | Products have no image field (`TODO(IMAGES)` in the constitution), so `ProductPlate` renders a placeholder.                                                                                                                                                                                                                                                                | `ProductPlate`                                   | Will Inventory document an image field?                                                                     | ecommerce-inventory                   |

## Decisions recorded elsewhere

- Roles and `customerId` for the session come from `GET /api/identity/users/me` (server-verified),
  not from decoding the token in the browser, which cannot verify the signature because the
  gateway does not expose the JWKS. A token issued before a role change keeps its old roles until
  it expires, so services may still answer `403` while `/users/me` already shows the new role. See
  [ADR 0001](adr/0001-access-token-in-memory-and-session-handling.md).
- `POST /auth/refresh` is documented by Identity, but using it is deferred to the sign-in story
  (`TODO(REFRESH_FLOW)`); until then a `401` ends the session. See ADR 0001.

## Resolved

None yet.
