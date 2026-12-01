# Feature Specification: US-01 App shell and authentication

**Feature Branch**: `feature/US-01-app-shell-auth`

**Created**: 2026-11-30

**Status**: Draft

**Input**: User description: "US-01 App shell and authentication. A visitor can register and sign in,
the app knows who they are, protected routes redirect to sign-in and bring them back, and the
header reflects their session. This is the base every later story builds on." (full request in the
`/speckit-specify` invocation: screens, session, route protection, 401 handling, four states,
accessibility, tests, docs, non-goals, constraints and acceptance).

## Clarifications

### Session 2026-11-30

- Q: Should US-01 renew access in memory before it expires, or defer renewal so people sign in
  again after 15 minutes? → A: Renew in memory: keep the renewal credential in memory only, renew
  once about a minute before expiry, single-flight, never retry; sign-out asks Identity to revoke
  the session. A reload still ends the session. ADR 0001 gets an amendment note and
  `TODO(REFRESH_FLOW)` is resolved by this story.

## User Scenarios & Testing _(mandatory)_

### User Story 1 - Sign in and see who I am (Priority: P1)

A person with an account opens the app, signs in with their email and password, and the header
shows that they are signed in: their avatar with initials, the navigation for their role, the
cart and notifications placeholders and the assistant button. A wrong email or password shows a
helpful message that does not reveal whether the email has an account.

**Why this priority**: Every later story (orders, cart, notifications, assistant, admin) needs a
signed-in person. Without sign-in nothing else can be built or demonstrated.

**Independent Test**: With the gateway running and a known account, sign in from `/sign-in` and
check the header; try a wrong password and check the message.

**Acceptance Scenarios**:

1. **Given** a visitor on the sign-in screen, **When** they enter a valid email and password and
   choose "Sign in", **Then** they are signed in, taken home (or to their return path), and the
   header shows their avatar instead of "Sign in".
