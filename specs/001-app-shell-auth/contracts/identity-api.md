# Contract: Identity endpoints consumed by US-01

Source of truth: `ecommerce-identity/README.md` (read 2026-11-30) and
`ecommerce-infra/gateway/dynamic/routes.yml`. Paths are written as the client sends them,
relative to `API_BASE_URL` (`/api`); the gateway strips `/api/identity`. Nothing here is invented;
the two items that cannot be verified are listed at the end and go into `docs/api-assumptions.md`.

All functions live in `src/shared/api/services/identity.ts`, validate every 2xx body with zod
(`.strict()` is **not** used: extra fields are ignored, missing or mistyped fields are an
`INVALID_RESPONSE` error), and are called only from `src/shared/api/auth/` (research R1).

## `POST /identity/auth/login`

|                    |                                                                                                                       |
| ------------------ | --------------------------------------------------------------------------------------------------------------------- |
| Client function    | `login(body, signal)`                                                                                                 |
| Auth mode          | `'none'` (no bearer; `401` returned to the caller, never the central handler)                                         |
| Retry              | never                                                                                                                 |
| Gateway rate limit | `rate-limit-auth` (10/min, burst 5) + Identity 10/min per IP and per email                                            |
| Request            | `{ "email": string, "password": string }` — exactly these keys                                                        |
| `200`              | `{ accessToken: string (non-empty), refreshToken: string (non-empty), tokenType: "Bearer", expiresIn: number (> 0) }` |
| `400`              | malformed input → sign-in shows the credential message                                                                |
| `401`              | `invalid credentials` (unknown email, wrong password, not `ACTIVE`) → credential message                              |
| `429`              | rate limited → "Too many attempts…"                                                                                   |
| `5xx`              | database down → "Something went wrong on our side…"                                                                   |

## `POST /identity/auth/register`

|                 |                                                                                                                                                                               |
| --------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Client function | `register(body, signal)`                                                                                                                                                      |
| Auth mode       | `'none'`                                                                                                                                                                      |
| Retry           | never                                                                                                                                                                         |
| Request         | `{ "email": string, "name": string, "password": string }` — exactly these keys                                                                                                |
| `201`           | `{ id: string, customerId: string, email: string, name: string, roles: string[], createdAt: string }` (validated, then discarded: the session comes from the follow-up login) |
| `400`           | invalid input → "Check the details and try again."                                                                                                                            |
| `409`           | `email already registered` → "An account may already exist…" with "Sign in"                                                                                                   |
| `429`           | rate limited                                                                                                                                                                  |

## `GET /identity/users/me`

|                 |                                                                                                                                                                                  |
| --------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Client function | `getMe({ bearer } \| 'session', signal)`                                                                                                                                         |
| Auth mode       | `{ bearer }` during sign-in (before the session exists); `'session'` reserved for later stories                                                                                  |
| Retry           | safe read: client's bounded retry on network/timeout/502–504                                                                                                                     |
| `200`           | `{ id: string, customerId?: string, email: string, name: string, roles: string[], status: string, createdAt: string }` — `customerId` absent for users who never held `CUSTOMER` |
| `401`           | invalid/expired token or user disabled since login → during sign-in: no session, "Something went wrong on our side…"                                                             |
| `403`           | none of `CUSTOMER`, `ADMIN` (only possible with unknown roles) → no session, same message                                                                                        |

## `POST /identity/auth/refresh`

|                                                          |                                                                                                                    |
| -------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------ |
| Client function                                          | `refresh(refreshToken, signal)`                                                                                    |
| Auth mode                                                | `'none'`                                                                                                           |
| Retry                                                    | **never** (Identity revokes the whole session on reuse); single-flight in `sessionClock`                           |
| Gateway rate limit                                       | `rate-limit-auth` + Identity 30/min per IP                                                                         |
| Request                                                  | `{ "refreshToken": string }` (non-empty, ≤ 512 chars)                                                              |
| `200`                                                    | same shape as login                                                                                                |
| `401`                                                    | `invalid refresh token` (expired, reused, revoked, user not `ACTIVE`, 30-day limit) → `endSession('unauthorized')` |
| `400` / `429` / `5xx` / network / timeout / invalid body | session continues until `expiresAt`, then `endSession('expired')`                                                  |

## `POST /identity/auth/logout`

|                       |                                                               |
| --------------------- | ------------------------------------------------------------- |
| Client function       | `logout(refreshToken)`                                        |
| Auth mode             | `'none'`; not linked to the session abort signal; 5 s timeout |
| Retry                 | never; fire-and-forget after local sign-out                   |
| Request               | `{ "refreshToken": string }`                                  |
| `204`                 | always for a well-formed body (no schema)                     |
| `400` / `429` / `5xx` | logged at `warn` with status only; nothing shown              |

## Errors

Error bodies are never read for copy (principle V); only the HTTP status, normalised by
`errorFromResponse` into `ApiError.messageKey`. `X-Request-Id` is shown in error states when
present (A-02).

## Unverifiable items (→ `docs/api-assumptions.md`)

| Id   | Assumption                                                                                                                                                 | Question                                                        |
| ---- | ---------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------- |
| A-10 | `expiresIn` is in **seconds** and equals `JWT_ACCESS_TTL_SECONDS` (the README gives `iat + JWT_ACCESS_TTL_SECONDS` for `exp` but no unit for `expiresIn`). | Confirm the unit of `expiresIn` in the README.                  |
| A-11 | `POST /identity/auth/logout` is reached through the generic `identity` router (no gateway `rate-limit-auth`), so only Identity's 30/min limit applies.     | Is that intended, or should logout join `identity-auth-strict`? |
