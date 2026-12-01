# Implementation Plan: US-01 App shell and authentication

**Branch**: `feature/US-01-app-shell-auth` | **Date**: 2026-11-30 | **Spec**: [spec.md](spec.md)

**Input**: Feature specification from `specs/001-app-shell-auth/spec.md`

## Summary

Visitors can register, sign in and sign out; the app knows who they are from Identity's
`GET /users/me`; protected routes redirect to sign-in and return to the exact path; the header
reflects the session with an avatar menu, role-based navigation and placeholders for cart,
notifications and the assistant.

Technical approach: every flow that touches credentials lives in `src/shared/api/auth` and
returns only the confirmed profile, so tokens never reach `features` (lint-enforced). The
in-memory session store becomes a small state machine (`signedOut → active → ending →
signedOut`) with a per-session epoch and abort controller; a single `endSession` function handles
sign-out, `401` and expiry, dropping credentials at once and clearing the view after navigation.
A session clock renews access once, single-flight, about a minute before expiry, never retries,
and re-checks on tab visibility. Route guards are layout components in `app`. Three primitives
are added (`AvatarMenu`, `Alert`, `NoAccessState`) and `AppHeader` changes. No new dependencies.

Details: [research.md](research.md) · [data-model.md](data-model.md) ·
[contracts/](contracts/) · [quickstart.md](quickstart.md).

## Technical Context

**Language/Version**: TypeScript ~6.0 (strict, `noUncheckedIndexedAccess`), Node ≥ 24 (`.nvmrc`)

**Primary Dependencies**: React 19, React Router 8 (data router, lazy routes), TanStack Query 5,
Zustand 5, React Hook Form 7 + `@hookform/resolvers`, zod 4, Tailwind CSS 4 — all already
installed; no new runtime dependency.

**Storage**: N/A — memory only (session store, UI store). No browser storage, cookies or URL
state for credentials or personal data.

**Testing**: Vitest + Testing Library + vitest-axe + MSW (unit, component, hook, contract);
Playwright + `@axe-core/playwright` (e2e on the production build with `page.route` mocks);
Lighthouse CI (adds `/sign-in`).

**Target Platform**: Evergreen desktop and mobile browsers, served same-origin behind the gateway
(`/api` → `http://localhost:8090` in development).

**Project Type**: Single-page web application (frontend only; the APIs belong to other repos).

**Performance Goals**: Initial JS ≤ 200 kB gzipped; each lazy chunk ≤ 100 kB; Lighthouse
performance ≥ 90, accessibility ≥ 95, CLS ≤ 0.1; shell and sign-in visible ≤ 2 s cold with no
backend (SC-008); feedback ≤ 100 ms.

**Constraints**: Tokens in memory only; one central end-of-session handler; renewal never retried
and single-flight; every request with timeout and abort; validate every response with zod; WCAG
2.2 AA; 44×44 px targets; no horizontal scroll from 360 px.

**Scale/Scope**: 7 routes touched (2 forms, 4 placeholders, 404), 5 Identity endpoints, 3 new
primitives + 1 changed, 4 new feature folders (`auth` and the `orders`, `cart`,
`notifications`, `admin` placeholders).

## Constitution Check

_GATE: Must pass before Phase 0 research. Re-checked after Phase 1 design (below)._

