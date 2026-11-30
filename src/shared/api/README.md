# src/shared/api

The HTTP client and one typed module per service. Every request in the app goes through here.

- Adds `Authorization: Bearer <token>` from the in-memory session, a timeout and an `AbortSignal`.
- Handles `401` once, centrally; normalises every failure into `ApiError`.
- Retries safe reads with exponential backoff; never retries mutations.
- Validates responses with zod; an invalid response is an error.
- Each service function maps to exactly one documented endpoint. Unverified details live in
  `docs/api-assumptions.md`.

**Allowed imports:** `src/shared/lib`, `src/shared/store`.
