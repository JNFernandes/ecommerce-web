# Data model: US-01 App shell and authentication

Client-side state only; nothing is persisted. Every entity lives in memory and is gone after a
reload or in a new tab (FR-009). Field names of API payloads are exactly those of
`ecommerce-identity/README.md`; see [contracts/identity-api.md](contracts/identity-api.md).

## Session (`src/shared/store/session.ts`)

The single in-memory session. Readable in full only by `src/shared/api` (lint-enforced, research
R1); components see `SessionView`.

| Field         | Type                                  | Notes                                                                              |
| ------------- | ------------------------------------- | ---------------------------------------------------------------------------------- |
| `status`      | `'signedOut' \| 'active' \| 'ending'` | See state machine below                                                            |
| `credentials` | `Credentials \| null`                 | Non-null only while `active`                                                       |
| `profile`     | `SessionProfile \| null`              | Non-null while `active` and `ending`                                               |
| `epoch`       | `number`                              | Incremented on every start and end; stale async results compare it before applying |
| `abort`       | `AbortController`                     | One per epoch; aborted when the session ends (research R6)                         |

### Credentials

| Field          | Type                | Rule                                                                                    |
| -------------- | ------------------- | --------------------------------------------------------------------------------------- |
| `accessToken`  | `string`            | Non-empty; sent only as `Authorization: Bearer`; never logged                           |
| `refreshToken` | `string`            | Non-empty, ≤ 512 chars; single use; replaced on every renewal and never presented twice |
| `expiresAt`    | `number` (epoch ms) | `receivedAt + expiresIn × 1000` on the client clock                                     |
| `renewAt`      | `number` (epoch ms) | `expiresAt − min(60 000, expiresIn × 500)`                                              |

### State machine

```text
              signIn / registerAndSignIn
              (login ok AND /users/me ok AND epoch unchanged)
 ┌───────────┐ ───────────────────────────────────────────────▶ ┌────────┐
 │ signedOut │                                                   │ active │◀─┐ renew ok:
 └───────────┘ ◀───────────────┐                                 └────────┘──┘ new credentials,
       ▲                       │ navigation done:                    │          same profile
       │                       │ profile = null,                     │
       │                       │ onSessionEnd listeners run          │ endSession(reason)
       │                 ┌──────────┐                                │ reason ∈ signedOut |
       └─────────────────│  ending  │◀───────────────────────────────┘ unauthorized | expired
                         └──────────┘   credentials = null, abort(), timers cancelled, epoch+1
```

- `endSession` runs only from `active` (exactly once per session, SC-005).
- `unauthorized` triggers: any `401` on an `auth: 'session'` request, GraphQL `UNAUTHENTICATED`,
  renewal answered `401`.
- `expired` triggers: the expiry timer, `checkClock()` on focus/visibility, or a request built
  after `expiresAt`.
- Renewal failures other than `401` leave the session `active` until `expired`.

### SessionView (what components see)

| Field             | Type                            |
| ----------------- | ------------------------------- |
| `isAuthenticated` | `status === 'active'`           |
| `status`          | as above (guards need `ending`) |
| `profile`         | `SessionProfile \| null`        |

## SessionProfile

Built from a validated `GET /identity/users/me` response (FR-008); the only source of identity
and roles in the UI.

| Field        | Source       | Rule                                                                                                |
| ------------ | ------------ | --------------------------------------------------------------------------------------------------- |
| `userId`     | `id`         | non-empty string                                                                                    |
| `name`       | `name`       | string (display only; rendered as text)                                                             |
| `email`      | `email`      | string (display only; never logged)                                                                 |
| `roles`      | `roles`      | API: `string[]`; kept: only `CUSTOMER`, `ADMIN`; unknown values dropped and counted in a `warn` log |
| `customerId` | `customerId` | optional; absent for users who never held `CUSTOMER`                                                |

Derived: `initials = initialsOf(name)`; `isAdmin = roles.includes('ADMIN')`. `status` and
`createdAt` from the response are validated as strings and not kept.

## Return path

| Rule                                                                                                                                           | Result                                    |
| ---------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------- |
| Not starting with `/`; starting with `//`; containing `\`; containing a control character (U+0000–U+001F, U+007F); resolving to another origin | `/`                                       |
| Pathname `/sign-in` or `/register` (case-insensitive, optional trailing slash)                                                                 | `/`                                       |
| Matches only the catch-all (`*`) route                                                                                                         | `/` (checked in `app` with `matchRoutes`) |
| Otherwise                                                                                                                                      | `pathname + search + hash` as given       |

Carried in the URL as `?returnTo=<encoded path>` on `/sign-in` and `/register`; omitted when it
is `/`.

## Sign-in notice (`src/shared/store/ui.ts`)

`signInNotice: SignInNotice | null`, memory only, consumed by the sign-in screen.

| Kind           | Set by                                       | Shows                                                        | Extra                                  |
| -------------- | -------------------------------------------- | ------------------------------------------------------------ | -------------------------------------- |
| `sessionEnded` | `endSession('unauthorized' \| 'expired')`    | "Your session ended. Sign in to continue." (info `Alert`)    | —                                      |
| `accountReady` | register succeeded, automatic sign-in failed | "Your account is ready. Sign in to continue." (info `Alert`) | `email`: prefilled, never the password |

Cleared when the sign-in screen unmounts, after a successful sign-in, and on sign-out.
`endSession('signedOut')` never sets it.

## Form values (local to the form, never stored elsewhere or logged)

| Form     | Field      | Validation (on blur and submit)          | Message                                                                                                  |
| -------- | ---------- | ---------------------------------------- | -------------------------------------------------------------------------------------------------------- |
| Sign in  | `email`    | trim → valid email                       | "Enter your email address" (empty) / "Enter an email address like name@example.com"                      |
| Sign in  | `password` | not empty                                | "Enter your password"                                                                                    |
| Register | `name`     | trim → 1–100 chars                       | "Enter your name" / "Use 100 characters or fewer"                                                        |
| Register | `email`    | as sign-in                               | as sign-in                                                                                               |
| Register | `password` | 10–128 chars; ≠ email (case-insensitive) | "Use at least 10 characters" / "Use 128 characters or fewer" / "Choose a password that isn't your email" |

Request bodies: sign-in `{ email: trimmed, password: as typed }`; register
`{ email: trimmed, name: trimmed, password: as typed }`.

## Route classes

| Path             | Class                   | Guard                                     | Chunk           |
| ---------------- | ----------------------- | ----------------------------------------- | --------------- |
| `/`              | public                  | —                                         | `home`          |
| `/sign-in`       | public, guest only      | `GuestOnly`                               | `auth`          |
| `/register`      | public, guest only      | `GuestOnly`                               | `auth`          |
| `/orders`        | authenticated           | `RequireSession`                          | `orders`        |
| `/cart`          | authenticated           | `RequireSession`                          | `cart`          |
| `/notifications` | authenticated           | `RequireSession`                          | `notifications` |
| `/admin`         | administrator           | `RequireSession` → `RequireRole('ADMIN')` | `admin`         |
| `/styleguide`    | public, dev builds only | —                                         | `styleguide`    |
| `*`              | public (404)            | —                                         | initial         |

## Toasts (existing `ToastMessage`)

| Event             | Tone      | Title               |
| ----------------- | --------- | ------------------- |
| Sign-out finished | `success` | "You're signed out" |
