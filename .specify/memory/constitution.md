<!--
SYNC IMPACT REPORT (1.0.1, proposed by US-01; needs maintainer approval in the PR)
==================
Version change:    1.0.0 → 1.0.1
Bump rationale:    PATCH. Resolves the deferred TODO(REFRESH_FLOW) without changing any principle:
                   the refresh flow is now decided (ADR 0001, Amendment US-01), so the marker and
                   the "until a refresh flow is documented" wording are replaced by the rule the
                   client follows.

Modified principles:
  - II. Security First: the reload bullet now states that the refresh token is kept in memory
    only like the access token, and that renewal follows the Identity README (single-flight,
    before expiry, never retried); a reload still ends the session.

Added sections:   (none)
Removed sections: (none)
Deferred TODOs:   TODO(REFRESH_FLOW) removed (resolved); TODO(IMAGES) unchanged.

Templates reviewed: no change needed (plan, spec, tasks and checklist templates).
Runtime guidance:   ✅ docs/adr/0001 (Amendment US-01), ✅ docs/api-assumptions.md (refresh moved
                    to Resolved); CLAUDE.md needs no change.

PREVIOUS REPORT (1.0.0)
==================
Version change:    (template) → 1.0.0
Bump rationale:    Initial ratification. All placeholders of the Spec Kit template replaced with
                   fourteen principles, Technology Stack, Documentation Standards and Governance.

Modified principles:
  - [PRINCIPLE_1..5] placeholders → I. Layered Architecture, II. Security First, III. Assistant
    UX & Human-in-the-Loop, IV. Reliability & Live State, V. API Contracts, VI. Design System &
    Consistency, VII. UX Quality, VIII. Accessibility, IX. Performance, X. Observability &
    Privacy, XI. Test Coverage, XII. Testing Strategy, XIII. Branching Strategy, XIV. Build &
    Code Quality Integrity.

Added sections:   Technology Stack, Documentation Standards (replacing [SECTION_2] and
                  [SECTION_3]).
Removed sections: (none)

Templates reviewed:
  ✅ .specify/templates/plan-template.md — "Constitution Check" gates are derived from this file
     at plan time; no change needed.
  ✅ .specify/templates/spec-template.md — no change needed.
  ✅ .specify/templates/tasks-template.md — no change needed.
  ✅ .specify/templates/checklist-template.md — no change needed.

Runtime guidance:
  ⚠ README.md, CLAUDE.md, Dockerfile — do not exist yet; MUST be created consistent with this
    constitution (Documentation Standards) by the first setup chore.
  ⚠ docs/design-system.md, docs/api-assumptions.md, docs/adr/README.md and ADRs 0001–0005 —
    to be created.

Cross-repository follow-ups:
  ⚠ ecommerce-infra — gateway route and container for the web app, with the security headers of
    Principle II (Dockerfile chore).
  ✅ ecommerce-ai — docs/chat-contract.md is the assistant contract this client follows
    (Principle III); no change required by this ratification.

Deferred TODOs:
  - TODO(IMAGES): products have no documented image field; the design system's ProductPlate
    placeholder is used until Inventory documents one.
-->

# ecommerce-web Constitution

`ecommerce-web` is the React storefront of a polyglot e-commerce system (Orders: NestJS, Payments:
.NET, Inventory: Java, Notifications: Python, Identity: NestJS, AI: Python), whose APIs are
reached through the gateway at `http://localhost:8090/api`. It offers **customers** a catalog, a
cart and checkout, live order tracking, notifications and an AI assistant, and
**administrators** an admin area.

The REST and GraphQL contracts in each service's `README.md`, the event semantics in
`ecommerce-infra/docs/events.md` and the assistant contract in `ecommerce-ai/docs/chat-contract.md`
are the source of truth for every endpoint, field, status, enum value and SSE event this app uses;
it MUST NOT invent any of them. Orders become `CONFIRMED` or `CANCELLED` asynchronously (Kafka
saga), so order status is live, changing state and MUST be treated as such.

Out of scope unless this constitution is amended: server-side rendering, native apps, payment
card entry (Payments has no HTTP API), offline-first behaviour and service workers, multiple
languages (the app is English only), and user-generated content.

Deferred items:
- `TODO(IMAGES)`: products have no documented image field; the design system's `ProductPlate`
  placeholder MUST be used until Inventory documents one.

## Core Principles

### I. Layered Architecture