2. **Given** a visitor on the sign-in screen, **When** they enter a wrong password or an unknown
   email, **Then** the same message appears in both cases ("That email and password don't match.
   Check them and try again."), it is announced, focus moves to it, and what they typed in the
   email field is kept.
3. **Given** a visitor who submits the form with an empty or badly formed email or an empty
   password, **When** they choose "Sign in", **Then** no request is sent, each invalid field shows
   its message next to it, and focus moves to the first invalid field.
4. **Given** a sign-in request in flight, **When** the visitor looks at the form, **Then** the
   submit button is disabled and shows progress, and it becomes available again as soon as the
   request ends, whatever the outcome.
5. **Given** the backend is unreachable or times out, **When** the visitor signs in, **Then** a
   message says the app could not reach the service and to check the connection and try again;
   a server error has its own message ("Something went wrong on our side. Try again in a
   moment."), and too many attempts have their own ("Too many attempts. Wait a minute and try
   again.").
6. **Given** a signed-in customer, **When** they look at the header, **Then** they do not see an
   "Admin" link; **Given** a signed-in administrator, **Then** they do.

---

### User Story 2 - Protected pages send me to sign in and bring me back (Priority: P1)

A visitor who opens a page that needs an account (for example `/orders`, from a bookmark or a
link) is sent to the sign-in screen and, after signing in, lands on exactly the page they asked
for, including its query and fragment. Only paths inside this app are honoured as return paths.

**Why this priority**: Deep links to orders and products after sign-in are a constitutional
requirement (principle VII) and every protected story relies on this redirect.

**Independent Test**: While signed out, open `/orders?page=2`; sign in; check the URL is
`/orders?page=2`. Open `/sign-in?returnTo=https://evil.example` and sign in; check you land on
the home page.

**Acceptance Scenarios**:

1. **Given** a signed-out visitor, **When** they open `/orders`, **Then** they are taken to the
   sign-in screen with the return path kept, and after signing in they land on `/orders`.
2. **Given** a return path that is absolute, protocol-relative, contains backslashes or control
   characters, or points to the sign-in or register screens, **When** sign-in succeeds, **Then**
   the person lands on the home page.
3. **Given** a signed-in person, **When** they open `/sign-in` or `/register`, **Then** they are
   taken to their return path or home instead of seeing the form again.
4. **Given** a signed-in customer, **When** they open `/admin`, **Then** they see a "You do not
   have access" state that explains the page is for administrators and offers a way home, and the
   page makes no admin data requests.
5. **Given** a signed-in administrator, **When** they open `/admin`, **Then** they see the admin
   placeholder page.
6. **Given** any route change, **When** the new page renders, **Then** focus moves to the new
   page's main heading and the page title changes, so screen-reader users know where they are.

---

### User Story 3 - Create an account (Priority: P2)

A visitor creates a customer account with their name, email and password, and is signed in right
away, landing on their return path or home.

**Why this priority**: Needed for new customers, but the platform can be demonstrated with
existing accounts first.

**Independent Test**: From `/register`, create an account with a new email; check you are signed
in as a customer. Try the same email again; check the message.

**Acceptance Scenarios**:

1. **Given** a visitor on the register screen, **When** they enter a name, a new email and a
   valid password and choose "Create account", **Then** the account is created, they are signed
   in with it, and they land on their return path or home.
2. **Given** invalid input (empty or over-long name, badly formed email, password shorter than 10
   or longer than 128 characters, or a password equal to the email), **When** they submit,
   **Then** no request is sent, each field shows a message saying what is needed, and focus moves
   to the first invalid field.
3. **Given** an email that already has an account, **When** they submit, **Then** a message says
   an account may already exist for that email and offers "Sign in" (keeping the return path) or
   using another email.
4. **Given** the account was created but the automatic sign-in fails, **When** that happens,
   **Then** the person is taken to the sign-in screen with the message "Your account is ready.
   Sign in to continue." and their email filled in.
5. **Given** network failure, timeout, server error or too many attempts, **When** they submit,
   **Then** the same distinct messages as for sign-in appear.

---

### User Story 4 - Sign out, and sessions that end cleanly (Priority: P2)

A signed-in person opens the avatar menu and chooses "Sign out": they are signed out at once,
nothing from their session stays visible, and they see a confirmation. A session that ends on its
own (expiry, or the server refusing the session) sends them to sign-in with one clear message.
Reloading the page ends the session.

**Why this priority**: Security baseline (constitution principle II); also required by the
acceptance criteria.

**Independent Test**: Sign in, open the avatar menu with the keyboard, choose "Sign out"; check
the header shows "Sign in" and protected pages redirect. Sign in again and reload; check you are
signed out. Simulate an expired session; check the sign-in message appears once.

**Acceptance Scenarios**:

1. **Given** a signed-in person, **When** they choose "Sign out" in the avatar menu, **Then** the
   session ends immediately, all data loaded for them is discarded, they land on the home page,
   and a toast says "You're signed out".
2. **Given** a signed-in person, **When** they reload the page or open the app in a new tab,
   **Then** they are signed out there, with no error and no "session ended" message.
3. **Given** a signed-in person whose session is refused by any service (an authentication
   failure), **When** that happens, possibly on several requests at once, **Then** the session is
   cleared once, they are taken to sign-in with their current location kept as the return path,
   and "Your session ended. Sign in to continue." is shown once.
4. **Given** that message was shown, **When** the person signs in, signs out, or later visits the
   sign-in screen again, **Then** the message does not reappear.
5. **Given** a signed-in person whose access expires (and cannot be renewed, see FR-018),
   **When** the expiry time passes, even while the tab was in the background, **Then** the app
   behaves as signed out at that moment (or on return to the tab), with the same single message
   and return path as in scenario 3.
6. **Given** the avatar menu, **When** it is used by keyboard, **Then** it opens with Enter or
   Space, items are reachable with arrow keys, Escape closes it and returns focus to the avatar.

---

### User Story 5 - App shell that works everywhere (Priority: P3)

Every page shares one shell: skip link, header with wordmark and navigation, main content and the
toast region. It renders without any backend, works from 360 px wide without horizontal
scrolling, and is fully usable by keyboard.

**Why this priority**: Mostly delivered by the bootstrap; this story wires the session into it
and adds the placeholders later stories fill.

**Independent Test**: Load the app with the gateway stopped at 360 px wide; check the shell and
sign-in screen render, navigation is reachable by keyboard and nothing scrolls sideways.

**Acceptance Scenarios**:

1. **Given** a signed-out visitor, **When** any page loads, **Then** the header shows the
   wordmark, the public navigation and a "Sign in" link, and no cart, notifications, assistant or
   avatar controls.
2. **Given** a signed-in person, **When** any page loads, **Then** the header also shows the
   notifications link with a count placeholder of zero, the assistant button, the cart link with a
   count placeholder of zero and the avatar menu; the "Orders" link; and the "Admin" link for
   administrators only. The current page's link is marked as current.
3. **Given** a 360 px wide screen, **When** any page renders, **Then** there is no horizontal page
   scroll and every control keeps a 44×44 px target.
4. **Given** an unknown path, **When** it is opened, **Then** the 404 page offers a way home.

---

### Edge Cases

- A protected-page request that is refused while the person is on the sign-in or register screen
  does not trigger the "session ended" message or a redirect loop.
- Several requests fail authentication at the same moment: the session is cleared and the person
  redirected exactly once; the message appears once.
- The sign-in response arrives after the person has left the sign-in screen: it is discarded and
  starts no session.
- Sign-in succeeds but loading the person's profile fails (network, server error, or an invalid
  response): no session starts, and the sign-in form shows the matching error.
- The profile returns a role the app does not know: it is ignored for display and access, and
  the person is treated as holding only the roles the app knows; a profile with no known role is
  treated as a customer without admin access.
- An administrator without a customer id signs in: everything in this story works; nothing
  requires a customer id yet.
- The response to sign-in, sign-up or the profile does not match the documented shape: it is
  treated as an error ("Something went wrong on our side…"), never partially used, and reported
  through the logger without personal data.
- A service answers "forbidden" for a signed-in person: the person stays signed in and the page
  shows a "You do not have access" state; the session is not cleared.
- The person double-clicks or presses Enter repeatedly on "Sign in" or "Create account": only one
  request is sent.
- Email entered with surrounding spaces or in capitals: accepted (the service normalises it); the
  password is sent exactly as typed.
- The return path is the sign-in or register screen itself, or points back to the 404 page: the
  person lands home instead of looping.
- Sign out while requests are in flight: those requests are cancelled and their results are not
  shown to the next person who signs in on the same tab.

## Requirements _(mandatory)_

### Functional Requirements

**Sign in and register**

- **FR-001**: The app MUST provide a sign-in screen with visible "Email" and "Password" labels, a
  "Sign in" button and a link to create an account, and a register screen with "Name", "Email"
  and "Password" fields, a "Create account" button and a link to sign in. Both links keep the
  return path.
- **FR-002**: Forms MUST validate on blur and on submit (never on every keystroke) against the
  rules Identity documents: email well formed; sign-in password not empty; register name 1–100
  characters after trimming; register password 10–128 characters and not equal to the email.
  Messages appear next to the field, are announced, and on submit focus moves to the first
  invalid field.
- **FR-003**: The submit button MUST be disabled, and show progress, only while its request is in
  flight; a second submission while in flight MUST NOT send a second request.
- **FR-004**: A failed sign-in for any credential reason MUST show one message that does not
  reveal whether the email has an account.
- **FR-005**: Network failure (including timeout), server error, invalid response and too many
  attempts MUST each have their own plain-language message saying what happened and what to do;
  form-level errors MUST be announced assertively and receive focus.
- **FR-006**: A registration refused because the email is in use MUST say an account may already
  exist and offer to sign in with the return path kept.
- **FR-007**: After successful registration the app MUST sign the person in with the same
  credentials and continue as after sign-in; if that sign-in fails it MUST send them to sign-in
  with "Your account is ready. Sign in to continue." and the email prefilled (never the
  password).

**Session**

- **FR-008**: A session MUST start only after both sign-in succeeds and Identity confirms who the
  person is (user id, name, email, roles and, when present, customer id). That confirmed profile
  is the only source of identity and roles in the UI.
- **FR-009**: Session credentials MUST be held in memory only: never in browser storage, cookies
  readable by scripts, the URL, logs, error reports or test fixtures. Reloading the page or
  opening a new tab MUST start signed out, without an error or the "session ended" message.
- **FR-010**: Components MUST NOT have access to session credentials; they see only whether
  someone is signed in and the confirmed profile.
- **FR-011**: Signing out MUST end the session locally at once, cancel in-flight requests, discard
  every piece of data loaded for the person, return to the home page and show "You're signed
  out". When the app holds a renewable session (FR-018), it MUST also ask Identity to revoke it,
  once, without retry and without delaying the local sign-out.

**Route protection**

- **FR-012**: Routes MUST be classed as public (home, sign-in, register, 404, and the styleguide in
  development builds only), authenticated (`/orders` placeholder and the cart and notifications
  placeholders), or administrator-only (`/admin` placeholder).
- **FR-013**: Opening an authenticated or admin route while signed out MUST redirect to sign-in
  with the full requested path (path, query and fragment) as return path; after sign-in or
  registration the person MUST land on exactly that path.
- **FR-014**: Return paths MUST be accepted only when they are relative paths within this app;
  anything else (absolute or protocol-relative URLs, backslashes, control characters, the sign-in
  or register screens) MUST resolve to the home page.
- **FR-015**: A signed-in person without the administrator role who opens `/admin` MUST see a
  "You do not have access" state with a way home. This check is a convenience only; services
  remain the authority, and a "forbidden" response anywhere MUST render the same kind of state
  without ending the session.

**Session end**

- **FR-016**: Every authentication failure from any service MUST be handled by the single
  central handler, which ends the session exactly once, keeps the current location as return
  path and shows "Your session ended. Sign in to continue." on the sign-in screen once. A failed
  sign-in attempt itself MUST NOT trigger it.
- **FR-017**: The app MUST know when the person's access expires, using the expiry Identity
  documents with each issued access, and MUST behave as signed out (as in FR-016) as soon as that
  time passes, including after the tab returns from the background.
- **FR-018**: The app MUST renew access before it expires so a session lasts while the tab stays
  open, under these rules:
  - The renewal credential is held in memory only, with the same protections as the access
    credential (FR-009, FR-010); a reload still ends the session.
  - Renewal happens once, about one minute before access expires (or immediately when the tab
    returns from the background and that moment has passed). Only one renewal may be in flight
    at a time; concurrent triggers share it.
  - A renewal MUST NOT be retried automatically. If it fails because Identity refuses the
    session, the session ends as in FR-016. If it fails for any other reason (network, timeout,
    server error, too many requests), the session continues until access expires and then ends as
    in FR-017.
  - Each successful renewal replaces both credentials and the expiry; the previous renewal
    credential is never used again.
  - Renewal never resends a request that was already refused; an authentication failure on any
    other request still ends the session through the central handler (FR-016).
  - Sessions end at the latest when Identity's maximum session lifetime is reached.

**App shell**

- **FR-019**: The header MUST show the wordmark and navigation on every page. Signed out: "Sign
  in". Signed in: notifications link with a zero-count placeholder, assistant button (opens a
  placeholder saying the assistant is not available yet), cart link with a zero-count placeholder,
  "Orders", "Admin" for administrators only, and an avatar showing the person's initials that
  opens a menu with their name and "Sign out".
