# Research: US-01 App shell and authentication

Phase 0 of the plan. The Technical Context had no open `NEEDS CLARIFICATION` items (the stack is
fixed by the constitution and the spec's one clarification, renewal, was answered on 2026-11-30).
The research below settles the design questions that the spec leaves to the plan, each against
the existing bootstrap code and the Identity contract.

Sources read (2026-11-30): `ecommerce-identity/README.md` (endpoints, register, login, refresh,
logout, session trade-offs, access token, configuration), `ecommerce-infra/gateway/dynamic/routes.yml`,
ADR 0001, `docs/api-assumptions.md`, and the bootstrap's `src/shared/api`, `src/shared/store`,
`src/shared/ui`, `src/app`.

---

## R1. Where the token-bearing flows live

**Decision**: All flows that touch credentials (sign in, register-then-sign-in, renew, sign out,
end session) live in `src/shared/api/auth/`. Its public module `@/shared/api/auth` returns only the
confirmed `SessionProfile` or an `ApiError`, never a token. Features call it from their hooks
through TanStack Query mutations. The raw Identity calls that return tokens (`login`, `refresh`,
`logout`) sit in `src/shared/api/services/identity.ts` and are imported only by
`shared/api/auth`. A `no-restricted-imports` ESLint rule for `src/features/**` and `src/app/**`
forbids importing `login`, `refresh`, `logout` from the identity service and `getAccessToken`,
`getRefreshToken` from the session store.

**Rationale**: FR-010 and principle II say components never see credentials; CLAUDE.md says
feature hooks own logic. Putting the orchestration in `shared/api` keeps the feature hook a thin
view model (form → mutation → navigation) while the token never crosses into `features`. The lint
rule makes it a build failure rather than a review comment.

**Alternatives considered**: (a) orchestration in `features/auth/hooks` — the hook would hold the
access token between login and `/users/me`, violating FR-010. (b) Return tokens to features and
trust review — not enforceable.

## R2. Request authentication modes in the HTTP client

**Decision**: `RequestOptions` gains `auth?: 'session' | 'none' | { readonly bearer: string }`,
default `'session'`.

- `'session'`: adds the session's bearer token, links the request to the session abort signal
  (R6) and runs the central handler on `401`. Every service call except the four below.
- `'none'`: no `Authorization` header; a `401` is returned to the caller and never runs the
  central handler. Used by `login`, `register`, `refresh` and `logout` (all public in Identity:
  "any `Authorization` header is ignored").
- `{ bearer }`: used once, by `GET /users/me` during sign-in, before a session exists (FR-008:
  the session starts only after the profile is confirmed). A `401` is returned to the caller.

**Rationale**: FR-016 says a failed sign-in must not trigger the session-ended handler. Today the
handler is skipped only because no session is active; making the mode explicit removes that
coupling and stops the client from leaking an old bearer token to public endpoints.

**Alternatives considered**: a boolean `skipUnauthorized` — does not cover the pending-token
case; temporarily writing the pending token into the session store — would make `isAuthenticated`
briefly true before the profile is confirmed.

## R3. Session state machine and the two-phase end

**Decision**: The in-memory session store (`shared/store/session.ts`) holds
`{ status, credentials, profile, epoch }` where `status` is `'signedOut' | 'active' | 'ending'`.
Ending a session is two-phase:

1. **Drop credentials at once** (`status: 'ending'`, `credentials: null`, `epoch + 1`): no
   further request carries a token, timers are cancelled, in-flight session requests are aborted.
2. **Navigate, then clear the view**: the central end-session function awaits the router
   navigation (home for sign-out, sign-in with return path otherwise) and only then sets
   `status: 'signedOut'`, `profile: null` and fires the session-end listeners (query cache clear).

Route guards act only on `signedOut` (protected routes) or `active` (guest-only routes); during
`ending` both render their current content.

**Rationale**: With lazy routes, `router.navigate()` completes asynchronously. If the profile were
cleared first, the protected-route guard on `/orders` would redirect to
`/sign-in?returnTo=/orders` and interrupt the sign-out navigation home; if the profile were kept
but `isAuthenticated` stayed true, the guest-only guard on `/sign-in` would bounce the person
straight back. The intermediate `ending` state removes both races and keeps "credentials gone at
once" (FR-011, SC-004) true.

**Alternatives considered**: guards that read an "end reason" and choose the redirect themselves
(two code paths deciding navigation, hard to keep consistent); full page reload on end (loses the
toast and violates "no error on reload" UX; the bootstrap explicitly navigates with the router).

## R4. One central end-session function

**Decision**: `shared/api/unauthorized.ts` becomes the single place that ends a session:
`endSession(reason: 'signedOut' | 'unauthorized' | 'expired')`. `handleUnauthorized()` stays as
the name the HTTP client and GraphQL call on `401` and delegates to
`endSession('unauthorized')`. It acts only when `status === 'active'` (one execution per session,
SC-005), captures `pathname + search + hash` before navigating, sets the one-time
`sessionEnded` sign-in notice for `unauthorized` and `expired`, and installs its navigator through
`setSessionNavigator` (renamed from `setSignInNavigator`).

**Rationale**: CLAUDE.md: "Only `handleUnauthorized` handles `401`". Expiry (FR-017) and
renewal refusal (FR-018) must behave exactly as a `401`, so they reuse the same function rather
than copying it. Sign-out shares the clearing logic but not the notice.

**Alternatives considered**: separate handlers per cause — duplicates the "exactly once" guard.

## R5. Renewal and expiry clock

**Decision**: `shared/api/auth/sessionClock.ts` owns two timers per session epoch:

- `expiresAt = receivedAt + expiresIn × 1000` (receipt time on the client clock, so server clock
  skew does not matter; the token is never decoded).
- `renewAt = expiresAt − min(60 s, expiresIn × 1000 / 2)`; the half-life floor stops a very short
  TTL from renewing in a loop.
- At `renewAt`: `renew()` — single-flight (one module-level promise; concurrent triggers await
  it), never retried. `200` → replace both credentials and `expiresAt`, reschedule. `401` →
  `endSession('unauthorized')`. Anything else (network, timeout, `429`, `5xx`, invalid response)
  → log `warn` (no data), keep the session, let the expiry timer end it.
- At `expiresAt`: `endSession('expired')`.
- On `visibilitychange` (visible) and `focus`, `checkClock()` compares `Date.now()` with both
  instants, because background tabs throttle timers (FR-017, FR-018).
- Every renewal result is applied only if the session epoch is unchanged (a sign-out while a
  renewal is in flight discards it; the used refresh token is never presented again).
- `buildHeaders` also checks the clock: a request issued after `expiresAt` ends the session
  instead of sending an expired token.

**Rationale**: Identity: "Reuse detection is strict … clients must not retry a refresh blindly",
and of two concurrent refreshes exactly one succeeds — so single-flight and no retry are hard
requirements. Renewing before expiry (rather than on the first `401`) matches the clarification
and FR-018's rule that renewal never resends a refused request. The 30-day session maximum is
enforced by Identity refusing the refresh (`401`), which then ends the session.

**Alternatives considered**: refresh-on-401 with request replay (rejected by the clarification and
FR-018); a `setInterval` poll (wasteful, still throttled in the background).

## R6. Cancelling requests and discarding data at session end

**Decision**: The session store owns an `AbortController` per epoch. `apiRequest` and `streamSse`
with `auth: 'session'` link their signal to it, so ending the session aborts every in-flight
session request. `onSessionEnd(listener)` in the session store lets the app register
`queryClient.cancelQueries()` + `queryClient.clear()`; it runs at the end of phase 2 for every
reason (sign-out, `401`, expiry). Aborted requests reject with the existing `ABORTED` error, which
screens ignore.

**Rationale**: FR-011 and the edge case "sign out while requests are in flight: results are not
shown to the next person" and SC-004. `shared` cannot import the `QueryClient` from `app`, so a
listener inverts the dependency.

**Alternatives considered**: `queryClient.clear()` called from the sign-out hook only (misses
`401` and expiry); resetting the whole app with a reload (loses the toast; slower).

## R7. Sign-out and server-side revocation

**Decision**: `signOut()` captures the refresh token, runs `endSession('signedOut')`, and fires
`POST /identity/auth/logout { refreshToken }` with `auth: 'none'`, its own 5 s timeout and no
session signal (it must survive the abort), once, without retry and without awaiting it before the
local sign-out. A failure is logged at `warn` with the status only. The "You're signed out" toast
is pushed after navigation home.

**Rationale**: FR-011. Identity answers `204` whatever the token state, so there is nothing to
show the person. Access tokens outlive logout (≤ 15 minutes, documented trade-off); local state
is gone regardless.

**Alternatives considered**: awaiting logout before signing out locally (delays sign-out on a slow
network, contradicts "at once").

## R8. One-time sign-in notices

**Decision**: The UI store (`shared/store/ui.ts`) gains
`signInNotice: { kind: 'sessionEnded' } | { kind: 'accountReady'; email: string } | null` with
`setSignInNotice` and `clearSignInNotice`. The sign-in screen reads it on render and clears it when
the screen unmounts (and on successful sign-in). `accountReady` pre-fills the email field.

**Rationale**: SC-005 and FR-007. The URL (logs, history, referrers) and `history.state`
(persists across reloads in session history) must not carry personal data such as an email;
memory does. Clearing on unmount rather than on mount survives React StrictMode's double mount and
makes the message disappear on the next visit (acceptance 4.4).

**Alternatives considered**: query flag `?reason=session-ended` (re-shows on back/forward and
leaks no data but cannot carry the email); router `state` (persisted across reload).

## R9. Route protection

**Decision**: Component layout routes in `src/app/guards/`:

- `RequireSession` — `signedOut` → `<Navigate replace to={signInUrl(path+search+hash)} />`.
- `RequireRole role="ADMIN"` (nested in `RequireSession`) — no role → renders the `NoAccessState`
  primitive inside the layout; the admin chunk is never loaded, so no admin requests happen.
- `GuestOnly` (sign-in, register) — `active` → `<Navigate replace to={safeReturnPath(returnTo)} />`.

Route classes (FR-012): public `/`, `/sign-in`, `/register`, `*`, `/styleguide` (dev only);
authenticated `/orders`, `/cart`, `/notifications`; admin `/admin`. Every route is lazy and has
`ErrorBoundary: RouteError`.

**Rationale**: The session is reactive (zustand); component guards re-evaluate on every change,
which loaders (run once per navigation) would not. `replace` keeps the back button from looping
into the guard. Admin's denial renders before the lazy chunk resolves, satisfying "makes no admin
data requests" and principle IX (admin is its own chunk).

**Alternatives considered**: React Router loaders/middleware (not reactive to session changes;
would duplicate checks); a single guard with a `roles` prop on every route (less explicit route
table).

## R10. Return-path validation

**Decision**: Extend `safeReturnPath` so that, after the existing checks, a path whose pathname is
`/sign-in` or `/register` (any trailing slash or case) also resolves to `/`. A path that matches
no route (it would show the 404 page) also resolves to `/` — see the note below. The full
`pathname + search + hash` is kept (FR-013). The sign-in and register links carry the
current `returnTo` unchanged.

**Rationale**: FR-014; prevents loops. Existing tests for absolute, protocol-relative, backslash
and control characters stay.

**Alternatives considered**: an allow-list of known routes — would break deep links to future
routes such as `/orders/:id`.

**Note on 404 return paths**: the spec's edge case says a return path pointing back to the 404
page lands home. The app cannot know a path is unknown without matching the route table, and
`shared` must not import `app`. `GuestOnly` and the sign-in success handler therefore resolve the
validated path with React Router's `matchRoutes` against the app's route table (in `app`) and fall
back to `/` when only the `*` route matches.

## R11. Forms

**Decision**: React Hook Form with `zodResolver`, `mode: 'onBlur'`, `reValidateMode: 'onBlur'`,
`shouldFocusError: true`. Schemas in `features/auth/schemas.ts`:

- Sign-in: `email` = trimmed, valid email (`z.email()` after trim); `password` = non-empty, sent
  exactly as typed.
- Register: `name` = trimmed 1–100; `email` as above; `password` 10–128 and not equal (case
  insensitive) to the trimmed email (a superset of Identity's check, so Identity never answers
  `400` for it).

Submit is ignored while the mutation is pending (`if (isPending) return`) and the button is
`disabled` with the label "Signing in…" / "Creating account…". Form-level errors render in a new
`Alert` primitive (`role="alert"`, receives focus via `tabIndex={-1}`). The email field keeps its
value after a failed sign-in; the password field is cleared.

**Rationale**: FR-002, FR-003, FR-005; constitution VII forms rules. `onBlur` validates on blur
and on submit, never per keystroke.

**Alternatives considered**: `mode: 'onTouched'` (re-validates on change after blur, i.e. per
keystroke); native constraint validation (unannounced, inconsistent focus).

## R12. Error-to-copy mapping

**Decision**: `features/auth/authErrors.ts` maps `ApiError.messageKey` to copy:

| Key(s)                              | Sign in                                                               | Register                                                                                                |
| ----------------------------------- | --------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------- |
| `unauthorized`, `badRequest`        | "That email and password don't match. Check them and try again."      | (`badRequest`) "Check the details and try again."                                                       |
| `conflict`                          | —                                                                     | "An account may already exist for this email." + "Sign in" link (keeps `returnTo`) or use another email |
| `network`, `timeout`, `unavailable` | "We couldn't reach the service. Check your connection and try again." | same                                                                                                    |
| `server`, `invalidResponse`, others | "Something went wrong on our side. Try again in a moment."            | same                                                                                                    |
| `rateLimited`                       | "Too many attempts. Wait a minute and try again."                     | same                                                                                                    |
| `aborted`                           | nothing shown                                                         | nothing shown                                                                                           |

A `400` on sign-in maps to the credential message so nothing about the account is revealed. A
`/users/me` failure during sign-in maps through the same table (spec edge case).

**Rationale**: FR-004, FR-005, FR-006; principle V (screens never parse raw bodies).

## R13. Profile shape, unknown roles and where the profile lives

**Decision**: `SessionProfile` = `{ userId, name, email, roles, customerId? }` built from the
validated `/users/me` response. `roles` from the API is `z.array(z.string())`; the profile keeps
only `CUSTOMER` and `ADMIN`, and an empty result is treated as no admin access (`hasRole` false).
Unknown roles are logged at `warn` with the count only. `status` and `createdAt` are validated as
strings and not used. The profile lives in the session store next to the credentials, as ADR
0001 established; it is not refetched on renewal.

**Rationale**: FR-008 and the edge case on unknown roles. Keeping profile and credentials in one
atomic store makes "the session starts only after both succeed" and the two-phase end (R3) a
single state transition. Role additions reach the UI at the next sign-in; role removals revoke
refresh tokens in Identity, so the next renewal ends the session. Recorded in Complexity Tracking
because principle I says server state lives only in TanStack Query.

**Alternatives considered**: profile as a TanStack Query (`['auth','me']`) — guards would need to
wait for query status, cache clear on sign-out would race with guards, and a background refetch
failure could flip the header to signed out.

## R14. App shell additions

**Decision**:

- `AppHeader` replaces `user` with `account: { name, initials, onSignOut, …signed-in controls } |
null` (see [contracts/ui.md](contracts/ui.md)) and renders the new `AvatarMenu`
  primitive (WAI-ARIA menu button: `aria-haspopup="menu"`, `aria-expanded`, `role="menu"` with
  the name as a non-interactive label and a `menuitem` "Sign out"; Enter/Space/ArrowDown open and
  focus the first item, arrows move, Home/End, Escape and Tab close, focus returns to the button).
  Signed-out headers render no notifications, assistant, cart or avatar controls (acceptance 5.1).
- Navigation: "Home" always; "Orders" when signed in; "Admin" when `hasRole(profile,'ADMIN')`.
- The assistant button opens a `Dialog` "The assistant isn't available yet".
- Initials: `initialsOf(name)` in `shared/lib` — first letter of the first and last words, upper
  case, Unicode-aware, `?` fallback.
- Route focus: `useRouteFocus()` in `AppLayout` moves focus to `main h1` (made focusable with
  `tabIndex={-1}`) after every location change except the first load; titles use React 19
  `<title>` as today.
- Lazy route loading state: `AppLayout` shows a `LoadingRegion` (300 ms delay) with a page-shaped
  skeleton while `useNavigation().state === 'loading'`.
- New primitives: `AvatarMenu`, `Alert` (form-level and notice messages, tones `danger` and
  `info`, colour + icon + words), `NoAccessState` (lock icon, title, explanation, "Go to the home
  page"). Each gets tests with axe, a styleguide entry and a `docs/design-system.md` section.

**Rationale**: FR-019 to FR-023; principle VI (a pattern used twice becomes a primitive: `Alert`
is used by sign-in and register; `NoAccessState` by `/admin` and every future `403`).

## R15. Testing approach

**Decision**:

- MSW handlers for Identity in `src/shared/test/handlers/identity.ts`, with obviously fake
  fixtures (`customer@example.test`, `fake-access-token-1`, `fake-refresh-token-1`) mirroring the
  README shapes; a per-test override helper for error statuses.
- Contract tests (`services/identity.contract.test.ts`) parse README-shaped fixtures with the
  zod schemas, including `customerId` absent and an unknown role.
- Session clock tests use `vi.useFakeTimers()` and `vi.setSystemTime()` (no real sleeps) and
  dispatch `visibilitychange`.
- Component tests for every screen and primitive render with axe and keyboard interaction via
  `user-event`; names follow `should_…`.
- Playwright: `e2e/auth.spec.ts` against the production build with `page.route('**/api/identity/**')`
  mocks: sign in and land on the return path; open-redirect rejection; admin sees Admin; customer
  `/admin` no-access; sign-out by keyboard; reload ends the session; session-ended notice once;
  360 px no horizontal scroll; axe on each screen.
- Lighthouse CI adds `/sign-in` to its URLs.

**Rationale**: principles XI and XII; spec SC-001…SC-008.

## R16. Bundle impact

**Decision**: No new dependency. `react-hook-form`, `@hookform/resolvers` and `zod` are already
dependencies. Sign-in and register are a lazy `auth` chunk; `shared/api/auth` (with the refresh
schema, hence `zod`) is in the initial chunk because the header's sign-out and the session clock
need it. Expected initial growth is the `zod` runtime plus a few kB of our code; the build's
budget check verifies ≤ 200 kB. If it is exceeded, switch `shared` schemas to `zod/mini` (same
package, no ADR needed).

**Rationale**: principle IX.

## R17. Constitution and ADR follow-ups

**Decision**:

- ADR 0001 gets an **Amendment (US-01)** section: refresh token in memory only, renewal one
  minute before expiry, single-flight, no retry, sign-out revokes via logout, reload still ends
  the session; `Status` stays Accepted.
- `docs/api-assumptions.md`: add A-10 (`expiresIn` is in seconds, equal to
  `JWT_ACCESS_TTL_SECONDS`; the README does not state the unit) and A-11 (Identity's error
  body for `/auth/*` is not relied on; only status). Move the refresh decision from "Decisions
  recorded elsewhere" to **Resolved**.
- The constitution's `TODO(REFRESH_FLOW)` is resolved in substance (principle II already says the
  client MUST follow a documented refresh flow). Removing the marker is a PATCH amendment
  (1.0.0 → 1.0.1) and goes through the amendment procedure as a separate commit in this PR,
  flagged for maintainer approval.

**Rationale**: FR-026; Documentation Standards; Governance.
