# Quickstart: validating US-01

How to prove the story works, automatically and by hand. Expected copy, routes and states are in
[contracts/ui.md](contracts/ui.md); session behaviour in [data-model.md](data-model.md).

## Prerequisites

- Node from `.nvmrc`, then `npm ci`.
- For the manual checks against real services: `ecommerce-infra` compose stack running (gateway
  on `http://localhost:8090`), with `ADMIN_EMAIL` / `ADMIN_PASSWORD` set in its environment for
  the Identity admin seed (see the README section "Signing in locally"). Never commit them.

## Automated

```bash
npm run check   # lint (incl. token-import restrictions), format, typecheck, tests + coverage, build + budgets
npm run e2e     # Playwright against the production build, Identity mocked with page.route
```

Expected:

- All five gates pass; coverage ≥ 80% lines on `src/features` and `src/shared`.
- Bundle check: initial ≤ 200 kB gzipped, `auth`, `admin`, `orders`, `cart`, `notifications`
  chunks each ≤ 100 kB.
- `e2e/auth.spec.ts` and `e2e/smoke.spec.ts` green, no serious or critical axe violations.

Focused runs while developing:

```bash
npx vitest run src/shared/api/auth           # sign-in orchestration, session clock, end session
npx vitest run src/shared/lib/returnPath.test.ts
npx vitest run src/features/auth
npx playwright test e2e/auth.spec.ts
```

## Manual scenarios (`npm run dev`, http://localhost:5173)

| #   | Steps                                                                                                               | Expected                                                                                           | Spec                 |
| --- | ------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------- | -------------------- |
| 1   | Gateway stopped. Open `/` and `/sign-in` at 360 px wide. Tab through.                                               | Shell and form render within 2 s; skip link first; no horizontal scroll; visible focus everywhere. | US5, FR-022, SC-008  |
| 2   | Gateway stopped. Submit valid-looking credentials.                                                                  | "We couldn't reach the service…" alert, focused; button enabled again.                             | US1.5                |
| 3   | Submit an empty form, then a malformed email.                                                                       | No request in the Network tab; messages next to fields; focus on first invalid field.              | US1.3                |
| 4   | Register a new account at `/register` with a fake email (e.g. `you+1@example.test`).                                | Signed in as customer; avatar initials; "Orders", no "Admin".                                      | US3.1, SC-006        |
| 5   | Register the same email again (sign out first).                                                                     | "An account may already exist…" with a "Sign in" link.                                             | US3.3                |
| 6   | Sign in with a wrong password, then with an unknown email.                                                          | Identical message both times; email kept.                                                          | US1.2, SC-003        |
| 7   | Signed out, open `/orders?page=2#top`; sign in.                                                                     | Lands on `/orders?page=2#top`.                                                                     | US2.1, SC-002        |
| 8   | Open `/sign-in?returnTo=https://evil.example`, `?returnTo=//evil.example`, `?returnTo=/sign-in`; sign in each time. | Lands on `/`.                                                                                      | US2.2, FR-014        |
| 9   | As customer open `/admin`.                                                                                          | "You do not have access" + "Go to the home page"; no `/admin` chunk request beyond the guard.      | US2.4                |
| 10  | Sign in as the seeded admin.                                                                                        | "Admin" link; `/admin` shows the placeholder.                                                      | US1.6, US2.5         |
| 11  | Keyboard only: Tab to the avatar, Enter, ArrowDown, Escape; reopen, choose "Sign out".                              | Menu behaves per contract; "You're signed out" toast; home; header shows "Sign in".                | US4.1, US4.6         |
| 12  | Sign in, reload.                                                                                                    | Signed out, no error, no "session ended" message.                                                  | US4.2                |
| 13  | Sign in; in DevTools stop the Identity container or revoke via an admin disabling the user, then trigger a request. | One redirect to sign-in with return path; "Your session ended…" shown once; gone on next visit.    | US4.3, US4.4, SC-005 |
| 14  | With `JWT_ACCESS_TTL_SECONDS=120` in infra, sign in and wait ~1 min with the tab open.                              | One `POST /api/identity/auth/refresh` about a minute before expiry; session continues.             | FR-018               |
| 15  | Same TTL, sign in, block `refresh` in DevTools (request blocking), wait 2 min.                                      | Session ends at expiry with the single message; refresh was attempted once, not retried.           | FR-017, FR-018       |
| 16  | Inspect Application → Storage and the URL during all of the above.                                                  | No token, email or password in local/session storage, cookies or the URL.                          | FR-009, SC-004       |

## Documentation checks

- `README.md` has "Signing in locally" with no password.
- ADR 0001 has the US-01 amendment; `docs/api-assumptions.md` has A-10, A-11 and the refresh
  decision under **Resolved**.
- `docs/design-system.md` and `/styleguide` show `AvatarMenu`, `Alert`, `NoAccessState` and the
  updated `AppHeader`.
