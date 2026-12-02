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
- **Refresh**: originally deferred (`TODO(REFRESH_FLOW)`); decided by US-01, see
  [Amendment (US-01)](#amendment-us-01) below.

## Consequences

- No token survives a reload or a new tab. While the tab stays open, the session is renewed
  before the access token expires (see the amendment).
- XSS cannot read a token from storage, though code running in the page could still use the
  session while it lasts; the strict CSP of principle II remains necessary.
- Roles shown in the UI may differ from the roles inside an older token until it expires (Identity
  documents this). Services stay the authority and may answer `403`; the UI handles it.
- The UI's role checks (`hasRole`) are conveniences only; services enforce access.

## Amendment (US-01)

- Date: 2026-11-30
- Status: Accepted (the decision above is unchanged; this records how refresh was resolved)

- The **refresh token is kept in memory only**, next to the access token in
  `shared/store/session.ts`, under the same rules: never in browser storage, cookies, the URL or
  logs, and readable only inside `shared/api`. A page reload still ends the session.
- **Renewal happens before expiry**, not on a `401`: at `renewAt = expiresAt − min(60 s,
lifetime / 2)`, where `expiresAt = receivedAt + expiresIn × 1000` on the client clock (the token
  is never decoded). The clock in `shared/api/auth/sessionClock.ts` also checks on `focus` and
  `visibilitychange`, because background tabs throttle timers.
- Renewal is **single-flight and never retried** (Identity treats a reused refresh token as theft).
  `200` replaces both tokens; `401` ends the session through the central handler; any other failure
  is logged (status only) and the session runs until `expiresAt`, when it ends with the
  "Your session ended" notice. A refused request is never resent.
- A result that arrives after the session ended or restarted is discarded (session epoch check).
- **Sign-out revokes** the refresh token with `POST /auth/logout`, once, in the background, after
  the session has already ended locally; a failure is logged with the status only. Access tokens
  already issued stay valid until they expire (at most 15 minutes, Identity's documented
  behaviour).

## Note (US-03): what a session end clears

- Date: 2026-12-01
- Status: Accepted (the decision above is unchanged; this records how session ends treat the cart)

- `onSessionEnd` listeners receive the `EndReason` (`signedOut`, `unauthorized` or `expired`),
  passed by `endSession` through `finishEnd`. The query cache is still cancelled and cleared for
  every reason.
- The in-memory cart is emptied on `signedOut` only. After a `401` or an expiry it survives, so a
  customer sent to sign in mid-checkout finds the same cart when they come back.
- A new `onSessionStart(profile)` listener hands the cart to the signed-in user (`claim(userId)`
  in `shared/store/cart`): a visitor's cart or the same user's cart is kept; another user's cart
  is emptied first, so nobody on a shared device sees someone else's cart. The cart stays
  memory-only (specs/003-cart-checkout research R11); the wiring is in `src/app/sessionWiring.ts`.