The codebase MUST be feature-based with a strict dependency direction:
**app → features → shared**.

- **`src/app`** — bootstrap only: providers, the route table, error boundaries and layout
  shells.
- **`src/features/<feature>`** (`auth`, `catalog`, `cart`, `checkout`, `orders`,
  `notifications`, `assistant`, `admin`) — screens, components, hooks, local types and tests. A
  feature MUST NOT import another feature; code needed by more than one feature moves to
  `shared`.
- **`src/shared`** — `api` (HTTP client and typed service wrappers), `ui` (design-system
  primitives), `lib` (pure helpers), `store` (small UI store) and `test` (test utilities).
  `shared` MUST NOT import `features` or `app`.

Boundaries MUST be enforced by an import-boundary lint rule; a violation fails the build.

Responsibilities:
- Components render only: markup, styling and event wiring. They MUST NOT fetch data or contain
  business rules.
- Feature hooks (`use<Feature…>`) are the view model: they own queries, mutations, derived state
  and actions.
- Components MUST NOT read the access token or touch `localStorage` or `sessionStorage`.

State:
- Server state MUST live ONLY in TanStack Query. It MUST NOT be copied into a store or component
  state. Each feature has exactly one query-key factory.
- Cross-component UI state lives in a small Zustand store in `shared/store`.
- Form state is local to the form.
- Routing state (current order, filters, page) lives in the URL.

Placing logic in the wrong layer is a constitutional violation and MUST be rejected in code
review.

### II. Security First (NON-NEGOTIABLE)

Session and token (ADR 0001):
- The access token MUST be kept in memory only. It MUST NOT be written to `localStorage`,
  `sessionStorage`, script-accessible cookies, the URL or logs.
- A page reload ends the session. The refresh token MUST be kept in memory only, under the same
  rules as the access token, and renewal MUST follow the Identity README exactly: single-flight,
  before the access token expires, never retried (ADR 0001, Amendment US-01).
- All HTTP MUST go through `shared/api`, which adds `Authorization: Bearer <token>`.
- A 401 from any call MUST clear the session exactly once, preserve the intended destination
  (validated relative paths only; open redirects are prohibited) and navigate to sign-in. No
  other code handles 401.

Authorization:
- UI access control is a convenience, never the guard: services enforce roles and ownership.
- The UI MUST handle 403 and 404 gracefully.
- Roles and customer identity MUST come only from the verified token claims documented by
  Identity.

Rendering and injection:
- `dangerouslySetInnerHTML` is prohibited. API, notification and assistant text MUST be rendered
  as text.
- Assistant output MAY be rendered as Markdown only through a sanitising allowlist renderer: no
  raw HTML, no images, and links with `rel="noopener noreferrer"`.
- User values MUST NOT be interpolated into URLs, GraphQL documents or selectors without
  encoding. GraphQL operations MUST use variables.

Delivery and configuration:
- The app MUST be served with a strict Content-Security-Policy, `X-Content-Type-Options`,
  `Referrer-Policy` and frame protection, set by the web container or the gateway and documented
  in the Dockerfile chore. Inline scripts are prohibited.
- No secrets in the repository, the bundle or `VITE_*` variables; `VITE_*` holds public
  configuration only.
- Tokens, passwords and personal data MUST NOT appear in logs, error reports, snapshots,
  screenshots or fixtures. Fixtures MUST be obviously fake.
- Dependencies MUST be installed from the lockfile (`npm ci`); `npm audit` at high severity
  blocks CI.
- The browser MUST talk to a single origin (the Vite proxy in development, the gateway in the
  container). Cross-origin calls and CORS workarounds are prohibited.

### III. Assistant UX & Human-in-the-Loop (NON-NEGOTIABLE)

The assistant is served by `ecommerce-ai`; its `docs/chat-contract.md` is the source of truth.

Transparency:
- Everything written by the assistant MUST be visibly labelled as such, and the UI MUST state
  next to the composer that the assistant can make mistakes.

Transport:
- Chat MUST use a fetch-based streaming client that sends the token in the `Authorization`
  header. The token MUST NOT go in a query string. `EventSource` MUST NOT be used when it cannot
  send the header.
- The client MUST handle the documented events (`message.start`, `token`, `tool.call`,
  `tool.result`, `message.end`, `error`, `approval.required`, `approval.resolved`,
  `message.replaced`) and MUST ignore unknown ones.

