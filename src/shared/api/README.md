# src/shared/api

The HTTP client and one typed module per service. Every request in the app goes through here.

- Adds `Authorization: Bearer <token>` from the in-memory session, a timeout and an `AbortSignal`.
- Handles `401` once, centrally; normalises every failure into `ApiError`.
- Retries safe reads with exponential backoff; never retries mutations.
- Validates responses with zod; an invalid response is an error.
- Each service function maps to exactly one documented endpoint. Unverified details live in
  `docs/api-assumptions.md`.

Notes per module:

- `sse.ts` (`streamSse`): fetch-based SSE over POST with the token in the header (never
  `EventSource`), an open timeout and an idle timeout; `onOpen({ requestId })` is called once the
  response is validated as `text/event-stream`, with its `X-Request-Id` (the reference of later
  stream failures).
- `services/assistant.ts` (US-06): `createConversation` (`POST`, `{}`, never retried),
  `getConversation` (a safe read with bounded retries; `404 NOT_FOUND` for an unknown or
  another person's id), `sendMessage` and `decideApproval` (streams, never retried; the decision
  body is `{ decision }` only and ids are encoded in the path). A known event with invalid data is
  skipped and logged by name only; unknown events are ignored. The terminal `error` event
  `TOOL_FAILED` is delivered and then hands the session to `handleUnauthorized()` (A-26).
- `services/orders.ts` and `services/notifications.ts` export `ORDERS_QUERY_ROOT` and
  `NOTIFICATIONS_QUERY_ROOT`, the roots of those features' query keys, so another feature (the
  assistant) can invalidate them without importing the feature.

**Allowed imports:** `src/shared/lib`, `src/shared/store`.