| #    | Principle               | How this plan complies                                                                                                                                                                                                                                                                                                                                                                                                 | Status                                       |
| ---- | ----------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------- |
| I    | Layered architecture    | Guards and layout in `app`; screens, forms and hooks in `features/auth`; credential flows in `shared/api/auth`; no feature-to-feature imports (`AppLayout` composes `features/auth`'s `useSignOut`). Components render only; `useSignIn`, `useRegister`, `useSignOut` own mutations and navigation. One key factory per feature (`authKeys`).                                                                          | ✅ (see Complexity Tracking for the profile) |
| II   | Security first          | Credentials only in `shared/store/session` memory; `getAccessToken`/`getRefreshToken` and token-returning Identity calls lint-restricted to `shared/api`. Single `endSession`/`handleUnauthorized`. Return paths validated (extended for `/sign-in`, `/register`, unknown routes). Text rendered as text. Renewal follows Identity's documented flow exactly (no retry, single-flight); reload still ends the session. | ✅                                           |
| III  | Assistant               | Only a placeholder dialog; no transport changes.                                                                                                                                                                                                                                                                                                                                                                       | ✅ N/A                                       |
| IV   | Reliability             | Every request has timeout + abort; session requests linked to the session abort signal; login/register/refresh/logout never retried; double submission blocked; route error boundaries on every new route; shell and sign-in render with no backend.                                                                                                                                                                   | ✅                                           |
| V    | API contracts           | Five documented Identity endpoints only ([contracts/identity-api.md](contracts/identity-api.md)); zod on every 2xx; errors via `ApiError` only; `expiresIn` unit and logout routing recorded as A-10, A-11. Unknown roles dropped, never crash.                                                                                                                                                                        | ✅                                           |
| VI   | Design system           | New `AvatarMenu`, `Alert`, `NoAccessState`; changed `AppHeader`; all with tests, styleguide entries and `docs/design-system.md` in the same PR. Tokens only. Status uses colour + icon + words.                                                                                                                                                                                                                        | ✅                                           |
| VII  | UX quality              | Four states per screen ([contracts/ui.md](contracts/ui.md)); copy in sentence case; forms validate on blur/submit, focus first invalid field; toasts ≥ 5 s; `aria-current`; deep links after sign-in; 404 way home.                                                                                                                                                                                                    | ✅                                           |
| VIII | Accessibility           | Menu-button pattern with full keyboard; focus to `h1` on route change; assertive alerts only for blocking form errors; axe in every component test and e2e; 44×44 px.                                                                                                                                                                                                                                                  | ✅                                           |
| IX   | Performance             | All routes lazy; `admin`, `auth` and placeholders are separate chunks; no new dependency; budget check in build; `zod/mini` fallback if initial grows too much.                                                                                                                                                                                                                                                        | ✅                                           |
| X    | Observability & privacy | Logger only; logs carry statuses and counts, never tokens, emails, names or form values; fixtures obviously fake.                                                                                                                                                                                                                                                                                                      | ✅                                           |
| XI   | Coverage                | Unit/component/hook tests with happy + error/edge cases for every new module; 80% gate.                                                                                                                                                                                                                                                                                                                                | ✅                                           |
| XII  | Testing strategy        | Four layers: unit (returnPath, initials, session store, clock with fake timers), component/hook (forms, guards, primitives with axe), contract (identity schemas vs README fixtures), e2e (sign in, admin sign-in, sign-out, session end). No sleeps; role/name queries; `should_…` names.                                                                                                                             | ✅                                           |
| XIII | Branching               | On `feature/US-01-app-shell-auth`; commits `feat(US-01): …`, `test(US-01): …`, `docs(US-01): …`; PR with screenshots.                                                                                                                                                                                                                                                                                                  | ✅                                           |
| XIV  | Build integrity         | `npm run check` after every task; no `any`, no bare disables.                                                                                                                                                                                                                                                                                                                                                          | ✅                                           |
| Docs | Documentation standards | ADR 0001 amendment; api-assumptions A-10/A-11 and refresh moved to Resolved; README "Signing in locally"; `src/features/README.md` updated; doc comments on new shared modules. Constitution `TODO(REFRESH_FLOW)` removal proposed as a PATCH amendment (1.0.1) through the amendment procedure.                                                                                                                       | ✅                                           |

**Result**: PASS. One justified tension recorded under Complexity Tracking.

**Post-design re-check (after Phase 1)**: PASS. The contracts add no endpoint beyond the README,
the session module keeps credentials inside `shared/api` + `shared/store/session`, and every new
screen in [contracts/ui.md](contracts/ui.md) lists its four states.

## Project Structure

### Documentation (this feature)

```text
specs/001-app-shell-auth/
├── spec.md
├── plan.md                    # this file
├── research.md                # Phase 0: R1–R17 decisions
├── data-model.md              # Phase 1: session state machine, profile, return path, notices
├── quickstart.md              # Phase 1: automated and manual validation
├── contracts/
│   ├── identity-api.md        # the five Identity endpoints as consumed
│   ├── session-module.md      # shared/api/auth, unauthorized, session store, ui store
│   └── ui.md                  # routes, titles, copy, header and primitive props
├── checklists/requirements.md
└── tasks.md                   # Phase 2 (/speckit-tasks)
```

### Source code (repository root)

```text
src/
├── app/
│   ├── App.tsx                      # CHANGE: setSessionNavigator (awaits router.navigate);
│   │                                #         onSessionEnd → cancelQueries + clear
│   ├── AppLayout.tsx                # CHANGE: account header, nav by role, assistant dialog,
│   │                                #         route-loading skeleton, useRouteFocus
│   ├── routes.tsx                   # CHANGE: route classes, guards, lazy feature routes
│   ├── useRouteFocus.ts             # NEW: focus main h1 after route changes
│   ├── resolveReturnPath.ts         # NEW: safeReturnPath + matchRoutes (unknown → '/')
│   └── guards/
│       ├── RequireSession.tsx       # NEW
│       ├── RequireRole.tsx          # NEW (renders NoAccessState)
│       └── GuestOnly.tsx            # NEW
├── features/
│   ├── auth/
│   │   ├── index.ts                 # public: SignInPage, RegisterPage, useSignOut, authKeys
│   │   ├── authKeys.ts
│   │   ├── schemas.ts               # sign-in and register form schemas
│   │   ├── authErrors.ts            # ApiError → copy (research R12)
│   │   ├── hooks/useSignIn.ts, useRegister.ts, useSignOut.ts, useSignInNotice.ts
│   │   ├── components/SignInForm.tsx, RegisterForm.tsx
│   │   ├── SignInPage.tsx, RegisterPage.tsx
│   │   └── *.test.ts(x)
│   ├── orders/OrdersPage.tsx        # NEW placeholder (empty state)
│   ├── cart/CartPage.tsx            # NEW placeholder
│   ├── notifications/NotificationsPage.tsx  # NEW placeholder
│   └── admin/AdminPage.tsx          # NEW placeholder (lazy chunk)
└── shared/
    ├── api/
    │   ├── client.ts                # CHANGE: `auth` option, session signal, clock check
    │   ├── sse.ts                   # CHANGE: session signal
    │   ├── unauthorized.ts          # CHANGE: endSession, setSessionNavigator, REGISTER_PATH
    │   ├── services/identity.ts     # CHANGE: schemas + login, register, getMe, refresh, logout
    │   ├── services/identity.contract.test.ts  # NEW
    │   └── auth/
    │       ├── index.ts             # NEW public: signIn, registerAndSignIn, signOut
    │       ├── signIn.ts            # NEW orchestration
    │       ├── sessionClock.ts      # NEW renewal/expiry timers, single-flight renew
    │       └── *.test.ts
    ├── store/
    │   ├── session.ts               # CHANGE: status machine, credentials, epoch, abort, listeners
    │   └── ui.ts                    # CHANGE: signInNotice
    ├── lib/
    │   ├── returnPath.ts            # CHANGE: reject /sign-in, /register
    │   └── initials.ts              # NEW
    ├── ui/
    │   ├── AppHeader.tsx            # CHANGE: account prop, AvatarMenu, signed-out minimal
    │   ├── AvatarMenu.tsx           # NEW
    │   ├── Alert.tsx                # NEW
    │   ├── NoAccessState.tsx        # NEW
    │   └── icons.tsx                # CHANGE: LockIcon, InfoIcon (if missing)
    └── test/
        └── handlers/identity.ts     # NEW MSW handlers + fake fixtures

e2e/auth.spec.ts                     # NEW
eslint.config.js                     # CHANGE: no-restricted-imports for credential APIs
lighthouserc.json                    # CHANGE: add /sign-in
docs/adr/0001-…md                    # CHANGE: US-01 amendment
docs/api-assumptions.md              # CHANGE: A-10, A-11, Resolved
docs/design-system.md                # CHANGE: three primitives, header
src/app/styleguide/StyleguidePage.tsx  # CHANGE: new entries
README.md                            # CHANGE: "Signing in locally"
src/features/README.md               # CHANGE: features now present
.specify/memory/constitution.md      # PROPOSED PATCH 1.0.1: TODO(REFRESH_FLOW) resolved
```

**Structure Decision**: The existing single-project layout (`app → features → shared`) is kept.
US-01 adds the `auth` feature and placeholder pages in their future features (`orders`, `cart`,
`notifications`, `admin`) so later stories fill them in place; credential handling goes into a
new `shared/api/auth` folder because both the app shell (sign-out, session clock) and the `auth`
feature need it and tokens must stay below `features`.

## Delivery order (input for /speckit-tasks)

1. **Foundation (blocks all stories)**: session store state machine + tests; client `auth` mode
   and session signal; `endSession` + navigator; Identity schemas, functions and contract tests;
   MSW handlers; ESLint restriction; `returnPath` extension; `initialsOf`.
2. **US1 Sign in (P1)**: `signIn` orchestration; `Alert`; sign-in form, hook, page; error copy;
   `AvatarMenu` + `AppHeader` change (display only); nav by role.
3. **US2 Protected routes (P1)**: guards, `NoAccessState`, placeholder pages, route table,
   `resolveReturnPath`, `useRouteFocus`, route-loading skeleton.
4. **US3 Register (P2)**: `registerAndSignIn`; register form, hook, page; `accountReady` notice.
5. **US4 Sign out and session end (P2)**: `signOut` + logout; `useSignOut`; query cache clearing;
   `sessionEnded` notice; session clock (renewal, expiry, visibility).
6. **US5 Shell (P3)**: assistant placeholder dialog; 360 px and keyboard pass; Lighthouse URL.
7. **Polish**: e2e `auth.spec.ts`; styleguide; design-system doc; ADR amendment; api
   assumptions; README; constitution PATCH proposal; full `npm run check` + `npm run e2e`.

## Complexity Tracking

| Violation                                                                                                                             | Why needed                                                                                                                                                                                                                                                                                                                                     | Simpler alternative rejected because                                                                                                                                                                         |
| ------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| The confirmed profile (from `GET /users/me`, server state) is kept in the Zustand session store, not in TanStack Query (principle I). | The profile is the identity bound to the in-memory credentials: the session must start only when both exist (FR-008) and end atomically with them (FR-011, research R3). One store makes start and the two-phase end single transitions that guards can read synchronously. Established by ADR 0001; the profile is never refetched or cached. | A `['auth','me']` query would make guards depend on query status, could flip the header to signed out on a background refetch error, and `queryClient.clear()` at sign-out would race the guards' redirects. |