Approvals (ADR 0004):
- A mutating action MUST be shown as an approval card before anything happens. The card names the
  action, its target and the exact details from the `approval.required` event, shows the expiry,
  and offers explicit approve and decline buttons.
- The approval call MUST send only the identifiers the contract requires.
- Typed text such as "yes" or "I approve" MUST NEVER approve an action; only the button does.
- The card is single use: after a decision, expiry or `approval.resolved` it MUST be disabled
  and show the outcome. A rejected or expired approval is a neutral outcome ("Not approved"),
  never an error.

Replaced answers and tool activity:
- A `message.replaced` event MUST replace the streamed text with the safe response and say that
  the answer was replaced; the original text MUST NOT remain visible.
- Tool activity MUST be shown as short plain-language chips (for example "Looked up your
  orders"), never as raw tool names, arguments or results.

Isolation and privacy:
- Quota and rate-limit responses (429, budget exceeded) MUST show a clear message and when to
  retry, while the rest of the app keeps working.
- The assistant being unavailable MUST NOT affect any other screen.
- Conversation content is personal data: it MUST NOT be logged, MUST NOT be kept in browser
  storage and MUST NOT be sent anywhere except the assistant API.

### IV. Reliability & Live State

Requests:
- Every HTTP call MUST have a timeout and be abortable; route changes and unmounts cancel pending
  requests.
- Bounded retries with exponential backoff are allowed for SAFE READS ONLY. A mutation MUST NOT
  be retried automatically.
- State-creating mutations (placing an order) MUST be protected against double submission: the
  trigger is disabled while the request is in flight, and an idempotency key is sent if the
  Orders README documents one. Success MUST NOT be shown before the API confirms it.

Live order status (ADR 0005):
- While any visible order is `PENDING`, the app MUST poll every 3 s, backing off up to 15 s; it
  stops when no visible order is pending, pauses while the tab is hidden and resumes on focus.
- Polling is the current mechanism; switching to push requires a new ADR.

Optimistic updates:
- Optimistic updates are allowed only for reversible, low-risk actions, with rollback and a
  visible message on failure. Orders, cancellations and anything involving money MUST NEVER be
  optimistic.

Failure containment:
- Every route MUST have an error boundary. A failing region (for example the notifications
  badge) MUST NOT take down the page.
- An unreachable backend MUST show the error state, never a blank page.
- The app MUST render its shell and the sign-in screen with no backend reachable.

### V. API Contracts

- `shared/api` exposes typed service modules (`identity`, `orders`, `inventory`,
  `notifications`, `assistant`). Each function maps to exactly one documented endpoint or GraphQL
  operation, and its types come from the documentation, never from guesses.
- Responses MUST be validated at the boundary with zod. An invalid response is an error state,
  is never partially used, and is reported through the logger.
- The gateway strips only `/api`: paths MUST be written exactly as documented (orders
  `/api/orders`, GraphQL `/api/graphql`, identity `/api/identity/...`).
- Platform errors MUST be normalised once into a single error type (status, code, user-facing
  message key, request id when present). Screens MUST NOT parse raw error bodies.
- Anything not verifiable in a service README MUST be listed in `docs/api-assumptions.md` with
  the question to resolve, and code depending on it MUST be isolated behind the API layer.
- Unknown enum values (order status, notification type) MUST render a neutral fallback and never
  crash.
- Money MUST be shown from API amounts through a single currency formatter. The UI MUST NOT
  recalculate totals the API owns.

### VI. Design System & Consistency (NON-NEGOTIABLE)

The design system lives in `docs/design-system.md` and in code: tokens in the Tailwind theme (as
CSS variables) and primitives in `src/shared/ui` (ADR 0003).

- Features MUST use the primitives and tokens. Ad-hoc hex colours, pixel sizes, font stacks and
  one-off components duplicating a primitive are prohibited and MUST be caught by lint where
  possible.
- Initial tokens:

  | Token | Role | Value |
  |-------|------|-------|
  | `bone` | ground | `#F1F3EF` |
  | `paper` | panel | `#FBFBF9` |
  | `ink` | text | `#16221D` |
  | `ink-soft` | secondary text | `#4B5A53` |
  | `line` | lines | `#D5DAD3` |
  | `line-strong` | strong border | `#B9C1B8` |
  | `spruce` | action (hover `#09493F`) | `#0E6B5C` |
  | `spruce-tint` | selected | `#DDEEE9` |
  | `amber-tint` | pending (text `#5C4300`) | `#FFF3CC` |
  | `brick` | danger (text on tint `#8C1D18`, tint `#FBE4E1`) | `#B3261E` |

- Typeface: Schibsted Grotesk, with tabular numbers. Radius: 6 for images, 8 for controls, 10 for
  panels. Spacing on a 4px base.
- Focus: a 2px spruce outline with a 2px offset, which MUST NEVER be removed.
- Required primitives: `Button`, `TextField`, `SearchField`, `Select`, `Checkbox`,
  `QuantityStepper`, `StatusBadge`, `OrderRail`, `ApprovalCard`, `ProductPlate`, `Skeleton`,
  `EmptyState`, `ErrorState`, `Toast`, `Dialog`, `AppHeader`, `PageShell`.
- A visual pattern used in two places MUST become a primitive, with tests and a styleguide entry.
- A development-only `/styleguide` route MUST render every primitive in every state. Changing a
  token or primitive MUST update `docs/design-system.md` in the same PR.
- Status is always colour + icon + word: pending (amber, with a pulsing dot only when motion is
  allowed), confirmed (spruce, check), cancelled (brick, cross).
- Dark mode is out of scope until amended; tokens are CSS variables so it can be added without
  touching features.

### VII. UX Quality

Four states:
- Every screen MUST implement four states:
  - **Loading** — a skeleton shaped like the content, shown after 300 ms; never a lone spinner.
  - **Empty** — says what the screen is for and what the next action is.
  - **Error** — plain words on what went wrong and how to fix it or retry; no apologies; no raw
    codes as the message; a retry when sensible.
  - **Success**.
- A screen without all four states is not done.

Copy:
- Sentence case, plain verbs, no backend jargon.
- A button says what happens ("Place order"), and the same action keeps its name through the flow
  (the confirmation says "Order placed").
- Destructive actions MUST name what is lost and ask for confirmation in the UI.

Forms:
- Visible labels; validation messages next to the field and announced; errors shown on blur or
  submit, never on every keystroke; the first invalid field receives focus on submit; submit is
  disabled only while the request is in flight.

Feedback:
- Feedback within 100 ms; long actions show progress; mutation toasts last at least 5 s and are
  dismissible.

Layout:
- No layout shift after load; no horizontal page scroll from 360 px wide upwards; prose capped at
  65 characters per line; tables and long lists scroll inside their own container on small
  screens.

Navigation:
- The current location is indicated (`aria-current`); browser back works everywhere; deep links
  to an order or product work after sign-in; the 404 page offers a way back.

Motion:
- Motion is sparse, only explains a change, and MUST respect `prefers-reduced-motion`.

### VIII. Accessibility (NON-NEGOTIABLE)

- The app MUST meet WCAG 2.2 AA: text contrast at least 4.5:1 (3:1 for text at 24px and above),
  non-text indicators at least 3:1.
- Semantic HTML MUST be used (real `button`, `a`, `input` with a label, lists, ordered headings,
  landmarks). `role` or `onClick` on non-interactive elements is prohibited.
- Everything MUST work by keyboard, in a logical order, with visible focus. Dialogs and the
  assistant panel trap focus, close on Escape and return focus to their trigger.
- Dynamic updates MUST be announced: order status changes, toasts and assistant messages through
  polite live regions; assertive announcements only for blocking errors.
- Touch targets MUST be at least 44×44 px. Colour MUST NEVER be the only signal. Meaningful
  images have text alternatives; decorative ones are hidden from assistive technology.
- Every new screen and primitive MUST pass an automated axe check in its component tests.
  Critical flows run Playwright with axe in CI. A serious or critical violation blocks the merge.

### IX. Performance

- Budgets: initial JavaScript at most **200 kB gzipped**; each lazy route chunk at most
  **100 kB gzipped**; enforced by a build-size check in CI.
- Routes MUST be code-split; the assistant, admin and styleguide MUST be lazy chunks.
- Targets on the main routes, measured with Lighthouse CI on the production build: performance
  ≥ 90, accessibility ≥ 95, CLS ≤ 0.1.
- Lists beyond 100 items MUST be paginated or virtualised. Queries use a sensible `staleTime`;
  prefetching happens only on clear intent.
- Fonts are self-hosted subsets with `font-display: swap`. Third-party scripts, trackers and
  runtime CDNs are prohibited.
- A dependency adding more than 20 kB gzipped to the initial bundle requires an ADR.

### X. Observability & Privacy

- All client logging MUST go through a single logger in `shared/lib` (levels, structured fields).
  `console.*` elsewhere is banned by lint. Production emits only `warn` and `error`.
- Every API request MUST carry a request id header when the platform documents one, and that id
  is shown in error states so users can quote it.
- Unhandled errors and failed response validations MUST go through a pluggable error-report hook,
  a no-op by default and replaced only by an ADR-approved backend. Reports MUST NOT contain
  tokens, form values, assistant messages or personal data.
- Analytics, session replay and advertising are prohibited without an amendment and a consent
  flow.
- Logs and reports MUST be in English and contain no personal data.

### XI. Test Coverage

All hooks, components, API modules and helpers MUST have unit tests.

- Each MUST have at least one happy-path test and at least one error/edge test (loading, empty,
  error, 401, 403, 404, timeout, invalid response, expired approval, quota exceeded).
- Tests use Mock Service Worker with handlers generated from the documented contracts. The
  default test run MUST NOT touch the network.
- Minimum coverage: **80%** line coverage on `src/features` and `src/shared`, enforced in the
  gate — the run fails below the threshold.
- A PR that adds or changes behaviour without corresponding tests MUST NOT be merged.

### XII. Testing Strategy

Four test layers are required:

- **Unit tests** — Vitest: pure functions, formatters and stores.
- **Component and hook tests** — Testing Library + vitest-axe, covering the four states of
  Principle VII and keyboard interaction.
- **Contract tests** — API schemas validated against fixtures that mirror the documented
  responses.
- **End-to-end tests** — Playwright for the critical flows: sign in; browse and add to cart;
  place an order and watch its status change; cancel through the assistant with approval; admin
  sign-in. They run on PRs against the production build with a mocked network, and nightly
  against the real compose stack.

Fixed sleeps and `setTimeout` waits in tests are prohibited; use `findBy*`, `waitFor` or
Playwright auto-waiting.
Test names MUST describe behaviour, e.g. `should_show_the_cancellation_reason_for_a_cancelled_order`.
Tests MUST query by role and accessible name, not by CSS class or test id, unless no accessible
alternative exists.

### XIII. Branching Strategy

This project follows a **feature-branch workflow** tied to user stories, identical to the other
repositories of the platform.

**Branch naming convention:**
- Feature branches: `feature/US-XX-short-description`
- Bug fixes: `fix/US-XX-short-description`
- Infrastructure: `chore/short-description`

**Rules:**
- `main` is always production-ready — it MUST NOT receive direct commits, except the initial
  repository setup.
- Every user story gets its own branch created from `main` before any implementation begins; one
  branch per user story.
- PRs MUST reference the user story ("Implements US-04: my orders with live status") and include
  screenshots or a short recording of the changed screens.
- PRs are squash-merged and the branch is deleted after merge.
- Commit messages MUST follow Conventional Commits with a scope:
  `feat(US-04): ...`, `test(US-04): ...`, `docs(US-04): ...`

**Automated branch creation (MANDATORY):**
When /speckit.specify is invoked for a user story, Claude Code MUST:
1. Ensure the working tree is clean (no uncommitted changes)
2. Checkout main and pull latest: `git checkout main && git pull`
3. Create and checkout the feature branch: `git checkout -b feature/US-XX-short-description`
4. Only then proceed with generating the spec

The branch MUST exist before any spec file is written.
Claude Code MUST NOT generate spec files while on main.

### XIV. Build & Code Quality Integrity (NON-NEGOTIABLE)

The project MUST pass all quality checks at all times.

**After every task implementation, Claude Code MUST run in this order:**

1. `npm run lint`          — zero violations (includes jsx-a11y, react-hooks and the
   import-boundary rule)
2. `npm run format:check`  — formatting MUST be consistent
3. `npm run typecheck`     — `tsc --noEmit` in strict mode MUST report zero errors
4. `npm run test:coverage` — unit, component and contract tests and the 80% coverage gate MUST
   pass
5. `npm run build`         — the build MUST succeed and respect the bundle budgets (Principle IX)

`npm run check` runs all five and is what CI executes. Playwright runs in CI and MUST be run
before finishing any story that changes a critical flow.

**Rules:**
- If any check fails, Claude Code MUST fix it before moving to the next task.
- A failing gate MUST never be committed to the branch.
- Warnings and type errors are blocking — not deferred items.
- Claude Code MUST NOT mark a task as complete until all five checks pass.
- `any` is banned unless used at the narrowest scope with a written justification.
  `@ts-expect-error` MUST carry a reason. `@ts-ignore` and bare `eslint-disable` are prohibited.
- Empty `catch` blocks and swallowed errors are prohibited. No `console.*`, no commented-out
  code, no dead exports and no unused dependencies.

**Tooling:**
- Package manager: npm with a committed `package-lock.json` (`npm ci` in CI)
- Lint and format: ESLint (typescript-eslint, react-hooks, jsx-a11y, import boundaries) +
  Prettier
- Types: TypeScript strict + `noUncheckedIndexedAccess`
- Tests: Vitest, Testing Library, vitest-axe, MSW, Playwright

**Configuration files required:**
- `package.json` — scripts `dev`, `build`, `preview`, `lint`, `format`, `format:check`,
  `typecheck`, `test`, `test:coverage`, `e2e`, `check`
- `tsconfig.json` (strict)
- `eslint.config.js`
- `.prettierrc`
- `.editorconfig`
- `.nvmrc` — Node LTS
- `.env.example` — public configuration only, no secrets
- `.gitignore`
- `.github/workflows/ci.yml` — runs `npm ci && npm run check` on every PR

## Technology Stack

| Concern | Choice |
|---------|--------|
| Runtime / tooling | Node LTS + Vite |
| UI | React + TypeScript (strict) |
| Routing | React Router |
| Server state | TanStack Query |
| UI state | Zustand (small, UI-only) |
| Styling | Tailwind CSS with design tokens as CSS variables |
| Validation | zod |
| Forms | React Hook Form + zod resolvers |
| Streaming | fetch-based SSE client over POST |
| Testing | Vitest, Testing Library, vitest-axe, MSW, Playwright |
| Quality | ESLint, Prettier, TypeScript strict, Lighthouse CI, bundle-size check |
| Containerization | Docker (multi-stage build, unprivileged static web server with security headers) |
| Local infrastructure | ecommerce-infra (docker compose): gateway `http://localhost:8090`; Vite dev server on `5173` proxies `/api` to it |

Introducing a new runtime dependency that duplicates a capability already provided by the stack
above requires an ADR in `docs/adr/` before the PR can be merged.

## Documentation Standards

Shared primitives, hooks and API functions MUST carry a short doc comment stating their purpose
and contract.
Each top-level folder (`app`, `features`, `shared`) MUST include a `README.md` describing its
responsibility and its allowed imports.
`docs/design-system.md` MUST document the tokens, the primitives and the rules of Principles VI
to VIII. `docs/api-assumptions.md` MUST list everything that cannot be verified in a service
README (Principle V).
Architectural decisions MUST be recorded as ADRs in `docs/adr/` using the standard template
(Context / Decision / Consequences). The initial ADRs are:
- `0001` — access token in memory and session handling.
- `0002` — server state in TanStack Query, UI state in Zustand.
- `0003` — design tokens and Tailwind.
- `0004` — approval UX for assistant actions.
- `0005` — polling for live order status.

ADRs are numbered sequentially with a four-digit prefix (`0001-short-title.md`, `0002-...`), are
never renumbered, and are indexed in `docs/adr/README.md`. A superseded ADR is kept and marked as
superseded by the newer one.
The repository MUST keep `README.md`, `CLAUDE.md` and the `Dockerfile` up to date with the current
behaviour and this constitution.

## Governance

This constitution supersedes all other project conventions and style guides. When a conflict
arises, the constitution takes precedence.

**Amendment procedure**: Any amendment requires (1) a draft PR updating this file, (2) a version
bump per the policy below, (3) approval from at least one other maintainer, and (4) a migration
note if existing code must change.

**Versioning policy**:
- MAJOR: Removal or redefinition of an existing principle (breaking governance change).
- MINOR: Addition of a new principle or materially expanded guidance.
- PATCH: Clarifications, wording refinements, typo fixes, non-semantic changes.

**Compliance**: Every PR review MUST verify that no constitutional principle is violated.
Reviewers are empowered to block merges for violations. New principles take effect immediately
upon merge.

**Version**: 1.0.1 | **Ratified**: 2026-11-30 | **Last Amended**: 2026-11-30
