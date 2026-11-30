# 0001. Access token in memory and session handling

- Status: Accepted
- Date: 2026-11-30

## Context

ecommerce-identity issues RS256 access tokens (15 minutes by default) and opaque, single-use
refresh tokens; presenting a used refresh token revokes the whole session family. Every other
service verifies the access token itself. The constitution (principle II) forbids keeping the token
anywhere script-readable beyond memory, in the URL or in logs, and requires one central place that
handles `401`.

The browser cannot verify the token's signature: the gateway does not expose the JWKS, and
Identity documents verification for services, not clients. Identity's `GET /users/me` returns the
caller's `id`, `roles` and `customerId` after verifying the token on the server.

## Decision

- The access token lives only in a module-level store in `src/shared/store/session.ts`. It is never
  written to `localStorage`, `sessionStorage`, cookies, the URL or logs (lint forbids browser
  storage). A page reload ends the session.
- Only `shared/api` reads the token, through `getAccessToken()`, to add
  `Authorization: Bearer <token>`. Components use `useSession()`, which exposes the profile and
  never the token.
- The session profile (user id, roles, customer id) comes from `GET /api/identity/users/me` after
  sign-in, not from decoding the token in the browser.
- A single handler in `shared/api/unauthorized.ts` reacts to every `401` (REST, GraphQL
  `UNAUTHENTICATED`, and the chat stream). It acts only when a session was active, so concurrent
  `401`s clear the session exactly once, and a `401` for wrong credentials is left to the sign-in
  form. It navigates to `/sign-in?returnTo=<path>`, where the path is validated as same-app and
  relative (`safeReturnPath`); anything else returns home, so there is no open redirect.
- **Refresh is deferred** (`TODO(REFRESH_FLOW)`). Identity documents `POST /auth/refresh`, but the
  bootstrap keeps no refresh token: an expired access token means signing in again. The sign-in
  story will decide whether to keep the refresh token in memory and refresh once, single-flight,
  on the first `401`, never retrying a refresh (a retried refresh is treated as theft by Identity).

## Consequences

- No token survives a reload or a new tab; sessions are short (at most the access token lifetime
  until refresh lands).
- XSS cannot read a token from storage, though code running in the page could still use the
  session while it lasts; the strict CSP of principle II remains necessary.
- Roles shown in the UI may differ from the roles inside an older token until it expires (Identity
  documents this). Services stay the authority and may answer `403`; the UI handles it.
- The UI's role checks (`hasRole`) are conveniences only; services enforce access.
