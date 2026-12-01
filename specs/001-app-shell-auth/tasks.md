---
description: 'Task list for US-01 App shell and authentication'
---

# Tasks: US-01 App shell and authentication

**Input**: Design documents from `specs/001-app-shell-auth/`

**Prerequisites**: [plan.md](plan.md), [spec.md](spec.md), [research.md](research.md),
[data-model.md](data-model.md), [contracts/](contracts/), [quickstart.md](quickstart.md)

**Tests**: Required. The constitution (principles XI and XII) mandates unit, component/hook,
contract and e2e tests with 80% line coverage on `src/features` and `src/shared`. Within each
phase, write the test task first and see it fail before the implementation task.

**Organization**: Tasks are grouped by user story so each story can be implemented, tested and
demonstrated on its own after the Foundational phase.

**Rules that apply to every task** (from `CLAUDE.md` and the constitution; not repeated below):

- Run `npm run check` (lint with zero warnings → format → typecheck → tests + coverage → build +
  budgets) after each task; never commit a failing gate.
- Test names follow `should_…`; query by role and name; MSW for HTTP (unhandled requests fail);
  no fixed sleeps (fake timers); axe check in every component test; fixtures obviously fake
  (`customer@example.test`, `fake-access-token-1`).
- Logger only (`@/shared/lib/logger`), never tokens, emails, names or form values in logs.
- No hex colours, arbitrary px or inline styles; `shared/ui` primitives and tokens only.
- Commits: `feat(US-01): …`, `test(US-01): …`, `docs(US-01): …` on `feature/US-01-app-shell-auth`.

## Format: `[ID] [P?] [Story] Description`

- **[P]**: Can run in parallel (different files, no dependency on an incomplete task)
- **[Story]**: The user story the task belongs to (US1–US5); none for Setup, Foundational, Polish

## Path conventions

Single-project SPA at the repo root: `src/app` → `src/features` → `src/shared` (lint-enforced),
`e2e/` for Playwright, `docs/` for documentation.

---

## Phase 1: Setup (shared test and contract infrastructure)

**Purpose**: Baseline check and the fixtures every later test uses.

- [x] T001 Run `npm ci` and `npm run check` on `feature/US-01-app-shell-auth` and confirm all five gates pass before any change (record failures, if any, before starting)
- [x] T002 [P] Add `refresh: () => '/identity/auth/refresh'` to `identityPaths` in `src/shared/api/services/identity.ts` and a case for it in `src/shared/api/services/paths.test.ts`
- [x] T003 [P] Create MSW Identity handlers and fake fixtures in `src/shared/test/handlers/identity.ts`: README-shaped responses for `POST /api/identity/auth/login` (`{ accessToken: 'fake-access-token-1', refreshToken: 'fake-refresh-token-1', tokenType: 'Bearer', expiresIn: 900 }`), `POST …/auth/register` (201, `customerId` present), `GET …/users/me` (customer fixture with `customerId`; admin fixture without `customerId` and roles `['ADMIN']`), `POST …/auth/refresh` (rotated `fake-access-token-2` / `fake-refresh-token-2`), `POST …/auth/logout` (204); export fixtures (`customerProfileFixture`, `adminProfileFixture`, `tokenFixture`) and an `identityError(endpoint, status)` override helper for 400/401/403/409/429/500 and network errors

---

## Phase 2: Foundational (blocking prerequisites)

**Purpose**: Session state machine, central end-of-session, HTTP auth modes, Identity schemas,
lint restrictions and the small helpers every story depends on (plan "Delivery order" step 1).

**⚠️ CRITICAL**: No user story work can begin until this phase is complete.

### Session store and UI store

- [x] T004 Write failing tests in `src/shared/store/session.test.ts` (replace the bootstrap tests) for the state machine in data-model.md: `startSession(credentials, profile)` returns a new epoch and sets `status: 'active'`; `beginEnd()` returns `{ epoch, refreshToken }` only from `active`, sets `status: 'ending'`, nulls credentials, aborts the epoch's `AbortController`, increments the epoch, and returns `null` on a second call; `finishEnd(epoch)` sets `signedOut`, nulls the profile and runs `onSessionEnd` listeners once; `replaceCredentials(staleEpoch, …)` returns `false` and changes nothing; `getCredentialsClock()` returns `{ expiresAt, renewAt }`; `useSession()` exposes `{ isAuthenticated, status, profile }` and never a token; `hasRole` with `null` and with each role
- [x] T005 Rewrite `src/shared/store/session.ts` to pass T004: `Credentials { accessToken, refreshToken, expiresAt, renewAt }`, `SessionProfile { userId, name, email, roles, customerId? }`, `SessionStatus`, store `{ status, credentials, profile, epoch, abort }`, and functions `startSession`, `replaceCredentials`, `beginEnd`, `finishEnd`, `getAccessToken`, `getRefreshToken`, `getCredentialsClock`, `getSessionSignal`, `getEpoch`, `onSessionEnd`, `useSession`, `hasRole` exactly as in contracts/session-module.md; remove `clearSession`; doc comments on every export
- [x] T006 [P] Write failing tests in `src/shared/store/ui.test.ts` for `signInNotice`: `setSignInNotice({ kind: 'sessionEnded' })`, `setSignInNotice({ kind: 'accountReady', email })`, `clearSignInNotice()`; initial value `null`
- [x] T007 [P] Add `SignInNotice` type, `signInNotice`, `setSignInNotice` and `clearSignInNotice` to `src/shared/store/ui.ts` to pass T006 (memory only, research R8)

