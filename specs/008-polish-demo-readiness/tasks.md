---
description: 'Task list for US-08 Polish and demo readiness'
---

# Tasks: US-08 Polish and demo readiness

**Input**: Design documents from `specs/008-polish-demo-readiness/`

**Prerequisites**: [plan.md](plan.md), [spec.md](spec.md), [research.md](research.md) (R1–R24),
[data-model.md](data-model.md), [contracts/ui.md](contracts/ui.md),
[contracts/modules.md](contracts/modules.md), [contracts/quality-ci.md](contracts/quality-ci.md),
[quickstart.md](quickstart.md)

**Tests**: Requested. FR-090 lists the required tests, and the constitution (principles XI and XII)
asks for happy and edge tests on every new module, axe in every component test, MSW for HTTP and
`page.clock` instead of sleeps. Write each test first and see it fail before the implementation.

**Organization**: Tasks are grouped by user story. Phases follow the plan's delivery order: the
three P1 stories run as US3 (titles and orientation, which the others build on), then US1, then
US2. Story labels match the spec's numbering.

**Gate**: Run `npm run check` after every task, and run `npm run e2e` before closing a phase that
touches a critical flow (CLAUDE.md). A violation found is fixed at its source and recorded as a
finding in `docs/ui-audit.md`. It is never suppressed (FR-043).

## Format: `[ID] [P?] [Story] Description`

- **[P]**: Can run in parallel (different files, no dependency on an unfinished task)
- **[Story]**: The user story the task belongs to (US1–US7)

---

## Phase 1: Setup (baseline and configuration)

**Purpose**: Record the starting state before any change (R24 pass 1) and add the plain
configuration that later tasks need.

- [x] T001 Create `docs/ui-audit.md` with four empty tables that follow data-model.md: "Screens" (18 rows in the order of spec US2 AC1, columns screen, loading, empty, error, success, keyboard, 360px, axe, notes, every cell `TBD`), "Findings and fixes" (id, screen(s), principle, found by, gap, fix), "Backend follow-ups" (what, service, why) and "Server-state freshness" (feature / key, staleTime, refetchOnWindowFocus, polling, reason). Add a short "How this audit is produced" paragraph describing the three passes of research R24
- [x] T002 Baseline on the unchanged code: run `npm run lint`, `npm run e2e` (existing axe checks in `e2e/support/a11y.ts`) and `npm run build && npx --yes @lhci/cli@0.16.1 autorun`. Record every violation, warning and below-threshold score as a finding `F-01`, `F-02`, … in "Findings and fixes" of `docs/ui-audit.md`, with "found by" set and the fix column left `open`
- [x] T003 [P] Add `dist-demo/` to `.gitignore`
- [x] T004 [P] Add `VITE_DEMO_MODE=false` with a one-line comment ("Public build setting: true includes the /demo guide. Needs a rebuild.") to `.env.example`, and declare `readonly VITE_DEMO_MODE?: string` with its JSDoc in `ImportMetaEnv` in `src/app/vite-env.d.ts` (contracts/modules.md)

---

## Phase 2: Foundational (blocking prerequisites)

**Purpose**: The brand constant, the `PageTitle` primitive with its lint rule, the security headers
on preview and the Playwright projects. Every story depends on these.

**⚠️ CRITICAL**: No user story work starts until this phase is complete.

### Brand and page titles