- **FR-020**: Navigation MUST mark the current page, and after every route change focus MUST move
  to the new page's main heading and the document title MUST reflect the page.
- **FR-021**: Every screen in this story MUST have loading (shaped skeleton after 300 ms),
  empty, error (cause and fix, retry where sensible) and success states. The placeholder pages'
  success state is an empty state explaining what will appear there.
- **FR-022**: The shell and the sign-in and register screens MUST render with no backend
  reachable.
- **FR-023**: Everything MUST work by keyboard in a logical order with visible focus, meet WCAG 2.2
  AA, keep 44×44 px targets and have no horizontal page scroll from 360 px wide.

**Contracts, privacy and docs**

- **FR-024**: The app MUST use only Identity's documented endpoints and fields and MUST validate
  every response before use; anything unverifiable MUST be recorded in the API assumptions
  document.
- **FR-025**: Passwords, credentials, emails, names and form values MUST NOT appear in logs,
  error reports, test fixtures or screenshots; fixtures MUST be obviously fake.
- **FR-026**: The README MUST gain a "Signing in locally" section explaining how to get a
  customer (register in the app) and an administrator (Identity's startup seed, configured in
  ecommerce-infra) without committing any password. Docs MUST record the renewal decision in the
  session ADR and any primitive change in the design-system document and styleguide.