### Central end of session

- [x] T008 Write failing tests in `src/shared/api/unauthorized.test.ts` (new) for `endSession(reason)`: acts only from `active` (three concurrent `handleUnauthorized()` calls → one navigation, SC-005); drops credentials before awaiting the navigator; navigates to `signInUrl(pathname+search+hash)` for `unauthorized`/`expired` and to `/` for `signedOut`; sets `signInNotice: sessionEnded` only for `unauthorized`/`expired`, clears it for `signedOut`; calls `finishEnd` only after the navigator promise resolves; `signInUrl('/')` → `/sign-in`; `signInUrl('/orders?page=2#top')` keeps query and hash encoded
- [x] T009 Rewrite `src/shared/api/unauthorized.ts` to pass T008: `EndReason`, `endSession`, `handleUnauthorized` (= `void endSession('unauthorized')`), `setSessionNavigator((to) => Promise<void>)` replacing `setSignInNavigator`, `signInUrl`, `SIGN_IN_PATH`, `REGISTER_PATH = '/register'`; default navigator `window.location.assign` resolved immediately
- [x] T010 Update `src/app/App.tsx`: install `setSessionNavigator((to) => router.navigate(to))` (awaited), and register `onSessionEnd(() => { void queryClient.cancelQueries(); queryClient.clear(); })` for the app's `QueryClient` (create the client at module level or register in an effect with cleanup) (depends on T005, T009)

### HTTP client auth modes

- [x] T011 Write failing tests in `src/shared/api/client.test.ts` (update existing session setup to the new store API) for `auth` modes: default `'session'` sends `Authorization: Bearer fake-access-token-1`, aborts with `ABORTED` when the session ends mid-request, and a `401` calls `handleUnauthorized` once; `'none'` sends no `Authorization` header even with an active session and returns `401` as `ApiError` without ending the session; `{ bearer }` sends that token and returns `401` to the caller; a `'session'` request built after `expiresAt` calls `endSession('expired')` and sends nothing
- [x] T012 Implement `auth?: 'session' | 'none' | { readonly bearer: string }` in `RequestOptions` in `src/shared/api/client.ts` to pass T011: `buildHeaders` uses the mode, checks `getCredentialsClock()` for expiry in `'session'` mode, `send` links the caller signal with `getSessionSignal()` in `'session'` mode, and `401` → `handleUnauthorized()` only in `'session'` mode
- [x] T013 [P] Update `src/shared/api/sse.ts` and `src/shared/api/sse.test.ts` so `streamSse` links its signal to `getSessionSignal()` and a `401` calls `handleUnauthorized` (session mode); add a test that ending the session aborts the stream
- [x] T014 [P] Update `src/shared/api/graphql.test.ts` to the new session store API and confirm `src/shared/api/graphql.ts` runs in `'session'` mode (bearer + session signal), with `UNAUTHENTICATED` → `handleUnauthorized` once

### Identity contract