- [x] T005 [P] Write `src/shared/lib/brand.test.ts`: `BRAND` is `'Parcel'`, and `documentTitle('Orders')` returns `'Orders | Parcel'` (test names like `should_suffix_the_page_name_with_the_brand`)
- [x] T006 Create `src/shared/lib/brand.ts` exporting `BRAND = 'Parcel'` and `documentTitle(page)` with the JSDoc from contracts/modules.md. Delete `src/app/brand.ts` (no re-export), import `BRAND` from `@/shared/lib/brand` in `src/app/AppLayout.tsx` and `src/app/styleguide/StyleguidePage.tsx`, and update the brand expectations in `src/shared/ui/layout.test.tsx`, `src/app/AppLayout.test.tsx` and `src/features/catalog/ShopPage.test.tsx` to "Parcel" (the nav item and Shop page name stay "Shop", FR-007)
- [x] T007 [P] Write `src/shared/ui/PageTitle.test.tsx`: rendering `<PageTitle page="Orders" />` sets `document.title` to `'Orders | Parcel'`, the last rendered title wins, and the title changes when the `page` prop changes
- [x] T008 Create `src/shared/ui/PageTitle.tsx` (`PageTitleProps { readonly page: string }`, renders React 19's hoisted `<title>{documentTitle(page)}</title>`) and list it in `src/shared/ui/README.md` as a non-visual primitive
- [x] T009 Replace the raw `<title>` in `src/app/pages/NotFoundPage.tsx` ("Page not found"), `src/app/guards/RequireRole.tsx` ("No access"), `src/app/RouteError.tsx` ("Something went wrong", "No access" for `403`) and `src/app/styleguide/StyleguidePage.tsx` ("Styleguide") with `<PageTitle>`, using the names in contracts/ui.md § Page titles
- [x] T010 [P] Replace `<title>` with `<PageTitle>` in `src/features/catalog/ShopPage.tsx` ("Shop") and `src/features/catalog/ProductPage.tsx` ("Product" while loading or on failure, then the product name)
- [x] T011 [P] Replace `<title>` with `<PageTitle>` in `src/features/cart/CartPage.tsx` ("Cart") and `src/features/checkout/OrderPlacedPage.tsx` ("Order placed", then `` `Order placed ${shortOrderId(id)}` `` once the order is known)
- [x] T012 [P] Replace `<title>` with `<PageTitle>` in `src/features/orders/OrdersPage.tsx` ("Orders") and `src/features/orders/OrderDetailPage.tsx` ("Order", then `` `Order ${shortOrderId(id)}` `` once loaded)
- [x] T013 [P] Replace `<title>` with `<PageTitle>` in `src/features/notifications/NotificationsPage.tsx` ("Notifications") and `src/features/notifications/NotificationDetailPage.tsx` ("Notification", then the notification type label, e.g. "Order confirmed")
- [x] T014 [P] Replace `<title>` with `<PageTitle>` in `src/features/assistant/AssistantPage.tsx` ("Order assistant")
- [x] T015 [P] Replace `<title>` with `<PageTitle>` in `src/features/auth/SignInPage.tsx` ("Sign in") and `src/features/auth/RegisterPage.tsx` ("Create an account")
- [x] T016 [P] Replace `<title>` with `<PageTitle>` in `src/features/admin/AdminOverviewPage.tsx` ("Admin overview"), `src/features/admin/AdminOrdersPage.tsx` ("All orders"), `src/features/admin/AdminOrderPage.tsx` ("Admin order", then `` `Admin order ${shortOrderId(id)}` ``) and `src/features/admin/AdminUsagePage.tsx` ("AI usage")
- [x] T017 Update the existing component tests of the pages changed in T009–T016 (`*Page.test.tsx` in each feature, `src/app/RouteError.test.tsx`, `src/app/guards/guards.test.tsx`) so that every title expectation uses the "{Page} | Parcel" form, including the loading/failure fallback for the item pages. Confirm `grep -rn "<title>" src` only matches `src/shared/ui/PageTitle.tsx`

### Lint extensions (R20)

- [x] T018 Extend `designSyntax` in `eslint.config.js` with: arbitrary font families (`font-[`), `rgb(` / `hsl(` / `oklch(` outside arbitrary brackets, and a `no-restricted-syntax` ban on `JSXOpeningElement[name.name='title']` with the message "Use PageTitle from shared/ui". Exempt only `src/shared/ui/PageTitle.tsx` from the title rule, and apply `designSyntax` to `src/app/**/*.tsx` (layouts, guards, pages, styleguide). Run `npm run lint`, fix every new hit at its source and record each as a finding (found by `lint`) in `docs/ui-audit.md`. Check by hand that adding `<title>x</title>` to a page fails lint, then revert it (quickstart §1)

### Security headers on preview (R16)

- [x] T019 [P] Create `security-headers.config.ts` at the repo root exporting `SECURITY_HEADERS: Record<string, string>` with the five headers and exact values in contracts/quality-ci.md § Security headers, and set `preview.headers = SECURITY_HEADERS` in `vite.config.ts` (dev server unchanged). Add the file to the `tsconfig` / ESLint config includes that cover `vite.config.ts`

### Playwright projects and sweep scaffolding (R14)

- [x] T020 Rework `playwright.config.ts` into three projects per contracts/quality-ci.md § Playwright projects: `e2e` (baseURL `http://localhost:4173`, every spec except `demo.spec.ts` and `sweep.spec.ts`), `demo` (baseURL `http://localhost:4174`, `demo.spec.ts`) and `sweep` (`sweep.spec.ts`). Add two `webServer` entries: the default `npm run build && npx vite preview --port 4173 --strictPort`, and the demo build `npx vite build --outDir dist-demo && npx vite preview --outDir dist-demo --port 4174 --strictPort` with `env: { VITE_DEMO_MODE: 'true' }` (the demo build skips the bundle check)
- [x] T021 [P] Extend `e2e/support/a11y.ts` with helpers: `expectNoSeriousAxeViolations(page, routeName)` (fails with route name and rule ids, serious/critical only), `expectNoSidewaysScroll(page)` (`scrollWidth <= clientWidth`), `expectTargetsAtLeast44(page)` (visible `a`, `button`, `input`, `select`, `textarea`, `[role=tab]`, excluding `p a` and `li > p a`, WCAG 2.5.8 inline exception), `expectNoAnimations(page)` (`document.getAnimations()` empty) and `expectTitle(page, title)`. Make the shared `/api` mock helpers in `e2e/support/*` `route.abort()` and record any unmocked `/api` request so the test fails
- [x] T022 [P] Create `e2e/support/routes.ts` exporting `SWEEP_ROUTES`, one entry per data-model.md § Sweep route (`name`, `path`, `as`, `mocks`, `ready`, `title`, `project`) for: shop, product, cart, order placed, orders, order detail, notifications, notification detail, assistant, admin overview, admin orders, admin order, admin AI usage, sign-in, register, 404, not authorized (customer on `/admin`) and demo (project `demo`). Signed-in routes sign in through the mocked sign-in form from `e2e/support/identity.ts`, never a bypass. Titles come from contracts/ui.md
- [x] T023 Update brand-dependent e2e expectations to "Parcel" (wordmark and titles) in `e2e/smoke.spec.ts` and any other spec in `e2e/` that asserts the old brand, then run `npm run check` and `npx playwright test --project=e2e`. Any failure caused by the CSP (inline style or script in a chunk) is fixed at the source, not by relaxing the policy, and recorded as a finding

**Checkpoint**: Brand is Parcel, every title goes through `PageTitle`, lint enforces it, preview
serves the security headers and the three Playwright projects run.

---

## Phase 3: User Story 3 - Users always know where they are and can get back (Priority: P1)

**Goal**: Every route has a "{Page} | Parcel" title, the skip link and heading focus are proven,
404 and no-access offer a way back, and deep links and Back behave correctly.

**Independent Test**: Keyboard-only walk with tab titles checked on each page, a signed-out deep
link followed by sign-in, and the browser Back button after each step (spec US3).

### Tests for User Story 3

- [x] T024 [P] [US3] Extend `src/app/routes.test.tsx` with one test per route in contracts/ui.md § Page titles asserting `document.title` (e.g. `should_title_the_order_detail_page_with_its_short_id`), including the fallback "Order | Parcel" when the item fails to load and "Page not found | Parcel" for an unknown path
- [x] T025 [P] [US3] Write `src/shared/lib/useCanGoBack.test.ts`: `false` when `window.history.state` is null or `idx` is 0, `true` when `idx > 0`
- [x] T026 [P] [US3] Extend `src/shared/ui/NoAccessState.test.tsx`: the `actions` slot renders under the description, nothing extra renders without it, and axe passes in both cases
- [x] T027 [P] [US3] Write `src/app/pages/NotFoundPage.test.tsx`: heading "Page not found", the copy from contracts/ui.md, "Go to the home page" always, "Go back" only when history `idx > 0` and calling `navigate(-1)` when pressed, title "Page not found | Parcel", axe check
- [x] T028 [P] [US3] Extend `src/app/guards/guards.test.tsx` and `src/app/RouteError.test.tsx`: the no-access state from `RequireRole` and from a `403` route error shows "Go to the shop" and, only with history, "Go back"; the route error retry button is named "Reload the page"
- [x] T029 [P] [US3] Extend `src/shared/ui/layout.test.tsx` (skip link is the first Tab stop and moves focus to `#main-content`) and `src/app/useRouteFocus.test.tsx` (pathname change focuses the `h1`, a search-only change keeps focus) per research R3
- [x] T030 [P] [US3] Write `e2e/navigation.spec.ts` (research R5): deep links while signed out to order detail with a query, notifications, cart, assistant and admin AI usage with its range query each land on the exact address after sign-in; `?returnTo=https://evil.example` and `?returnTo=//evil.example` land on `/`; Back after sign-in never returns to `/sign-in`; Back after sign-out shows no signed-in data; Back after placing an order lands on order placed or orders and sends no second order request; Back through admin sub-navigation; Tab once shows "Skip to content" and Enter focuses `main`; exactly one header and admin nav item has `aria-current="page"`

### Implementation for User Story 3

- [x] T031 [P] [US3] Create `src/shared/lib/useCanGoBack.ts` (`window.history.state?.idx > 0`, JSDoc from contracts/modules.md) and list it in `src/shared/lib/README.md`
- [x] T032 [US3] Add the optional `actions?: ReactNode` prop to `src/shared/ui/NoAccessState.tsx`, rendered under the description
- [x] T033 [US3] Update `src/app/pages/NotFoundPage.tsx` to the copy in contracts/ui.md § Not found ("The address may be mistyped, or the page has moved. Check the address or go back."), with "Go to the home page" (primary) and "Go back" (neutral, `navigate(-1)`, only when `useCanGoBack()`)
- [x] T034 [US3] Pass actions "Go to the shop" (primary link to `/`) and "Go back" (neutral, only when `useCanGoBack()`) to `NoAccessState` in `src/app/guards/RequireRole.tsx` and `src/app/RouteError.tsx` (`403`), and rename the route error retry button "Reload page" → "Reload the page" in `src/app/RouteError.tsx`
- [x] T035 [P] [US3] Pass the same "Go to the shop" / "Go back" actions to the no-access states in `src/features/admin/components/AdminFailureState.tsx`, `src/features/admin/AdminOrderPage.tsx`, `src/features/admin/AdminOrdersPage.tsx`, `src/features/admin/AdminUsagePage.tsx` and `src/features/admin/components/OverviewCard.tsx` where it is a page-level no-access state, and update their tests
- [x] T036 [P] [US3] Pass the same actions to the no-access states in `src/features/notifications/NotificationsPage.tsx` and `src/features/notifications/NotificationDetailPage.tsx`, and update their tests
- [x] T037 [US3] Run `npx playwright test --project=e2e e2e/navigation.spec.ts` and fix every gap it reveals in `src/app/guards/*`, `src/app/resolveReturnPath.ts` or the page involved (e.g. a missing `replace` on a redirect). Record each fix as a finding in `docs/ui-audit.md`

**Checkpoint**: Titles, skip link, focus, `aria-current`, 404/no-access way back, deep links and
Back are proven by unit and e2e tests.

---

## Phase 4: User Story 1 - A stranger runs the five-minute demo (Priority: P1) 🎯 MVP

**Goal**: A public `/demo` guide with eight steps and copyable prompts exists only in demo builds,
the default build has no trace of it, and `docs/demo.md` mirrors it.

**Independent Test**: With demo mode on, someone new follows only the README and the guide and
completes every step. With it off, `/demo` is the 404 page and the bundle has no demo chunk.

### Tests for User Story 1

- [x] T038 [P] [US1] Write `src/shared/lib/useCopyToClipboard.test.ts` with fake timers: `idle` → `copied` on success and back to `idle` after `COPIED_MS` (2,000 ms); a second copy restarts the timer; a rejected `writeText` gives `failed` and logs only the error name at `warn` (no text); no `navigator.clipboard` gives `failed`; `failed` → `copied` on a later success; it never throws
- [x] T039 [P] [US1] Write `src/features/demo/copy.test.ts`: `DEMO_STEPS` has 8 steps in the order and with the titles and link targets of contracts/ui.md § Demo guide; only steps 6 and 7 have prompts, exactly "What is the status of my last order?" and "Cancel my pending order"; every link `to` is a route in `buildRoutes`; `DEMO_ACCOUNTS` are `alice@example.com` (Customer) and `admin@example.com` (Administrator); no string in the module matches `/password\s*[:=]|Passw0rd|a-long-password|fake password/i` or contains a token-like value
- [x] T040 [P] [US1] Write `src/features/demo/components/CopyPromptButton.test.tsx` and `src/features/demo/components/DemoStep.test.tsx`: the button shows "Copy prompt", then "Copied" with a check icon, and the polite status region says "Prompt copied."; on failure the button returns to "Copy prompt" and the status and visible text say "Couldn't copy. Select the prompt and copy it by hand."; the button has `aria-describedby` pointing to its `q`; the step renders `h2` "{n}. {title}", the instruction, "What to look for: …" and the link "Open {label}"; axe in each
- [x] T041 [P] [US1] Write `src/features/demo/DemoPage.test.tsx`: `h1` "Demo guide", the intro, the "Example accounts" `dl`, the sentence "Passwords are in the ecommerce-infra README. Sign-in is never filled in for you.", an `ol` of 8 panels in order, title "Demo guide | Parcel", the same content signed out and signed in, axe check
- [x] T042 [P] [US1] Extend `src/app/routes.test.tsx`: with `loadDemo` passed, `/demo` renders the guide publicly (no session); without it, `/demo` renders "Page not found"
- [x] T043 [P] [US1] Extend `scripts/bundle-budget.test.ts` for `demoSources(manifest)` (returns every `src/features/demo/` source in a Vite manifest, empty when none)
- [x] T044 [P] [US1] Extend `src/features/assistant/components/Starters.test.tsx` with a comment and assertion pinning the two starter literals shared with the demo guide (research R9), so a change in one feature shows up in the other's test
- [x] T045 [P] [US1] Write `e2e/demo.spec.ts` (project `demo`, port 4174): the eight steps in order with working links; with `clipboard-read`/`clipboard-write` granted, "Copy prompt" shows "Copied" and the clipboard holds the exact prompt; with permission denied, the failure message shows and the prompt stays selectable; following the sign-in link opens an empty sign-in form; the page text contains no password
- [x] T046 [P] [US1] Extend `e2e/smoke.spec.ts` (project `e2e`, default build): `/demo` shows "Page not found" and no link to `/demo` exists on the shop page

### Implementation for User Story 1

- [x] T047 [P] [US1] Create `src/shared/lib/useCopyToClipboard.ts` (`CopyState`, `COPIED_MS = 2_000`, `copy(text)` calling `navigator.clipboard.writeText` only when present, `'failed'` on rejection with `logger.warn` of the error name only, timer cleared on unmount) and list it in `src/shared/lib/README.md`
- [x] T048 [P] [US1] Create `src/features/demo/copy.ts` with `DEMO_STEPS` (order, title, instruction, lookFor, `link { to, label }`, optional `prompts`) using the titles, links, prompts and "What to look for" notes of contracts/ui.md § Demo guide, `DEMO_ACCOUNTS` (role, email, passwordWhere "ecommerce-infra README") and every other guide string (intro, headings, copy feedback)
- [x] T049 [US1] Create `src/features/demo/components/CopyPromptButton.tsx` (uses `useCopyToClipboard` and `shared/ui` `Button` and icons; "Copy prompt" / "Copied" with a check icon; polite `role="status"` region; inline failure text; `aria-describedby` prop) and `src/features/demo/components/DemoStep.tsx` (panel `li` with `h2`, instruction, "What to look for", router `Link` "Open {label}", and for each prompt a `<q id>` plus `CopyPromptButton`)
- [x] T050 [US1] Create `src/features/demo/DemoPage.tsx` (`PageTitle page="Demo guide"`, `h1`, intro, "Example accounts" `dl` from `DEMO_ACCOUNTS`, password sentence, `ol` of `DemoStep`), `src/features/demo/pages.ts` (lazy target exporting `DemoPage` as the default component the loader expects, same shape as the styleguide loader) and `src/features/demo/index.ts`; the feature imports only `@/shared/*`
- [x] T051 [US1] Add `loadDemo` to `RouteOptions` and export `demoLoader = () => import('@/features/demo/pages')…` in `src/app/routes.tsx`, registering `/demo` as a public lazy route outside `RequireSession` only when `loadDemo` is defined; in `src/app/App.tsx` pass `loadDemo: import.meta.env.VITE_DEMO_MODE === 'true' ? demoLoader : undefined` (mirroring `loadStyleguide`, no nav link)
- [x] T052 [US1] Add `demoSources(manifest)` to `scripts/bundle-budget.mjs` and its type to `scripts/bundle-budget.d.mts`; in `scripts/check-bundle-size.mjs` fail with "Demo guide found in a build without demo mode" when `process.env.VITE_DEMO_MODE !== 'true'` and `demoSources` is not empty, fail with "Possible password in the bundle: {file}" when any emitted `.js` contains `fake password`, `Passw0rd` or `a-long-password`, and accept `--dist <dir>` and `--skip-budgets` flags for the demo build
- [x] T053 [P] [US1] Add `demo` (public guide, demo builds only, imports only `shared`) to `src/features/README.md`
- [x] T054 [P] [US1] Write `docs/demo.md`: how to start the platform (link to the ecommerce-infra README) and the app, how to enable demo mode (bash and PowerShell commands from quickstart §2), the example accounts (emails only, passwords in the ecommerce-infra README), the same eight steps and "What to look for" notes as `src/features/demo/copy.ts`, and the known limitation that step 7 needs a pending order (place a new order and ask right away)
- [x] T055 [US1] Run `npm run check` (no demo row in the bundle table) and `npx playwright test --project=demo --project=e2e`, then verify quickstart §2 by hand on both builds

**Checkpoint**: The demo guide works in demo builds and is provably absent from the default build.
This is the MVP.

---

## Phase 5: User Story 2 - Every screen is consistent and complete (Priority: P1)

**Goal**: Every screen is audited (four states, status badge, copy, keyboard, 360 px, axe), every
gap is fixed, and `docs/ui-audit.md` records the result.

**Independent Test**: Every row of `docs/ui-audit.md` passes every column. Spot-check three screens
against the styleguide and the copy rules.

### Tests for User Story 2

- [x] T056 [P] [US2] Add a test per screen that shows a status (orders list, order detail, order placed, notifications, admin orders, admin order) asserting an unknown status value renders the neutral fallback `StatusBadge` with icon and word, in the existing `*Page.test.tsx` file of each feature (FR-004). Add only the ones that are missing

### Implementation for User Story 2

- [x] T057 [US2] Copy scan (research R21): run `grep -rniE "lorem|todo|placeholder|sample" src --include=*.tsx` excluding tests and the styleguide, and review every heading and button label for sentence case, verb-first wording and one name per action ("Reload the page", "Go to the home page", "Go to the shop", "Go back", "Try again"). Record each gap as a finding in `docs/ui-audit.md`
- [x] T058 [P] [US2] Audit and fix the catalog screens (`src/features/catalog/ShopPage.tsx`, `src/features/catalog/ProductPage.tsx` and their components): four states with skeleton after 300 ms, empty copy that says what to do next, error with retry and request id, stock badge colour + icon + word, copy fixes from T057, keyboard order. Update tests and record findings and row notes in `docs/ui-audit.md`
- [x] T059 [P] [US2] Audit and fix the cart and checkout screens (`src/features/cart/CartPage.tsx`, `src/features/checkout/OrderPlacedPage.tsx` and their components) against the same checklist as T058
- [x] T060 [P] [US2] Audit and fix the orders screens (`src/features/orders/OrdersPage.tsx`, `src/features/orders/OrderDetailPage.tsx` and their components) against the same checklist as T058
- [x] T061 [P] [US2] Audit and fix the notifications screens (`src/features/notifications/NotificationsPage.tsx`, `src/features/notifications/NotificationDetailPage.tsx` and their components) against the same checklist as T058
- [x] T062 [P] [US2] Audit and fix the assistant screen (`src/features/assistant/AssistantPage.tsx` and its components) against the same checklist as T058; the approval card keeps its documented labels
- [x] T063 [P] [US2] Audit and fix the admin screens (`src/features/admin/AdminOverviewPage.tsx`, `AdminOrdersPage.tsx`, `AdminOrderPage.tsx`, `AdminUsagePage.tsx` and their components) against the same checklist as T058
- [x] T064 [P] [US2] Audit and fix the auth screens (`src/features/auth/SignInPage.tsx`, `src/features/auth/RegisterPage.tsx`) and the app screens (`src/app/pages/NotFoundPage.tsx`, no access, `src/app/styleguide/StyleguidePage.tsx`, demo guide) against the same checklist as T058, filling "N/A: reason" where a state does not apply (contracts/ui.md § Four states)
- [x] T065 [US2] Fill "Server-state freshness" in `docs/ui-audit.md` with one row per entry of every key factory (`src/features/*/*Keys.ts`): key, `staleTime`, `refetchOnWindowFocus`, polling (`usePendingPolling` schedule, badge 30 s, or none) and reason. Where a query has no deliberate choice, set one explicitly in its hook and record it as a finding (FR-062)
- [x] T066 [US2] Fill "Backend follow-ups" in `docs/ui-audit.md` (at least: product image field, ecommerce-inventory, `TODO(IMAGES)` / `ProductPlate` placeholder), plus any contract gap found in T058–T064. Nothing is worked around in the UI
- [ ] T067 [US2] Manual pass (quickstart §4 steps 1–3) on each of the 18 screens in the dev server, and update the "Screens" rows of `docs/ui-audit.md` from `TBD` to `Pass` or `N/A: reason` for loading, empty, error, success and keyboard (360px and axe are filled after the sweep in US5/US6)

**Checkpoint**: Every screen has its four states, status badges and consistent copy. The audit
holds the findings, the follow-ups and the freshness table.

---

## Phase 6: User Story 4 - Failures are clear and contained (Priority: P2)

**Goal**: An offline banner, no queued requests, a global recovery screen and per-service isolation
proven with mocked outages.

**Independent Test**: Fail each of inventory, orders, notifications and the assistant in turn with a
mocked network, then switch the browser offline (spec US4).

### Tests for User Story 4

- [x] T068 [P] [US4] Extend `src/app/queryClient.test.ts`: queries and mutations use `networkMode: 'always'`, and mutations are still never retried
- [x] T069 [P] [US4] Write `src/shared/lib/useOnlineStatus.test.ts`: initial value from `navigator.onLine`, `false` after an `offline` event, `true` after `online`, listeners removed on unmount
- [x] T070 [P] [US4] Write `src/shared/ui/OfflineBanner.test.tsx`: with `offline` the `role="status"` region holds the warning icon and "You are offline. Changes will not be sent."; while online the region exists, is empty and has no dismiss button; axe in both states
- [x] T071 [P] [US4] Extend `src/app/AppLayout.test.tsx`: dispatching `offline` shows the banner between header and `main`, `online` hides it
- [x] T072 [P] [US4] Write `src/app/AppErrorBoundary.test.tsx`: a child that throws shows `RecoveryScreen` (wordmark "Parcel", `h1` "Something went wrong", both paragraphs from contracts/ui.md, button "Reload the page" that calls `window.location.reload`); `reportError` is called with `'app-boundary'` and `logger.error` gets only the error name; when `RecoveryScreen` itself throws, the static fallback `h1` and `<a href="/">Reload the page</a>` render; axe check
- [x] T073 [P] [US4] Write `e2e/resilience.spec.ts` (research R8), one `describe` per service routed to `503` while the others answer normally: inventory down → shop and product show errors, orders, notifications, assistant and admin work; orders (GraphQL and REST) down → orders, order detail, checkout and admin orders show errors, shop, cart, notifications and assistant load; notifications down → notifications pages show errors, the header badge shows no count, everything else works; assistant (chat and usage) down → assistant and admin AI usage show errors, everything else works. Plus: `context.setOffline(true)` shows the banner and it hides on `setOffline(false)`; placing an order while offline shows the normal error and no order request is sent after reconnecting

### Implementation for User Story 4

- [x] T074 [P] [US4] Set `networkMode: 'always'` for queries and mutations in `createQueryClient` in `src/app/queryClient.ts`, with a comment citing research R6 (no paused mutations sent on reconnect)
- [x] T075 [P] [US4] Create `src/shared/lib/useOnlineStatus.ts` (`useSyncExternalStore` over `navigator.onLine` and `online`/`offline` events, no pinging) and list it in `src/shared/lib/README.md`
- [x] T076 [P] [US4] Create `src/shared/ui/OfflineBanner.tsx` (persistent polite `role="status"` region, amber pending tokens, warning icon from `src/shared/ui/icons.tsx`, the exact copy, no dismiss, wraps at 360 px, no height while online)
- [x] T077 [US4] Render `<OfflineBanner offline={!useOnlineStatus()} />` between the header and `main` in `src/app/AppLayout.tsx`
- [x] T078 [P] [US4] Create `src/app/RecoveryScreen.tsx` with the layout and copy of contracts/ui.md § Recovery screen (wordmark from `BRAND`, not a link; primary "Reload the page" calling `window.location.reload()`)
- [x] T079 [US4] Create `src/app/AppErrorBoundary.tsx` (class component; fallback `RecoveryScreen` wrapped in a nested minimal boundary whose fallback is plain `h1` + `<a href="/">Reload the page</a>` without primitives; `componentDidCatch` → `reportError('app-boundary', error)` and `logger.error` with the error name only) and wrap `RouterProvider` with it inside `QueryClientProvider` in `src/app/App.tsx`
- [x] T080 [US4] Error-copy review (FR-020): check every `ErrorState` / `Alert` usage across `src/features/**` and `src/app/**` says what happened and what to do, offers "Try again" where a retry makes sense, passes `requestId` when the platform returned one, never shows a raw code as the message and never apologises. Fix and record findings in `docs/ui-audit.md`
- [x] T081 [US4] Run `npx playwright test --project=e2e e2e/resilience.spec.ts` and fix any page that blanks or fails as a whole in the hook involved (e.g. isolate a region's query error), recording each fix as a finding
- [x] T082 [P] [US4] Add `OfflineBanner` (offline state) to `src/app/styleguide/StyleguidePage.tsx` and to `docs/design-system.md` (FR-081)

**Checkpoint**: Offline, crash and single-service-down are handled and tested.

---

## Phase 7: User Story 5 - Quality is measured on every pull request (Priority: P2)

**Goal**: Lighthouse on five signed-out URLs, the bundle table in the job summary, an accessibility
sweep of every route, and blocking e2e and a11y jobs.

**Independent Test**: Open the PR: each quality job runs, the job summary shows the bundle table,
and a deliberately introduced violation fails the right job (spec US5).

### Tests for User Story 5

- [x] T083 [P] [US5] Extend `scripts/bundle-budget.test.ts` for `report(result)` (rows `{ chunk, kind, size, budget, pass }`, initial and lazy, a failing row) and `toMarkdown(rows)` (heading "Bundle sizes (gzip)", right-aligned size and budget columns in kB with one decimal, "✅ pass" / "❌ fail")
- [x] T084 [US5] Write `e2e/sweep.spec.ts` (project `sweep`, plus the demo row on 4174) iterating `SWEEP_ROUTES` from `e2e/support/routes.ts`: for each route, sign in as `as`, apply `mocks`, wait for `ready`, then `expectNoSeriousAxeViolations` at 1280 and 360 px, `expectTitle`, exactly one `h1` with `tabIndex=-1`, and after the loop assert all titles are distinct (SC-009)

### Implementation for User Story 5

- [x] T085 [US5] Add `report(result)` and `toMarkdown(rows)` to `scripts/bundle-budget.mjs` with types in `scripts/bundle-budget.d.mts`; in `scripts/check-bundle-size.mjs` print the table to stdout and append the markdown to `process.env.GITHUB_STEP_SUMMARY` when set (exit behaviour unchanged)
- [x] T086 [P] [US5] Set the URLs in `lighthouserc.json` to `/`, `/cart`, `/orders`, `/assistant` and `/products/SKU-001` on the preview server, keeping the thresholds (performance ≥ 0.90, accessibility ≥ 0.95, CLS ≤ 0.1, median of 3)
- [x] T087 [US5] Run `npx playwright test --project=sweep` once and record every violation as a finding (found by `sweep`) in `docs/ui-audit.md` (baseline for the sweep, R24 pass 1); then fix each at its source in the screen or primitive involved, never with an axe rule exclusion, until the sweep is green
- [x] T088 [US5] In `.github/workflows/ci.yml`: remove `continue-on-error` from the `e2e` job, name it "End-to-end (Playwright)" and run `npx playwright test --project=e2e --project=demo`; add an `a11y` job "Accessibility sweep" running `npx playwright test --project=sweep`; both install Chromium only, upload the report on failure with 7-day retention, use actions pinned by commit SHA, and the header comment lists the jobs of contracts/quality-ci.md § Jobs. Run actionlint locally if available
- [x] T089 [US5] Run Lighthouse locally (`npm run build && npx --yes @lhci/cli@0.16.1 autorun`) on all five URLs under the security headers; fix any score below threshold at its source and record findings, then update the 360px/axe columns already proven by the sweep in `docs/ui-audit.md`

**Checkpoint**: All quality jobs exist, block on failure and are green.

---

## Phase 8: User Story 6 - Works on any screen size and respects motion preferences (Priority: P3)

**Goal**: No sideways scroll at 360/768/1280, every target at least 44×44 px, and no animation
under reduced motion, checked on every route.

**Independent Test**: The sweep passes its layout, target and motion checks on every route.

### Tests for User Story 6

- [x] T090 [US6] Extend `e2e/sweep.spec.ts` per route: `expectNoSidewaysScroll` at 360, 768 and 1280 px; `expectTargetsAtLeast44` at 360 px; with `reducedMotion: 'reduce'`, `expectNoAnimations`; and one case on a pending order with motion allowed that confirms the pending dot is present (so the motion check is not vacuous)

### Implementation for User Story 6

- [x] T091 [US6] Run the extended sweep, record each failure as a finding (found by `sweep`), and fix at the source: wide tables inside `TableScroll`, long product names, order ids and prompts wrapping (`break-words` / `min-w-0`), targets raised to 44 px through `shared/ui` primitives or tokens, and `motion-reduce:` variants on the pending dot, toasts, skeletons and transitions in `src/shared/ui/*`. Any token or primitive change updates `docs/design-system.md` and the styleguide in the same commit (FR-081)
- [ ] T092 [US6] Update the 360px column of every row in `docs/ui-audit.md` to `Pass`, and confirm quickstart §4 step 4 (OS reduce motion) by hand

**Checkpoint**: Layout, targets and motion pass on every route at every width.

---

## Phase 9: User Story 7 - Fast, light and private by default (Priority: P3)

**Goal**: Lazy chunks, no font shift, sane polling, empty storage after a demo, clean dependencies
and documented security headers.

**Independent Test**: Build output, a network recording with a pending order, storage after a demo,
and the dependency audit (spec US7).

### Tests for User Story 7

- [x] T093 [P] [US7] Write `e2e/polling.spec.ts` (research R18): install `page.clock`, mock a pending order on `/orders/:id`, record orders GraphQL requests while advancing 60 s; assert the count matches the 3 s → 15 s schedule of `src/shared/lib/polling.ts` (±1), no two requests for the same order are in flight together, and dispatching `focus`/`blur`/`visibilitychange` adds no request while polling
- [x] T094 [P] [US7] Write `e2e/privacy.spec.ts` (research R19): mocked sign-in, add to cart, place an order and one assistant exchange; then assert `localStorage.length === 0`, `sessionStorage.length === 0`, `indexedDB.databases()` is empty, `document.cookie === ''` and `caches.keys()` is empty; collected console messages contain none of the fake token, fake password, prompt text or fake email

### Implementation for User Story 7

- [x] T095 [US7] Add the `'Schibsted Grotesk Fallback'` `@font-face` (`src: local('Arial')` with `size-adjust`, `ascent-override`, `descent-override`, `line-gap-override` derived from the font's `hhea` metrics, derivation in a CSS comment) to `src/app/styles.css` and insert it into `--font-sans` between the web font and `ui-sans-serif`; document it in `docs/design-system.md` and confirm CLS ≤ 0.1 in Lighthouse (FR-061)
- [x] T096 [US7] Run `npx playwright test --project=e2e e2e/polling.spec.ts e2e/privacy.spec.ts` and fix any duplicate or runaway request in the polling hook or query options, and any storage or log leak at its source; record findings in `docs/ui-audit.md`
- [x] T097 [P] [US7] Dependency review (research R22): check every entry in `package.json` against imports and config, remove any unused one, record in `docs/ui-audit.md` why `axe-core` / `@testing-library/dom` stay (peer dependencies), and confirm `npm audit --audit-level=high` reports nothing (FR-063, FR-073)
- [x] T098 [P] [US7] Confirm `grep -rn "dangerouslySetInnerHTML\|localStorage\|sessionStorage" src` has no hits outside lint config and tests, and that the build's bundle table shows the assistant, admin and demo (demo build) as lazy chunks and no styleguide chunk; record the result in `docs/ui-audit.md` (FR-060, FR-071)
- [x] T099 [P] [US7] Write `docs/security-headers.md` for the Dockerfile chore: the five headers and values from `security-headers.config.ts`, why each is needed, that `vite preview` already enforces them in e2e and Lighthouse, and that dev keeps Vite's defaults for HMR (FR-072)

**Checkpoint**: Performance, polling, privacy and dependency checks pass and are documented.

---

## Phase 10: Polish and cross-cutting concerns

**Purpose**: Documentation, the final audit re-run and PR evidence.

- [x] T100 [P] Rewrite `README.md` for a stranger (research R23): what Parcel is, features of US-01 to US-08, requirements, starting the platform (link to the ecommerce-infra README) and the app, demo mode, every npm script, CI jobs, architecture with a Mermaid diagram (`app → features → shared → /api → gateway → services`), the five known limitations of FR-080, a "Delivery" section linking `docs/security-headers.md`, and links to `docs/demo.md` and `docs/ui-audit.md`
- [x] T101 [P] Update `docs/design-system.md` and `src/app/styleguide/StyleguidePage.tsx` for `PageTitle` (non-visual, documented only) and `NoAccessState` with the actions slot (FR-081), checking that the `OfflineBanner` and fallback font entries from T082 and T095 are present
- [x] T102 Run `git grep -n "'Shop'"` and `git grep -ni "shop" -- README.md docs` and confirm "Shop" appears only as the page and nav name, never as the brand (FR-007, quickstart §6)
- [ ] T103 Final audit re-run (R24 pass 3): `npm run check`, `npm run e2e` (all three projects) and Lighthouse; set every remaining cell in "Screens" of `docs/ui-audit.md` to `Pass` or `N/A: reason`, and make sure every finding has its fix and commit (no `open`, no "suppressed")
- [ ] T104 Real stack (quickstart §5, once): follow `docs/demo.md` with demo mode on and time it, stop inventory, orders, notifications and ai one at a time, and check devtools storage after the demo; record the date and results in `docs/ui-audit.md`
- [x] T105 Collect PR evidence (quickstart §8) with fake data only in `../us08-pr-evidence/`: the demo guide, offline banner, recovery screen, 404 with "Go back", no access with actions, a browser tab title, and the job-summary bundle table; draft the PR description with the maintainer follow-up to require Quality gate, Lighthouse CI, End-to-end (Playwright), Accessibility sweep and Workflow lint (quickstart §7)

---

## Dependencies and execution order

### Phase dependencies

- **Setup (Phase 1)**: none. T002 must run before any code change.
- **Foundational (Phase 2)**: after Setup. Blocks every story.
- **US3 (Phase 3)**: after Foundational. Uses `PageTitle`, the brand and the Playwright projects.
- **US1 (Phase 4)**: after Foundational. Independent of US3 except that both touch
  `src/app/routes.test.tsx` (do T042 after T024, or merge them carefully).
- **US2 (Phase 5)**: after Foundational. Best after US3 and US1 so the audit sees the final 404,
  no-access and demo screens. T067 fills only the manual columns.
- **US4 (Phase 6)**: after Foundational. Independent of the other stories.
- **US5 (Phase 7)**: after Foundational (T021, T022). The sweep's demo row needs US1.
- **US6 (Phase 8)**: after US5 (extends `e2e/sweep.spec.ts`).
- **US7 (Phase 9)**: after Foundational. T098's demo lazy-chunk check needs US1.
- **Polish (Phase 10)**: after all stories.

### Shared-file hot spots (do not run these in parallel)

- `src/app/routes.test.tsx`: T024, T042
- `src/app/App.tsx`: T051, T079
- `src/app/AppLayout.tsx`: T006, T077
- `e2e/sweep.spec.ts`: T084, T090
- `scripts/bundle-budget.mjs` / `check-bundle-size.mjs`: T052, T085
- `src/shared/lib/README.md`: T031, T047, T075
- `src/app/styleguide/StyleguidePage.tsx`: T009, T064, T082, T101
- `docs/ui-audit.md`: almost every story appends findings; append, never rewrite

### Within each story

- Tests first, see them fail, then implement.
- `shared` hooks and primitives before the pages and `app` wiring that use them.
- Run the story's e2e spec and fix gaps before the checkpoint.

---

## Parallel examples

### Foundational

```text
T010 catalog titles   T011 cart/checkout titles   T012 orders titles   T013 notifications titles
T014 assistant title  T015 auth titles            T016 admin titles
T019 security headers T021 a11y helpers           T022 sweep route list
```

### User Story 3

```text
T024 routes titles test   T025 useCanGoBack test   T026 NoAccessState test
T027 NotFoundPage test    T028 guards/RouteError   T029 skip link/focus   T030 navigation.spec
then: T031 useCanGoBack, T035 admin actions, T036 notifications actions
```

### User Story 1

```text
T038 useCopyToClipboard test  T039 copy test  T040 step/button tests  T041 DemoPage test
T043 bundle demoSources test  T044 starters literal  T045 demo.spec  T046 smoke /demo 404
then: T047 useCopyToClipboard  T048 copy.ts  T053 features README  T054 docs/demo.md
```

### User Story 2

```text
T058 catalog  T059 cart/checkout  T060 orders  T061 notifications
T062 assistant  T063 admin  T064 auth + app screens
```

### User Story 4

```text
T068 queryClient test  T069 useOnlineStatus test  T070 OfflineBanner test
T071 AppLayout test    T072 AppErrorBoundary test  T073 resilience.spec
then: T074 networkMode  T075 useOnlineStatus  T076 OfflineBanner  T078 RecoveryScreen
```

### User Story 7

```text
T093 polling.spec  T094 privacy.spec  T097 dependency review  T098 lazy/HTML check
T099 docs/security-headers.md
```

---

## Implementation strategy

### MVP first

1. Phase 1 (baseline recorded before any change).
2. Phase 2 (brand, `PageTitle`, lint, headers, Playwright projects).
3. Phase 3 (US3) then Phase 4 (US1): the demo guide works on a build where every page is titled
   and navigable. **Stop and validate**: quickstart §2, `npx playwright test --project=demo`.

### Incremental delivery

1. US3 + US1 → demoable.
2. US2 → audit filled and gaps fixed.
3. US4 → failures contained.
4. US5 → CI measures and blocks.
5. US6 + US7 → layout, motion, performance and privacy verified.
6. Polish → README, final audit re-run, evidence, PR.

Commit after each task or logical group with `feat(US-08)`, `fix(US-08)`, `test(US-08)`,
`docs(US-08)` or `ci(US-08)`, and never commit a failing gate.

## Notes

- [P] tasks touch different files and have no dependency on an unfinished task.
- Each finding goes into `docs/ui-audit.md` with its fix and commit. Nothing is suppressed.
- No endpoint, field, enum or event is added. A contract gap is a backend follow-up.
- No new dependency (research R22).
