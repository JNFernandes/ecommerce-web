# Feature Specification: Polish and demo readiness

**Feature Branch**: `feature/US-08-polish-demo-readiness`

**Created**: 2026-12-04

**Status**: Draft

**Input**: User description: "US-08 Polish and demo readiness. Every screen meets the constitution
consistently, the app can be demoed in five minutes by a stranger, and quality is measured in CI
(accessibility, performance, bundle size). No new product features." (full description in the
`/speckit-specify` request of 2026-12-04)

**Source of truth**: `.specify/memory/constitution.md` (principles II, IV, VI–X, XII), the
approved design as recorded in `docs/design-system.md` and the `/styleguide`, the specs of US-01
to US-07 (`specs/001`–`specs/007`), each service README, `ecommerce-infra/README.md` (how to start
the platform, example accounts) and `docs/api-assumptions.md`. This story adds no endpoint, field,
enum or event.

## Starting point (checked on 2026-12-04)

What already exists, so this story completes and verifies rather than rebuilds:

- A skip link ("Skip to content") in the page shell; focus moves to the page heading after a
  pathname change (search-parameter changes keep focus); the header marks the current item with
  `aria-current`.
- A 404 page with a way home; a shared "no access" state used by the admin area; an error
  boundary on every route.
- Page titles are set by some screens only (for example the 404 page and admin order page) and
  without a consistent "Page | Brand" pattern. The brand constant in code is "Shop"; the requested
  title pattern uses "Parcel" (renamed, see Clarifications).
- A Lighthouse CI job on the production build, measuring `/`, `/sign-in` and a product page, with
  the required thresholds; a bundle-size check inside the build; a Playwright job that is
  **non-blocking** (`continue-on-error`).
- The styleguide exists only in development builds.
- Fonts are self-hosted from the package (Latin subsets, four weights).
- No offline banner, no demo guide, no `docs/ui-audit.md` or `docs/demo.md`.

## Clarifications

### Session 2026-12-04

- Q: The requested title pattern is "Orders | Parcel", but the app's brand is "Shop". Rename or
  keep? → A: Rename the product to **Parcel** everywhere (wordmark, page titles, README, demo guide,
  docs and tests), driven by the single brand constant (FR-007).
- Q: `/cart`, `/orders` and `/assistant` need a session and the token is in memory only. Which
  state does the performance audit measure? → A: **Signed out.** Those three runs measure what a
  signed-out visitor gets at those addresses (the sign-in screen reached through the redirect,
  return address preserved); the signed-in screens are covered by the mocked-network accessibility
  sweep and end-to-end tests instead (FR-040).

## User Scenarios & Testing _(mandatory)_

### User Story 1 - A stranger runs the five-minute demo (Priority: P1)

Someone who has never seen the project clones it, follows the README to start the platform and the
web app, turns on demo mode, opens the Demo guide and walks through the full story in about five
minutes: sign in, browse, add to cart, place an order, watch it confirm, ask the assistant a
question, request a cancellation and approve it, and open the admin usage as an administrator.

**Why this priority**: A demo that a stranger can follow is the main goal of the story; every other
piece makes the demo trustworthy.

**Independent Test**: With the platform running and demo mode on, a person unfamiliar with the
project follows only the README and the Demo guide and completes every step without help.

**Acceptance Scenarios**:

1. **Given** demo mode is on, **When** the visitor opens `/demo`, **Then** they see the eight steps
   in order, each with what to do and a short "what to look for" note, and a link to the screen the
   step happens on.
2. **Given** the assistant steps, **When** the visitor presses "Copy prompt" next to a starter
   prompt, **Then** the exact prompt text is copied, the button confirms "Copied" for at least
   2 seconds, and a polite announcement says the prompt was copied; if copying is not possible the
   prompt stays selectable and a message says to copy it by hand.
3. **Given** the Demo guide, **When** it is shown, **Then** it names the example account emails and
   says where their passwords are documented, and it contains no password, token or prefilled
   sign-in value; the sign-in form opened from the guide is empty.
4. **Given** demo mode is off (the default), **When** anyone opens `/demo`, **Then** they get the
   404 page, no link to the guide appears anywhere, and the guide is not part of the shipped bundle.