### Key Entities

- **Session**: whether someone is signed in; the credentials needed to call services (memory
  only, invisible to screens); when access expires; and the single-use credential that renews it
  (memory only).
- **Profile**: who is signed in, as confirmed by Identity: user id, name, email, roles
  (`CUSTOMER`, `ADMIN`), customer id (absent for administrators who never held `CUSTOMER`).
- **Return path**: the in-app location a person asked for before being sent to sign-in; validated
  before use.
- **Session-ended notice**: a one-time flag saying the last session ended on its own, consumed by
  the sign-in screen.

## Success Criteria _(mandatory)_

### Measurable Outcomes

- **SC-001**: A person with an account can go from opening the app to being signed in, with
  their avatar in the header, in under 30 seconds.
- **SC-002**: 100% of protected deep links opened while signed out land on the exact requested
  path after sign-in; 0 return paths outside the app are followed.
- **SC-003**: A wrong email and a wrong password produce identical on-screen messages in 100% of
  attempts.
- **SC-004**: After sign-out or reload, 0 pieces of the previous person's data are visible or
  reachable without signing in again.
- **SC-005**: When a session ends on its own, the "session ended" message appears exactly once per
  ended session, even when several requests fail at once.
- **SC-006**: Customers never see the Admin link; administrators always do.
- **SC-007**: Every screen of this story passes automated accessibility checks with no serious or
  critical violations, and every flow can be completed by keyboard alone at 360 px wide.