- [x] T015 Write failing contract tests in `src/shared/api/services/identity.contract.test.ts` (new) that parse README-shaped fixtures with the schemas: token response (valid; `tokenType` other than `"Bearer"` rejected; `expiresIn ≤ 0` rejected; extra fields ignored), register response, profile (with and without `customerId`; unknown role string accepted by the schema); `toSessionProfile` keeps only `CUSTOMER`/`ADMIN`, drops unknown roles and logs a `warn` with the count only; missing/mistyped fields → `INVALID_RESPONSE`
- [x] T016 Implement in `src/shared/api/services/identity.ts` to pass T015, per contracts/identity-api.md: zod schemas `tokenResponseSchema`, `registerResponseSchema`, `meResponseSchema` (not `.strict()`); functions `login(body, signal)` (`auth: 'none'`, no retry), `register(body, signal)` (`auth: 'none'`, no retry), `getMe(auth, signal)` (safe read with the client's bounded retry), `refresh(refreshToken, signal)` (`auth: 'none'`, never retried), `logout(refreshToken)` (`auth: 'none'`, own 5 s timeout, no session signal, no retry); `toSessionProfile(me)`
- [x] T017 [P] Add `no-restricted-imports` to `eslint.config.js` for `src/features/**` and `src/app/**`: forbid importing `login`, `refresh`, `logout` from `@/shared/api/services/identity` and `startSession`, `replaceCredentials`, `beginEnd`, `finishEnd`, `getAccessToken`, `getRefreshToken`, `getCredentialsClock`, `getSessionSignal`, `getEpoch` from `@/shared/store/session`, with a message pointing to `@/shared/api/auth`; verify with a throwaway import that lint fails, then remove it

### Helpers

- [x] T018 [P] Extend tests in `src/shared/lib/returnPath.test.ts`: `/sign-in`, `/register`, `/SIGN-IN/`, `/register?x=1` → `/`; `/orders?page=2#top` kept whole; existing absolute, protocol-relative, backslash and control-character cases still → `/`
- [x] T019 [P] Extend `safeReturnPath` in `src/shared/lib/returnPath.ts` to pass T018 (case-insensitive pathname match, optional trailing slash)
- [x] T020 [P] Write `src/shared/lib/initials.test.ts` (`"Ada Lovelace"` → `"AL"`, `"ada"` → `"A"`, `"  Émile   Zola "` → `"ÉZ"`, `""` → `"?"`, emoji/astral first letters handled) and implement `initialsOf(name)` in `src/shared/lib/initials.ts`
- [x] T021 Write `src/app/resolveReturnPath.test.ts` and implement `resolveReturnPath(candidate, routes)` in `src/app/resolveReturnPath.ts`: `safeReturnPath` then `matchRoutes` against the app route table; a path that only matches `*` → `/` (research R10)

**Checkpoint**: `npm run check` green. The session can be started and ended programmatically,
every `401` ends it once, and Identity calls are validated. No UI change yet.

---

## Phase 3: User Story 1 - Sign in and see who I am (Priority: P1) 🎯 MVP

**Goal**: A person signs in at `/sign-in`; the header shows their avatar, role-based navigation
and the signed-in placeholders; credential and service errors show the documented copy.

**Independent Test**: With MSW (or the gateway) and a known account, sign in from `/sign-in` and
check the header; sign in with a wrong password and with an unknown email and check the identical
message; sign in as an admin and see "Admin".

### Tests for User Story 1 ⚠️ write first, see them fail

- [x] T022 [P] [US1] Write `src/shared/api/auth/signIn.test.ts`: success → `login` then `getMe` with `{ bearer }` then session `active` with the confirmed profile and `expiresAt = now + expiresIn × 1000`; login `401` → rejects `ApiError` unauthorized and the central handler is not called; `getMe` failure (network, 500, invalid body, 401, 403) → rejects and no session starts; aborting the signal before `getMe` resolves → nothing starts (late response discarded); unknown roles dropped
- [x] T023 [P] [US1] Write `src/shared/ui/Alert.test.tsx`: `danger` has `role="alert"`, `info` has `role="status"`, both show icon + title + children; `autoFocus` moves focus to the alert; axe passes for both tones
- [x] T024 [P] [US1] Write `src/shared/ui/AvatarMenu.test.tsx`: button named "Account menu for {name}" with visible initials, `aria-haspopup="menu"`, `aria-expanded`; Enter/Space/ArrowDown open and focus the first item, ArrowUp opens on the last; arrows wrap; Home/End; Escape closes and returns focus to the button; Tab and outside click close; selecting an item calls `onSelect`; name shown as a non-interactive label; axe closed and open
- [x] T025 [P] [US1] Write `src/features/auth/schemas.test.ts` for the sign-in schema: trimmed valid email; empty email → "Enter your email address"; malformed → "Enter an email address like name@example.com"; empty password → "Enter your password"; password kept exactly as typed (spaces preserved)
- [x] T026 [P] [US1] Write `src/features/auth/authErrors.test.ts` for sign-in copy per research R12: `unauthorized` and `badRequest` → credential message; `network`/`timeout`/`unavailable` → "We couldn't reach the service. Check your connection and try again."; `server`/`invalidResponse`/unknown → "Something went wrong on our side. Try again in a moment."; `rateLimited` → "Too many attempts. Wait a minute and try again."; `aborted` → nothing
- [x] T027 [P] [US1] Write `src/features/auth/SignInPage.test.tsx` (MSW + router): valid submit lands on `/` (and on a valid `returnTo`); wrong password and unknown email show the identical alert, focused and announced, email kept and password cleared; empty/malformed submit sends no request (MSW request spy) and focuses the first invalid field; validation on blur, not on keystroke; double click/Enter sends one request; button disabled with "Signing in…" while pending and re-enabled after any outcome; network, 500 and 429 messages; axe
- [x] T028 [P] [US1] Update the `AppHeader` tests in `src/shared/ui/layout.test.tsx` for the new `account` prop: signed out shows wordmark, nav and "Sign in" only (no notifications, assistant, cart, avatar); signed in shows "Notifications", "Assistant" (`aria-expanded`), "Cart", the avatar menu; current link has `aria-current="page"`; axe both ways

### Implementation for User Story 1

- [x] T029 [US1] Implement `signIn(input, signal)` in `src/shared/api/auth/signIn.ts` and export it from `src/shared/api/auth/index.ts` to pass T022: trims email, `login` → `getMe({ bearer })` → `toSessionProfile` → `startSession` only if the signal is not aborted and the epoch is unchanged; returns the profile only (never a token)
- [x] T030 [P] [US1] Add `AlertIcon`/`InfoIcon` (if missing) to `src/shared/ui/icons.tsx` and implement `src/shared/ui/Alert.tsx` per contracts/ui.md to pass T023 (tokens only; colour + icon + words)
- [x] T031 [P] [US1] Implement `src/shared/ui/AvatarMenu.tsx` per contracts/ui.md to pass T024 (WAI-ARIA menu button, roving `tabIndex`, 44×44 px target, `items` prop)
- [x] T032 [P] [US1] Implement the sign-in schema in `src/features/auth/schemas.ts` (React Hook Form + zod, research R11) to pass T025
- [x] T033 [P] [US1] Implement `signInErrorCopy(error)` in `src/features/auth/authErrors.ts` to pass T026, and the feature key factory `authKeys` (mutation keys `signIn`, `register`, `signOut`) in `src/features/auth/authKeys.ts`
- [x] T034 [US1] Implement `useSignIn()` in `src/features/auth/hooks/useSignIn.ts`: TanStack mutation with `authKeys.signIn`, calls `signIn` from `@/shared/api/auth`, ignores submits while pending, aborts on unmount, on success navigates (`replace`) to `resolveReturnPath(searchParams.get('returnTo'))` passed in from the page; exposes `{ submit, isPending, errorCopy }`; add `src/features/auth/hooks/useSignIn.test.ts` for the pending guard and abort-on-unmount
- [x] T035 [US1] Implement `src/features/auth/components/SignInForm.tsx` (render only): "Email" (`type="email"`, `autocomplete="email"`), "Password" (`type="password"`, `autocomplete="current-password"`), `mode: 'onBlur'`, `reValidateMode: 'onBlur'`, `shouldFocusError: true`, form-level `Alert` (danger, `autoFocus`), "Sign in"/"Signing in…" button, "Create an account" link to `/register?returnTo=…` (kept unchanged); clear password after a failed submit
- [x] T036 [US1] Implement `src/features/auth/SignInPage.tsx` (`<title>Sign in</title>`, `h1` "Sign in" with `tabIndex={-1}`) and `src/features/auth/index.ts` exporting `SignInPage` and `authKeys`; add the lazy `/sign-in` route (`ErrorBoundary: RouteError`) to `src/app/routes.tsx`; make T027 pass
- [x] T037 [US1] Change `src/shared/ui/AppHeader.tsx` to the `AppHeaderProps` in contracts/ui.md (replace `user` with `account | null`, render `AvatarMenu` with a "Sign out" item calling `account.onSignOut`, signed-out header minimal) to pass T028
- [x] T038 [US1] Update `src/app/AppLayout.tsx`: build `nav` from the session (Home; + Orders when signed in; + Admin when `hasRole(profile, 'ADMIN')`), build `account` from `profile` with `initialsOf(profile.name)`, the zero-count placeholders and the existing assistant toggle; temporarily wire `onSignOut` to `void endSession('signedOut')` (replaced by `useSignOut` in T066)
- [x] T039 [US1] Add `src/app/AppLayout.test.tsx` (new): a customer session shows initials and "Orders" but no "Admin" (SC-006); an admin session (no `customerId`) shows "Admin"; signed out shows "Sign in"

**Checkpoint**: Sign-in works end to end with MSW; header reflects customer vs admin. MVP
demonstrable. `npm run check` green.

---

## Phase 4: User Story 2 - Protected pages send me to sign in and bring me back (Priority: P1)

**Goal**: Route classes, guards and the return path: signed-out visitors are redirected to sign-in
and land on the exact path afterwards; customers get "You do not have access" on `/admin`; focus
and title follow every route change.

**Independent Test**: Signed out, open `/orders?page=2`, sign in, check the URL; open
`/sign-in?returnTo=https://evil.example`, sign in, land on `/`; as a customer open `/admin`.

### Tests for User Story 2 ⚠️ write first, see them fail

- [x] T040 [P] [US2] Write `src/app/guards/guards.test.tsx`: `RequireSession` signed out at `/orders?page=2#top` redirects (`replace`) to `/sign-in?returnTo=%2Forders%3Fpage%3D2%23top`; `ending` renders current content without redirecting; `GuestOnly` with an active session on `/sign-in?returnTo=/orders` redirects to `/orders`, with `returnTo=https://evil.example` or an unknown path to `/`; `RequireRole('ADMIN')` for a customer renders `NoAccessState` and never calls the lazy admin loader (spy), for an admin renders the outlet
- [x] T041 [P] [US2] Write `src/shared/ui/NoAccessState.test.tsx`: lock icon, default title "You do not have access", description, "Go to the home page" link to `/`, `headingLevel` 1 and 2, neutral tone; axe
- [x] T042 [P] [US2] Write `src/app/useRouteFocus.test.tsx`: no focus move on first load; after navigation focus is on the new page's `h1`
- [x] T043 [P] [US2] Write placeholder page tests `src/features/orders/OrdersPage.test.tsx`, `src/features/cart/CartPage.test.tsx`, `src/features/notifications/NotificationsPage.test.tsx`, `src/features/admin/AdminPage.test.tsx`: title, `h1` and empty-state copy from contracts/ui.md; axe
- [x] T044 [US2] Extend `src/app/routes.test.tsx`: signed out deep link to `/orders?page=2#top` → sign in (MSW) → lands on `/orders?page=2#top`; `returnTo` absolute, `//evil.example`, `/sign-in` and unknown path → `/`; signed-in visit to `/sign-in` and `/register` redirects; customer `/admin` shows "You do not have access"; admin `/admin` shows the placeholder; `/styleguide` absent when no loader is passed

### Implementation for User Story 2

- [x] T045 [P] [US2] Add `LockIcon` (if missing) to `src/shared/ui/icons.tsx` and implement `src/shared/ui/NoAccessState.tsx` per contracts/ui.md to pass T041
- [x] T046 [P] [US2] Implement `src/app/guards/RequireSession.tsx`, `src/app/guards/GuestOnly.tsx` (uses `resolveReturnPath`) and `src/app/guards/RequireRole.tsx` (renders `NoAccessState` with `headingLevel={1}`, `<title>You do not have access</title>`, description "This page is for administrators. If you think you should have access, ask an administrator.") per research R9 to pass T040
- [x] T047 [P] [US2] Create placeholder pages with `EmptyState` and `<title>`/`h1` (`tabIndex={-1}`) per contracts/ui.md: `src/features/orders/OrdersPage.tsx` + `src/features/orders/index.ts`, `src/features/cart/CartPage.tsx` + `index.ts`, `src/features/notifications/NotificationsPage.tsx` + `index.ts`, `src/features/admin/AdminPage.tsx` + `index.ts` to pass T043
- [x] T048 [US2] Rebuild the route table in `src/app/routes.tsx` per data-model.md "Route classes": `GuestOnly` layout around `/sign-in` (and `/register` in US3); `RequireSession` around lazy `/orders`, `/cart`, `/notifications`; `RequireSession` → `RequireRole role="ADMIN"` around lazy `/admin` (own chunk); every route `ErrorBoundary: RouteError`; export the route objects `resolveReturnPath` matches against; make T044 pass
- [x] T049 [US2] Implement `useRouteFocus()` in `src/app/useRouteFocus.ts` and call it in `src/app/AppLayout.tsx`; add `tabIndex={-1}` to the `h1` of `src/app/pages/HomePage.tsx` and `src/app/pages/NotFoundPage.tsx`; make T042 pass
- [x] T050 [US2] Add the route-loading state to `src/app/AppLayout.tsx`: while `useNavigation().state === 'loading'`, show `LoadingRegion` (300 ms delay) with a page-shaped `Skeleton`; cover it in `src/app/AppLayout.test.tsx` with fake timers (nothing before 300 ms, skeleton after)
- [x] T051 [US2] Make `src/app/RouteError.tsx` render `NoAccessState` (`headingLevel={1}`) for an `ApiError` with status `403` without ending the session (FR-015), with a test in `src/app/RouteError.test.tsx`

**Checkpoint**: US1 + US2 work together; deep links survive sign-in, open redirects are
rejected, admin is protected. `npm run check` green.

---

## Phase 5: User Story 3 - Create an account (Priority: P2)

**Goal**: A visitor registers with name, email and password, is signed in right away and lands
on their return path; conflicts and automatic sign-in failure are handled.

**Independent Test**: From `/register` create an account with a new fake email and land signed
in as a customer; register the same email and see "An account may already exist…".

### Tests for User Story 3 ⚠️ write first, see them fail

- [x] T052 [P] [US3] Write `src/shared/api/auth/registerAndSignIn.test.ts`: success → `register` then `signIn` with the same trimmed credentials, session active; register `409`/`400`/`429`/network → rejects `RegisterAndSignInError { stage: 'register' }`; register ok + login failure → `{ stage: 'signIn' }`; abort before completion starts nothing
- [x] T053 [P] [US3] Extend `src/features/auth/schemas.test.ts` for the register schema: name trimmed 1–100 ("Enter your name" / "Use 100 characters or fewer"); email as sign-in; password 10–128 ("Use at least 10 characters" / "Use 128 characters or fewer"); password equal to the email in any case → "Choose a password that isn't your email"
- [x] T054 [P] [US3] Extend `src/features/auth/authErrors.test.ts` for register copy: `badRequest` → "Check the details and try again."; `conflict` → "An account may already exist for this email."; network/server/rate-limit as sign-in
- [x] T055 [P] [US3] Write `src/features/auth/RegisterPage.test.tsx` (MSW + router): valid submit lands on `returnTo` or `/` signed in; invalid input sends no request and focuses the first invalid field; `409` shows the alert with a "Sign in" link keeping `returnTo` and "Or use another email."; register ok + login fails → navigates to `/sign-in` (with `returnTo`) and the sign-in page shows "Your account is ready. Sign in to continue." with email prefilled and empty password; "Creating account…" while pending; one request on double submit; axe
- [x] T056 [P] [US3] Write `src/features/auth/hooks/useSignInNotice.test.ts`: returns the current notice, clears it on unmount (not on mount, StrictMode-safe) and after a successful sign-in

### Implementation for User Story 3

- [x] T057 [US3] Implement `registerAndSignIn(input, signal)` and the `RegisterAndSignInError` class in `src/shared/api/auth/registerAndSignIn.ts`, export both from `src/shared/api/auth/index.ts`, to pass T052
- [x] T058 [US3] Add the register schema to `src/features/auth/schemas.ts` and `registerErrorCopy(error)` to `src/features/auth/authErrors.ts` to pass T053 and T054
- [x] T059 [US3] Implement `useSignInNotice()` in `src/features/auth/hooks/useSignInNotice.ts` (reads `signInNotice`, clears on unmount) to pass T056, and render it in `src/features/auth/SignInPage.tsx` as an info `Alert` (polite, focus stays on `h1`), pre-filling the email for `accountReady`; clear it on successful sign-in in `useSignIn`
- [x] T060 [US3] Implement `useRegister()` in `src/features/auth/hooks/useRegister.ts`: mutation with `authKeys.register`, pending guard, on `stage: 'signIn'` sets `accountReady` with the trimmed email and navigates to `signInUrl(returnTo)`; on success navigates to the resolved return path
- [x] T061 [US3] Implement `src/features/auth/components/RegisterForm.tsx` (render only): "Name" (`autocomplete="name"`), "Email", "Password" (`autocomplete="new-password"`, hint "At least 10 characters."), "Create account"/"Creating account…", "Sign in" link to `/sign-in?returnTo=…`, conflict `Alert` with the "Sign in" link
- [x] T062 [US3] Implement `src/features/auth/RegisterPage.tsx` (`<title>Create an account</title>`, `h1` with `tabIndex={-1}`), export it from `src/features/auth/index.ts`, and add the lazy `/register` route under `GuestOnly` in `src/app/routes.tsx`; make T055 pass

**Checkpoint**: Register → signed in works; conflict and account-ready paths covered. `npm run
check` green.

---

## Phase 6: User Story 4 - Sign out, and sessions that end cleanly (Priority: P2)

**Goal**: "Sign out" ends the session at once, cancels requests, discards data, revokes the
refresh token in the background and shows "You're signed out"; sessions renew before expiry,
and expiry or a refused session sends the person to sign-in with one message.

**Independent Test**: Sign in, sign out by keyboard from the avatar menu, see the toast and the
"Sign in" link; reload while signed in and start signed out; force a `401` and see "Your session
ended. Sign in to continue." once.

### Tests for User Story 4 ⚠️ write first, see them fail

- [x] T063 [P] [US4] Write `src/shared/api/auth/signOut.test.ts`: `signOut()` ends the session locally before `POST /auth/logout` resolves, sends the captured refresh token exactly once with no `Authorization` header, never retries, logs `warn` with the status only on 500/429/network, resolves after navigation home, never rejects, does nothing when no session is active; in-flight session requests reject with `ABORTED`
- [x] T064 [P] [US4] Write `src/shared/api/auth/sessionClock.test.ts` with `vi.useFakeTimers()`/`vi.setSystemTime()`: `renewAt = expiresAt − min(60 s, expiresIn/2)`; one `refresh` at `renewAt`; concurrent triggers share one request (single-flight); `200` replaces both credentials and reschedules, old refresh token never sent again; `401` → `endSession('unauthorized')`; 500/429/network/timeout/invalid body → `warn`, session continues, no retry, then `endSession('expired')` at `expiresAt`; `visibilitychange`/`focus` after a throttled gap triggers renewal or expiry; a sign-out during an in-flight renewal discards its result (epoch check); timers cleared on session end
- [x] T065 [P] [US4] Write `src/features/auth/hooks/useSignOut.test.ts` and extend `src/app/AppLayout.test.tsx`: choosing "Sign out" from the avatar menu by keyboard lands on `/`, shows the "You're signed out" success toast after navigation, header shows "Sign in", query cache is empty, `signInNotice` stays `null`; a `401` on a session request while on `/orders?page=2` lands on `/sign-in?returnTo=…` with "Your session ended. Sign in to continue." shown once, and not shown again after leaving and revisiting `/sign-in`; a `401` while on `/sign-in` (no session) shows no notice and no redirect

### Implementation for User Story 4

- [x] T066 [US4] Implement `signOut()` in `src/shared/api/auth/signOut.ts` (capture refresh token via `beginEnd` inside `endSession('signedOut')`, fire `logout` without awaiting) and export it from `src/shared/api/auth/index.ts` to pass T063; adjust `endSession` in `src/shared/api/unauthorized.ts` to hand back the captured refresh token if needed
- [x] T067 [US4] Implement `src/shared/api/auth/sessionClock.ts` (`startClock(epoch)`, `stopClock()`, `checkClock()`, single-flight `renew()` with a module-level promise, `visibilitychange` and `focus` listeners) per research R5 to pass T064; start it in `src/shared/api/auth/signIn.ts` right after `startSession`, stop it from `endSession`
- [x] T068 [US4] Implement `useSignOut()` in `src/features/auth/hooks/useSignOut.ts` (mutation with `authKeys.signOut`, calls `signOut`, then `pushToast({ tone: 'success', title: "You're signed out" })`; returns `{ signOut, isSigningOut }`), export it from `src/features/auth/index.ts`, and replace the temporary `onSignOut` in `src/app/AppLayout.tsx` with it (removes the T038 stopgap) to pass T065

**Checkpoint**: Full session lifecycle: sign-in, renewal, sign-out, `401`, expiry, reload. `npm
run check` green.

---

## Phase 7: User Story 5 - App shell that works everywhere (Priority: P3)

**Goal**: One shell on every page, rendering without a backend, usable by keyboard and at 360 px,
with the assistant placeholder and correct current-page marking.

**Independent Test**: Run the app with the gateway stopped at 360 px wide; the shell and sign-in
render, every control is reachable by keyboard and nothing scrolls sideways.

### Tests for User Story 5 ⚠️ write first, see them fail

- [x] T069 [P] [US5] Extend `src/app/AppLayout.test.tsx`: the "Assistant" button opens a `Dialog` titled "The assistant isn't available yet" with focus trapped and returned on close, `aria-expanded` follows; skip link is the first focusable element; `aria-current="page"` on Home, Orders and Admin when on those routes; the 404 page shows a link home; the shell and `/sign-in` render with every MSW request unhandled-failing (no request made on load)

### Implementation for User Story 5

- [x] T070 [US5] Implement the assistant placeholder in `src/app/AppLayout.tsx` using the `Dialog` primitive bound to `useUiStore` `assistantOpen` (copy "The assistant isn't available yet") to pass T069
- [x] T071 [US5] Check `src/shared/ui/AppHeader.tsx` and `src/shared/ui/AvatarMenu.tsx` at 360 px (wrap or collapse nav with tokens only, 44×44 px targets, no horizontal scroll) and fix layout classes as needed
- [x] T072 [P] [US5] Add `http://localhost:4173/sign-in` to `ci.collect.url` in `lighthouserc.json`

**Checkpoint**: All five stories functional. `npm run check` green.

---

## Phase 8: Polish & cross-cutting concerns

**Purpose**: e2e coverage, design-system and docs updates, governance, and final gates.

- [x] T073 [P] Write `e2e/auth.spec.ts` (Playwright, production build, `page.route('**/api/identity/**')` mocks with fake fixtures, `@axe-core/playwright` on each screen): sign in lands on the return path `/orders?page=2#top`; `returnTo=https://evil.example` lands on `/`; admin sees "Admin" and the placeholder; customer `/admin` shows "You do not have access"; register flow; keyboard-only sign-out shows the toast; reload ends the session with no notice; a mocked `401` shows the session-ended notice once; 360 px viewport has `scrollWidth ≤ clientWidth`; no token or email in `localStorage`, `sessionStorage`, cookies or the URL
- [x] T074 [P] Add `AvatarMenu` (closed, open), `Alert` (danger, info, with link), `NoAccessState`, and `AppHeader` (customer, admin, signed out) sections to `src/app/styleguide/StyleguidePage.tsx`
- [x] T075 [P] Document `AvatarMenu`, `Alert`, `NoAccessState` and the `AppHeader` `account` prop change in `docs/design-system.md`
- [x] T076 [P] Add the **Amendment (US-01)** section to `docs/adr/0001-access-token-in-memory-and-session-handling.md` (refresh token in memory only, renewal ~1 min before expiry, single-flight, no retry, logout revokes, reload still ends the session; Status stays Accepted) and replace its `TODO(REFRESH_FLOW)` paragraph with a pointer to the amendment
- [x] T077 [P] Update `docs/api-assumptions.md`: add A-10 (`expiresIn` in seconds) and A-11 (logout routed without `rate-limit-auth`) from contracts/identity-api.md; move the refresh decision to **Resolved**
- [x] T078 [P] Add a "Signing in locally" section to `README.md` (customer: register in the app; administrator: Identity's startup seed via `ADMIN_EMAIL`/`ADMIN_PASSWORD` in ecommerce-infra; no password committed) and list the new features in `src/features/README.md`
- [x] T079 Propose the constitution PATCH 1.0.0 → 1.0.1 in `.specify/memory/constitution.md` (remove the `TODO(REFRESH_FLOW)` markers, add a Sync Impact note) as a separate `docs(US-01)` commit flagged for maintainer approval in the PR
- [x] T080 Grep `src/` for leftovers: no `setSignInNavigator`, `clearSession`, `console`, bare `eslint-disable`, `@ts-ignore`, or token-reading imports outside `src/shared/api` and `src/shared/store/session.ts`
- [x] T081 Run `npm run check` and confirm coverage ≥ 80% lines on `src/features` and `src/shared` and bundle budgets (initial ≤ 200 kB gz; `auth`, `admin`, `orders`, `cart`, `notifications` chunks ≤ 100 kB); if initial exceeds the budget, switch shared Identity schemas to `zod/mini` (research R16)
- [x] T082 Run `npm run e2e` (`e2e/auth.spec.ts` and `e2e/smoke.spec.ts` green, no serious/critical axe violations)
- [x] T083 Walk the manual scenarios 1–16 in `specs/001-app-shell-auth/quickstart.md` against the running gateway and capture screenshots of sign-in, register, header (customer, admin, signed out), avatar menu, no-access and the placeholders for the PR
  - Done 2026-12-01 against the real gateway: all 16 scenarios pass (1, 3–5, 7–9, 11, 12, 16 scripted with Playwright; 2, 6, 8, 10, 13–15 by hand). Screenshots in `test-results/us-01-screenshots/` (gitignored), plus the admin header screenshot taken by hand.
  - Scenario 2 in dev: with the gateway stopped, the Vite proxy answers `500`, so the form shows "Something went wrong on our side…" rather than "We couldn't reach the service…" (a real reverse proxy answers `502`, which maps to the latter). With Identity alone stopped, the gateway answers `502` and the "couldn't reach" copy appears as specified.
  - Scenarios 13–15 ran with a temporary compose override (`JWT_ACCESS_TTL_SECONDS=120`; infra's compose does not pass this variable through). Renewal at ~60 s returned `200` and rotated both tokens; with Identity stopped, one failed renewal, no retry, and the session ended at ~120 s with the notice shown once.

---

## Dependencies & execution order

### Phase dependencies

- **Setup (Phase 1)**: none.
- **Foundational (Phase 2)**: depends on Setup; **blocks every story**.
- **US1 (Phase 3)**: depends on Foundational.
- **US2 (Phase 4)**: depends on Foundational; its route tests (T044) sign in through the US1
  sign-in page, so finish US1 first or stub `signIn` with MSW + `startSession` in that test.
- **US3 (Phase 5)**: depends on Foundational and US1 (`signIn`, `schemas.ts`, `authErrors.ts`,
  `SignInPage` for the `accountReady` notice) and on US2's `GuestOnly`.
- **US4 (Phase 6)**: depends on Foundational and US1 (`AvatarMenu`, `signIn` starts the clock);
  the sign-in notice display comes from US3 (T059).
- **US5 (Phase 7)**: depends on US1 (header) and US2 (routes, 404).
- **Polish (Phase 8)**: after all desired stories.

### Story completion order

```text
Setup → Foundational → US1 (P1, MVP) → US2 (P1) → US3 (P2) → US4 (P2) → US5 (P3) → Polish
                                     ↘ US4 can start after US1 in parallel with US2/US3,
                                       merging T059 (notice display) when US3 lands
```

### Within each story

- Tests first and failing; then primitives and `shared/api/auth` functions; then hooks; then
  components and pages; then route wiring.
- Same-file tasks run sequentially: `src/app/routes.tsx` (T036 → T048 → T062),
  `src/app/AppLayout.tsx` (T038 → T049 → T050 → T068 → T070), `src/features/auth/index.ts`
  (T036 → T062 → T068), `src/shared/api/auth/index.ts` (T029 → T057 → T066),
  `src/shared/ui/icons.tsx` (T030 → T045), `schemas.ts` and `authErrors.ts` (US1 → US3).

---

## Parallel opportunities

### Setup and Foundational

```text
T002, T003                        # different files
T006+T007, T013, T014, T017, T018+T019, T020   # after T005/T009 where they use the new store API
```

### User Story 1

```text
Tests:  T022, T023, T024, T025, T026, T027, T028
Impl:   T030 (Alert), T031 (AvatarMenu), T032 (schemas), T033 (authErrors + authKeys)
then:   T029 → T034 → T035 → T036;  T037 → T038 → T039
```

### User Story 2

```text
Tests:  T040, T041, T042, T043
Impl:   T045 (NoAccessState), T046 (guards), T047 (placeholder pages)
then:   T048 → T049 → T050 → T051
```

### User Story 3

```text
Tests:  T052, T053, T054, T055, T056
then:   T057 → T058 → T059 → T060 → T061 → T062
```

### User Story 4

```text
Tests:  T063, T064, T065
then:   T066 → T067 → T068
```

### Polish

```text
T073, T074, T075, T076, T077, T078   # different files
```

---

## Implementation strategy

### MVP first (User Story 1)

1. Phase 1 Setup → Phase 2 Foundational (`npm run check` green).
2. Phase 3 US1: sign in and header by role.
3. **Stop and validate**: SignInPage and AppLayout tests, manual scenarios 2, 3, 6 and 10 in
   quickstart.md.

### Incremental delivery

1. Foundation → US1 (MVP: sign in, header).
2. - US2: protected routes, deep links, no-access state (completes both P1 stories).
3. - US3: registration.
4. - US4: sign-out, renewal, expiry, session-ended notice.
5. - US5: assistant placeholder, 360 px, Lighthouse URL.
6. Polish: e2e, styleguide, docs, constitution PATCH, final gates, PR with screenshots.

Each checkpoint keeps `npm run check` green, so the branch is releasable at every story boundary.

---

## Notes

- [P] = different files and no dependency on an incomplete task.
- The token never leaves `src/shared/api` and `src/shared/store/session.ts`; T017's lint rule
  enforces it for `features` and `app`.
- Never retry `login`, `register`, `refresh` or `logout`; only `getMe` is a safe read.
- Commit after each task or logical group; squash-merge the PR referencing US-01.