5. **Given** the README, **When** a stranger reads it, **Then** it lists the features of every story
   (US-01 to US-08), how to start the platform and the app, the scripts, an architecture summary
   with a diagram, the known limitations, and a link to `docs/demo.md`.

---

### User Story 2 - Every screen is consistent and complete (Priority: P1)

Every screen is audited against the design system, UX quality, accessibility and performance
principles. The audit is written down screen by screen and every gap found is fixed, so the app
looks and behaves like one product.

**Why this priority**: The constitution says a screen without its four states is not done; a demo
exposes inconsistencies immediately.

**Independent Test**: Open `docs/ui-audit.md` and check that every listed screen passes every
column, then spot-check three screens against the styleguide and the copy rules.

**Acceptance Scenarios**:

1. **Given** the screen list (shop, product, cart, order placed, orders, order detail,
   notifications and notification detail, assistant, admin overview, admin orders, admin order,
   admin AI usage, sign-in, register, 404, not authorized, styleguide, demo), **When** the audit is
   complete, **Then** `docs/ui-audit.md` has one row per screen with the columns screen, loading,
   empty, error, success, keyboard, 360px, axe and notes, and every cell is a pass (or "not
   applicable" with a reason, for example "no empty state: the 404 page has no data").
2. **Given** any screen, **When** it shows a status, **Then** it uses the shared status badge with
   colour, icon and word, never colour alone.
3. **Given** any screen, **When** its copy is reviewed, **Then** headings and buttons are in
   sentence case, buttons say what happens, the same action keeps the same name through a flow,
   and no placeholder text, fake counts or sample filler remain.
4. **Given** the source, **When** the lint check runs, **Then** it finds no ad-hoc colour, pixel
   size, font stack or inline style, and no console output.
5. **Given** a gap that needs a backend change, **When** it is found, **Then** it is listed as a
   follow-up in `docs/ui-audit.md` (what, which service, why) and is not worked around in the UI.

---

### User Story 3 - Users always know where they are and can get back (Priority: P1)

Every page has a meaningful browser tab title, keyboard users can skip straight to the content and
land on the page heading after navigating, the current navigation item is marked, and wrong
addresses or missing permissions lead to a page with a way back. Deep links survive sign-in and the
browser back button always does what people expect.

**Why this priority**: Orientation problems block keyboard and screen-reader users entirely and
confuse every user during a demo.

**Independent Test**: Navigate the app by keyboard only, check the tab title on each page, open a
deep link while signed out and sign in, and press the browser back button after each step.

**Acceptance Scenarios**:

1. **Given** any route, **When** it is shown, **Then** the browser tab title is "{Page} | Parcel"
   (for example "Orders | Parcel"), and pages about one thing include it (for example
   "Order 2EF4C203 | Parcel"); while the page is loading the title is the page name.
2. **Given** any page, **When** a keyboard user presses Tab once after load, **Then** the first
   focusable element is "Skip to content", which moves focus to the main content.
3. **Given** a navigation to a new address, **When** the new page appears, **Then** focus is on its
   main heading, and changing only filters or search keeps focus where it was.
4. **Given** the header and the admin navigation, **When** a page belongs to a navigation item,
   **Then** that item, and only that item, is marked as current.
5. **Given** an unknown address, **When** it is opened, **Then** the 404 page explains what happened
   and offers a way home and a way back; **Given** a signed-in user without the needed role,
   **When** they open an admin address, **Then** a not-authorized page says they do not have access
   and offers a way back to the shop.
6. **Given** a signed-out visitor, **When** they open a deep link to an order, a notification, the
   cart, the assistant or an admin page and then sign in, **Then** they land on the address they
   asked for (with its query), and an external or unknown address lands on the home page.
7. **Given** any sequence of navigations, including sign-in, sign-out, placing an order and filter
   changes, **When** the user presses the browser back button, **Then** they return to the previous
   meaningful page, never to a redirect loop, a sign-in page they already left, or a screen that
   repeats an action.

---

### User Story 4 - Failures are clear and contained (Priority: P2)

When something goes wrong, users read what happened and what to do, with a request id when there is
one. Going offline shows a banner. An unexpected crash shows a recovery screen with a reload. When a
single backend service is down, only the parts that depend on it show an error; the rest keeps
working.

**Why this priority**: Real platforms fail partially; a demo must survive a stopped container.

**Independent Test**: Stop each of inventory, orders, notifications and the assistant service in
turn (or simulate it with a mocked network) and use the app; then switch the browser offline.

**Acceptance Scenarios**:

1. **Given** any error state, **When** it is shown, **Then** its message says what happened and what
   to do in plain words, offers a retry where sensible, shows the request id when the platform
   returned one, and never shows a raw code as the message or apologises.
2. **Given** the browser goes offline, **When** that is detected, **Then** a banner says "You are
   offline. Changes will not be sent." and is announced politely; it disappears when the connection
   returns, and no request is queued to be sent later.
3. **Given** an unexpected error outside any route's own handling, **When** it happens, **Then** a
   full-page recovery screen says something went wrong, offers "Reload the page", and reports the
   error through the existing error-report hook without personal data.
4. **Given** the inventory service is down, **When** the user browses, **Then** the shop and
   product pages show their error state, while orders, notifications, the assistant and admin keep
   working.
5. **Given** the orders service is down, **Then** orders, order detail, checkout and admin orders
   show their error states, while the shop, cart contents, notifications and the assistant page
   still load.
6. **Given** the notifications service is down, **Then** the notifications pages show their error
   state and the header badge quietly shows no count, while every other page works.
7. **Given** the assistant service is down, **Then** the assistant page and admin AI usage show
   their error states, while every other page works.

---

### User Story 5 - Quality is measured on every pull request (Priority: P2)

Continuous integration measures accessibility, performance, layout stability and bundle size on
the production build, prints the bundle sizes, sweeps every route for accessibility problems, and
fails the pull request when any measure drops below its threshold.

**Why this priority**: Without measurement the polish erodes with the next change.

**Independent Test**: Open a pull request and check that each quality job runs, that the job
summary shows a table of bundle sizes, and that a deliberately introduced violation fails the
right job.

**Acceptance Scenarios**:

1. **Given** a pull request, **When** the performance audit runs on `/`, `/cart`, `/orders` and
   `/assistant`, **Then** it fails the job if performance is below 90, accessibility below 95 or
   layout shift above 0.1 on any of them.
2. **Given** a pull request, **When** the build runs, **Then** it fails if the initial JavaScript
   exceeds 200 kB gzipped or any lazy chunk exceeds 100 kB gzipped, and the job summary shows a
   table of every chunk with its gzipped size, its budget and pass/fail.
3. **Given** a pull request, **When** the accessibility sweep runs, **Then** it opens every route
   of the production build with a mocked network, in its main state, and fails on any serious or
   critical violation, naming the route and the rule.
4. **Given** the end-to-end and accessibility jobs, **When** they fail, **Then** the pull request
   cannot be merged (they are no longer non-blocking).

---

### User Story 6 - Works on any screen size and respects motion preferences (Priority: P3)

Every screen works at 360, 768 and 1280 pixels wide without horizontal page scroll or clipped
content, all touch targets are at least 44 by 44 pixels, and nothing moves for people who ask for
reduced motion.

**Why this priority**: Required by the constitution and visible in a demo on a phone, but mostly
verifying work already done.

**Independent Test**: Load each screen at the three widths with and without reduced motion and
check scrolling, clipping, target size and animation.

**Acceptance Scenarios**:

1. **Given** each screen at 360, 768 and 1280 pixels wide, **When** it is shown in its main state,
   **Then** the page has no horizontal scroll and no clipped or overlapping content; wide tables
   scroll inside their own container.
2. **Given** reduced motion is requested, **When** a pending status, a toast, a skeleton or any
   transition is shown, **Then** it does not animate (the pending dot is static).
3. **Given** any interactive element, **When** it is measured, **Then** its target is at least
   44 by 44 pixels.

---

### User Story 7 - Fast, light and private by default (Priority: P3)

The app loads only what each screen needs, does not shift while loading, does not flood the
backend with requests, keeps no token or personal data where it should not, and its dependencies
are clean.

**Why this priority**: Mostly verification of earlier stories, recorded so it stays true.

**Independent Test**: Inspect the build output, a network recording with an order pending, browser
storage after a full demo, and the dependency audit.

**Acceptance Scenarios**:

1. **Given** the production build, **When** it is inspected, **Then** the assistant, admin and demo
   screens are separate chunks loaded only when visited, and the styleguide is absent.
2. **Given** a page load, **When** fonts arrive, **Then** text is shown immediately in a fallback
   font and swapped without layout shift above the threshold.
3. **Given** a pending order on screen for one minute, **When** network activity is recorded,
   **Then** each resource is requested only on its polling schedule (every 3 s backing off to
   15 s), with no duplicate parallel requests and no refetch on every focus or render.
4. **Given** a full demo run, **When** browser storage, logs and error reports are inspected,
   **Then** they contain no token, password, conversation content or personal data, and the source
   contains no raw HTML injection.
5. **Given** the dependency list, **When** it is checked, **Then** every dependency is used and the
   dependency audit reports nothing at high severity or above.
6. **Given** the delivery documentation, **When** it is read, **Then** it states the
   Content-Security-Policy and security headers the container must send, for the Dockerfile chore.

### Edge Cases

- Demo mode is on but the platform is not running: the guide still renders; each step's screen shows
  its normal error state.
- The visitor opens `/demo` while signed out or as an administrator: the guide is public and the
  same for everyone; it never signs anyone in.
- The clipboard is unavailable (insecure context or permission denied): the copy button says it
  could not copy and the prompt text remains selectable.
- The connection drops during a mutation (placing an order, approving a cancellation): the request
  fails with its normal error and is not retried; the banner explains why.
- The browser reports "online" but the gateway is unreachable: no offline banner; each region shows
  its own error state.
- An error happens inside the global recovery screen itself: a plain static fallback with a reload
  link is shown.
- A deep link with an external or protocol-relative return address after sign-in lands on the home
  page (open redirects stay prohibited).
- Back after placing an order returns to the order-placed page or orders, never re-submits the
  order.
- Back after sign-out does not show signed-in data.
- A page title for an item whose data failed to load falls back to the page name (for example
  "Order | Parcel").
- Very long product names, order ids or prompts at 360 px wrap rather than widen the page.
- An unknown status value from a service shows the neutral fallback badge in every screen.

## Requirements _(mandatory)_

### Functional Requirements

**Audit and consistency**

- **FR-001**: The project MUST include `docs/ui-audit.md` with one row per screen listed in User
  Story 2 and the columns screen, loading, empty, error, success, keyboard, 360px, axe and notes,
  plus a section of findings with their fixes and a section of backend follow-ups.
- **FR-002**: Every screen MUST implement loading (skeleton after 300 ms), empty, error and success
  states, or record in the audit why a state does not apply.
- **FR-003**: Every gap the audit finds against principles VI to IX MUST be fixed in this story,
  except gaps that need a backend change, which MUST be listed as follow-ups and not worked around.
- **FR-004**: Every status shown MUST use the shared status badge (colour, icon and word); unknown
  values MUST use its neutral fallback.
- **FR-005**: All visible copy MUST be sentence case; buttons MUST say what happens; the same action
  MUST keep the same name across a flow; placeholder text, fake counts and filler MUST be removed.
- **FR-006**: The lint check MUST reject ad-hoc colours, pixel sizes, font stacks, inline styles and
  console output, and MUST pass with zero warnings.
- **FR-007**: The product name MUST be "Parcel" everywhere it appears (wordmark, page titles,
  README, demo guide, docs and tests), taken from the single brand constant; no "Shop" brand text
  may remain (the shop page's own name, "Shop", is a page name, not the brand).

**Navigation and orientation**

- **FR-010**: Every route MUST set the document title to "{Page} | Parcel", with item pages
  including a short identifier, and a fallback to the page name when the item is unknown.
- **FR-011**: Every page MUST start with a working "Skip to content" link as its first focusable
  element.
- **FR-012**: On a pathname change, focus MUST move to the new page's main heading (or the
  history-provided return target); query-only changes MUST NOT move focus.
- **FR-013**: The header and admin navigation MUST mark exactly the current item with
  `aria-current="page"`.
- **FR-014**: The 404 page and a not-authorized page MUST explain what happened and offer a way
  back (home, and back to the previous page when there is one).
- **FR-015**: Deep links to every signed-in route MUST resolve to the requested address after
  sign-in, using only validated relative paths; this MUST be covered by an automated test for each
  signed-in route family (orders, order detail, notifications, cart, assistant, admin).
- **FR-016**: The browser back button MUST return to the previous meaningful page across every
  flow, without redirect loops or repeated actions, verified by automated tests for sign-in,
  sign-out, checkout and admin navigation.

**Errors and resilience**

- **FR-020**: Every error message MUST state what happened and what to do, offer a retry when
  sensible, and show the request id when present; messages MUST be reviewed for consistent wording
  across screens.
- **FR-021**: The app MUST show a polite, dismiss-free banner "You are offline. Changes will not be
  sent." while the browser reports being offline, and hide it when back online.
- **FR-022**: The app MUST have a global error boundary around the whole shell with a "Reload the
  page" action, reporting through the existing error-report hook.
- **FR-023**: When any single service among inventory, orders, notifications and the assistant is
  unavailable, only the screens and regions that depend on it MUST show their error state; every
  other screen MUST keep working. Each case MUST be covered by an automated test with a mocked
  network.

**Demo support**

- **FR-030**: A Demo guide MUST be available at `/demo` only when the public build setting
  `VITE_DEMO_MODE` is `true`; the default MUST be `false`, documented in `.env.example`; with it off
  the route and its code MUST be absent from the build and `/demo` MUST show the 404 page.
- **FR-031**: The guide MUST show the eight steps in order (sign in, browse, add to cart, place an
  order, watch it confirm, ask the assistant a question, request a cancellation and approve it,
  open the admin usage as administrator), each with an instruction, a "what to look for" note and a
  link to the relevant screen.
- **FR-032**: Each assistant starter prompt MUST have a "Copy prompt" button with visible and
  announced confirmation and a fallback when copying fails.
- **FR-033**: The guide and the bundle MUST NOT contain passwords or tokens and MUST NOT prefill any
  sign-in field; sign-in stays manual. The guide MAY show example account emails and MUST say the
  passwords are in the local READMEs.
- **FR-034**: `docs/demo.md` MUST contain the same script, how to start the platform and the app,
  how to enable demo mode, and the example accounts (emails only, with where to find passwords).

**Quality measurement**

- **FR-040**: CI MUST run the performance audit on the production build for `/`, `/cart`, `/orders`
  and `/assistant`, signed out (the last three therefore measure the sign-in screen reached through
  each address), and fail below performance 90, accessibility 95, or above layout shift 0.1.
- **FR-041**: The build MUST keep failing above 200 kB gzipped initial JavaScript or 100 kB gzipped
  per lazy chunk, and CI MUST print a table of chunk sizes, budgets and results in the job summary.
- **FR-042**: CI MUST run an automated accessibility sweep over every route of the production build
  with a mocked network and fail on serious or critical violations; the end-to-end job MUST become
  blocking.
- **FR-043**: Every violation these jobs find at the start of the story MUST be fixed, not
  suppressed.

**Responsive, motion and targets**

- **FR-050**: Every screen MUST have no horizontal page scroll and no clipped content at 360, 768
  and 1280 px wide, verified automatically for each route.
- **FR-051**: Every animation (pending dot, toasts, skeletons, transitions) MUST stop when reduced
  motion is requested.
- **FR-052**: Every interactive target MUST be at least 44×44 px.

**Performance**

- **FR-060**: The assistant, admin and demo screens MUST be lazy chunks; the styleguide MUST be
  absent from production builds.
- **FR-061**: Fonts MUST be self-hosted subsets displayed with swap, and the load MUST cause no
  layout shift above 0.1.
- **FR-062**: Every server-state query MUST have a deliberate freshness setting and focus-refetch
  behaviour, recorded in the audit; with polling active there MUST be no duplicate or runaway
  requests, verified by an automated test of request counts over time.
- **FR-063**: Unused dependencies MUST be removed.

**Security**

- **FR-070**: An automated check MUST confirm that after sign-in, a cart, an order and an assistant
  exchange, browser storage holds no token, password, conversation or personal data.
- **FR-071**: No code MUST inject raw HTML; logs and error reports MUST carry no tokens, form
  values, assistant messages or personal data.
- **FR-072**: The required Content-Security-Policy, `X-Content-Type-Options`, `Referrer-Policy` and
  frame-protection headers MUST be documented for the Dockerfile chore.
- **FR-073**: The dependency audit MUST report nothing at high severity or above.

**Documentation**

- **FR-080**: The README MUST list the features of US-01 to US-08, how to run the app and the
  platform, every script, an architecture summary with a diagram of app → features → shared and the
  gateway, and the known limitations: the token is in memory so a reload signs out, order status is
  polled not pushed, product data is sample data from Inventory, there are no product images, and
  the app is English only.
- **FR-081**: Changes to tokens or primitives made while fixing gaps MUST update
  `docs/design-system.md` and the styleguide in the same pull request.

**Tests**

- **FR-090**: Automated tests MUST cover document titles per route, focus on route change, the skip
  link, the offline banner, the global error boundary, the copy buttons and the demo page gating
  (present with demo mode on, 404 with it off), with an accessibility check in each component test.

### Key Entities

- **Screen audit row**: one screen, its result for each of loading, empty, error, success,
  keyboard, 360px and axe, and notes (fixes made, reasons a state does not apply).
- **Backend follow-up**: a finding that needs a service change, with the service, what is needed
  and why.
- **Demo step**: order, title, what to do, what to look for, the screen it links to, and optional
  starter prompts to copy.
- **Example account**: a role (customer or administrator) and an email, with a pointer to where the
  password is documented; never the password itself.

## Success Criteria _(mandatory)_

### Measurable Outcomes

- **SC-001**: A person new to the project starts the platform and completes all eight demo steps in
  under 10 minutes from a running machine with dependencies installed, and the demo itself takes
  5 minutes or less, using only the README and the Demo guide.
- **SC-002**: 100% of the screens in `docs/ui-audit.md` pass every column.
- **SC-003**: On every pull request, each audited route scores at least 90 for performance and 95 for
  accessibility, with layout shift at most 0.1.
- **SC-004**: The accessibility sweep reports zero serious or critical violations across 100% of
  routes.
- **SC-005**: Initial JavaScript stays at or below 200 kB gzipped and every lazy chunk at or below
  100 kB gzipped, with sizes visible in every CI run.
- **SC-006**: Every screen shows no horizontal scroll at 360, 768 and 1280 px.
- **SC-007**: With any one of the four services stopped, 100% of the screens that do not depend on
  it keep working.
- **SC-008**: Zero passwords or tokens in the shipped bundle and zero tokens or personal data in
  browser storage after a full demo.
- **SC-009**: Every route has a distinct, meaningful browser tab title.
- **SC-010**: The full quality gate passes, and the end-to-end, accessibility and performance jobs
  are required and green.

## Assumptions

- "Approved design" means `docs/design-system.md`, the tokens and the primitives in the styleguide;
  there is no separate mock-up file to compare against.
- The styleguide stays development-only (principle VI); it is audited in development and through
  its component tests, and is excluded from production-build sweeps and the performance audit.
- The demo guide is a public page (no session needed) and the same for every visitor; it is a
  build-time setting, so turning it on needs a rebuild.
- Starter prompts are plain questions the documented assistant can answer (for example "Where is my
  latest order?" and "Please cancel my latest order"); exact wording is settled in planning against
  `ecommerce-ai/docs/chat-contract.md`.
- Example accounts: the administrator is seeded from `ADMIN_EMAIL` as in `ecommerce-infra/README.md`
  (`admin@example.com`), and the customer is the one registered in its examples
  (`alice@example.com`); the demo may register the customer as part of step 1. There is no other
  seed; passwords stay in those READMEs.
- "Every route" for the sweep means each route in its main state with mocked data, plus the 404,
  not-authorized and demo pages; signed-in routes are reached through the normal sign-in with a
  mocked network, never through a bypass in the shipped code.
- Offline detection uses the browser's own online/offline signal; the app does not ping the
  gateway to detect outages, which remain per-region error states.
- "Reload the page" signs the user out, because the token is in memory (ADR 0001); the recovery
  screen says so.
- Single-service-down handling is verified automatically with a mocked network; a manual check
  against the compose stack is recorded in the audit once.
- The headers documentation lives in `docs/` and the README until the Dockerfile chore adds the
  container; this story does not add the Dockerfile.
- Polling cadence stays as in ADR 0005; this story only verifies it.