- **SC-008**: The shell and the sign-in screen render within 2 seconds on a cold load with the
  backend stopped, and the main routes keep the project's performance (≥ 90) and accessibility
  (≥ 95) scores.

## Assumptions

Verified against `ecommerce-identity/README.md`, `ecommerce-infra/README.md` and
`ecommerce-infra/gateway/dynamic/routes.yml` (2026-11-30):

- **Sign in**: `POST /api/identity/auth/login` with exactly `{ email, password }` → `200`
  `{ accessToken, refreshToken, tokenType: "Bearer", expiresIn }`. Every credential failure
  (unknown email, wrong password, disabled user) is the same `401 invalid credentials`; `400` for
  malformed input; `429` past the rate limit; `5xx` when the database is down.
- **Register**: `POST /api/identity/auth/register` with exactly `{ email, name, password }` →
  `201` `{ id, customerId, email, name, roles, createdAt }`, no token; `400` invalid input; `409`
  `email already registered` (Identity accepts this enumeration trade-off); `429`.
- **Profile**: `GET /api/identity/users/me` → `{ id, customerId?, email, name, roles, status,
createdAt }`; `401` for an invalid or expired token or a user disabled since login.
- **Token claims** (documented): `sub`, `customerId` (absent for admins), `roles`, `iss`, `aud`,
  `iat`, `exp`, `jti`. The browser cannot verify the signature (the gateway does not route the
  key set), so per ADR 0001 identity and roles come from the server-confirmed profile, and the
  expiry comes from the documented `expiresIn` returned with each access token (equal to
  `exp − iat`). The token is not decoded in the browser. The contract tests cover the token
  response and the profile.
- **Refresh and logout exist**: `POST /api/identity/auth/refresh` and `POST
/api/identity/auth/logout`, both with `{ refreshToken }`. Refresh tokens rotate on every use;
  presenting a used one revokes the whole session ("clients must not retry a refresh blindly");
  sessions end after 30 days at most. Logout answers `204` whatever the token's state. Both are
  routed by the gateway. US-01 uses both (FR-011, FR-018); this resolves `TODO(REFRESH_FLOW)` and
  adds an amendment note to ADR 0001.
- **Rate limits**: the gateway allows about 10 sign-in, register or refresh requests per minute
  per client (burst 5), and Identity also limits login per email; past that it answers `429`.
- **Access lifetime**: 15 minutes by default (`JWT_ACCESS_TTL_SECONDS`).
- **No password reset** is documented (only a signed-in password change, which is out of scope),
  so none is built and none is listed as a follow-up for this story.
- **Test users**: the Identity README documents none. A customer is created through registration;
  an administrator through Identity's startup seed (`ADMIN_EMAIL` / `ADMIN_PASSWORD`, set in
  ecommerce-infra). The README section therefore commits no password.
- **Placeholders**: `/orders`, `/cart` and `/notifications` are authenticated placeholder pages
  with empty states; their counts are zero until their stories land. `/admin` is a placeholder.
- **Return after sign-out**: the home page. Customers' `/orders` will be built in a later story.
- **Out of scope**: product pages, cart, "remember me", social login, password reset and change,
  account settings.
- **Dependencies**: the existing bootstrap (HTTP client with timeouts and the central 401
  handler, in-memory session store, return-path validation, `AppHeader`, `TextField`, `Button`,
  `ErrorState`, `EmptyState`, `Toast`, `Dialog`). The avatar menu and the "no access" state are
  expected to extend `AppHeader` and add or reuse a primitive, which updates the design-system
  document and styleguide.
