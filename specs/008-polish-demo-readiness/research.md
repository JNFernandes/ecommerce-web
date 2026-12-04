# Research: US-08 Polish and demo readiness

**Date**: 2026-12-04 · **Spec**: [spec.md](spec.md) · **Plan**: [plan.md](plan.md)

The spec has no open NEEDS CLARIFICATION (brand and Lighthouse state were settled on 2026-12-04).
These are the technical decisions that the plan relies on. Each one was checked against the code
on `main` at `7166bdf`.

---

## R1 Brand constant moves to `shared` and becomes "Parcel"

- **Decision**: Replace `src/app/brand.ts` with `src/shared/lib/brand.ts`. It exports
  `BRAND = 'Parcel'` and `documentTitle(page: string): string` (returns `` `${page} | ${BRAND}` ``).
  `AppLayout` keeps passing `BRAND` to `AppHeader` as the wordmark. Tests and e2e specs import the
  constant or match the literal "Parcel". The Shop page keeps "Shop" as its page name and nav
  label, because that is the page and not the brand (FR-007).
- **Rationale**: Titles are set by features and by `shared/ui`, and neither may import `app`.
  With one constant, the rename is one line, and a test can assert that no "Shop" brand text is
  left.
- **Alternatives**: Keep the constant in `app` and pass titles up through context. This adds
  wiring for a static string. Hard-coding "Parcel" in each title has no single source.

## R2 Document titles through one primitive

- **Decision**: New `shared/ui/PageTitle` (`{ page: string }`). It renders React 19's hoisted
  `<title>{documentTitle(page)}</title>`. Every `<title>` in the codebase (about 25 places, listed
  by `grep "title>"`) is replaced by it. Page names come from the table in
  [contracts/ui.md](contracts/ui.md#page-titles). Item pages pass a short identifier once it is
  known (`shortOrderId` for orders, the product name for products, the notification type label for
  notifications), and the bare page name while loading or on failure ("Order | Parcel").
  A lint rule bans raw `<title>` JSX outside `PageTitle` (`JSXOpeningElement[name.name='title']`).
- **Rationale**: React 19 already hoists `<title>` and handles the last one rendered. One
  primitive enforces the pattern. The lint rule keeps new pages from bypassing it.
- **Alternatives**: `useEffect(() => { document.title = … })` misses the declarative unmount
  behaviour and needs cleanup. A route `handle.title` read by the layout cannot see item data.

## R3 Skip link and focus already work: verify and test only

- **Decision**: Keep `PageShell` (skip link first, `#main-content` with `tabIndex=-1`) and
  `useRouteFocus` unchanged. Add the missing tests from FR-090: the skip link is the first Tab
  stop and moves focus to `main`, and focus moves to `h1` on a pathname change but not on a
  search-only change. These run in `layout.test.tsx` and `useRouteFocus.test.tsx` and in the
  sweep (R14) for every route. The sweep also asserts exactly one `h1` with `tabIndex=-1` per
  route.
- **Rationale**: The behaviour exists (Starting point). The gap is proof across all routes.

## R4 "Go back" on 404 and not-authorized pages

- **Decision**: New `shared/lib/useCanGoBack()`. It returns `true` when React Router's history
  state index (`window.history.state?.idx`) is above 0. `NotFoundPage` offers "Go to the home
  page" and, when it can, "Go back" (`navigate(-1)`). `NoAccessState` gains an `actions`
  slot. `RequireRole`, `RouteError` (403) and the admin pages' no-access state render
  "Go to the shop" plus "Go back" when possible.
- **Rationale**: FR-014 asks for "back to the previous page when there is one". `idx` is set by
  React Router's browser history on every entry, so this works without our own bookkeeping. A
  first-load deep link (idx 0) shows no dead "Go back" button.
- **Alternatives**: Always show "Go back". On a first load it would leave the app.

## R5 Deep links and Back: covered by e2e per route family

- **Decision**: New `e2e/navigation.spec.ts`. It covers one deep link per signed-in family
  (order detail with a query, notifications, cart, assistant, admin AI usage with its range query)
  that lands on the exact address after sign-in. It also checks that external
  (`https://evil.example`) and protocol-relative (`//evil.example`) return addresses land on `/`.
  Back is checked after sign-in (not to `/sign-in`), after sign-out (not to signed-in data: the
  guard redirects), after placing an order (order-placed or orders, never re-submitted: placement
  already navigates with `replace`, which the test confirms), and through admin sub-navigation.
  Gaps found while writing these tests are fixed in the guard or page involved.
- **Rationale**: Back-button behaviour only exists in a real history stack. Vitest's memory router
  would prove nothing about the browser.

## R6 Offline banner and no queued requests

- **Decision**:
  - `shared/lib/useOnlineStatus()` is `useSyncExternalStore` over `navigator.onLine` and the
    `online` / `offline` events.
  - New primitive `shared/ui/OfflineBanner` (amber tint, warning icon, the words "You are offline.
    Changes will not be sent."). It is inside a persistent `role="status"` region, so the
    announcement is polite. It has no dismiss button. `AppLayout` renders it between the header
    and `main`, and it takes no layout space while online (empty region).
  - **TanStack Query `networkMode: 'always'`** for queries and mutations in `createQueryClient`.
    The default (`'online'`) _pauses_ mutations offline and **sends them on reconnect**, which is
    exactly the queued sending that the spec forbids. With `'always'`, an offline request fails at
    once through `shared/api` (network error → the normal error state), and mutations are still
    never retried.
- **Rationale**: FR-021 and edge cases ("no request is queued", "fails with its normal error").
  The browser signal is the agreed source (Assumptions). A gateway outage is shown in each
  region's own error state.
- **Alternatives**: Keep `'online'` and cancel paused mutations on reconnect. That is racy and
  still shows a paused UI with no error.

## R7 Global error boundary with a static last resort

- **Decision**: `src/app/AppErrorBoundary.tsx` is a class component around `RouterProvider`
  inside `QueryClientProvider` in `App`. It catches errors that no route boundary handles (provider
  failures and errors thrown while rendering the root layout before a route boundary applies).
  The fallback is `RecoveryScreen`: a full page with the wordmark, an `h1` "Something went wrong",
  "Reloading signs you out, because your session is kept only in this tab.", and a primary
  button "Reload the page". `componentDidCatch` calls `reportError('app-boundary', error)` and
  `logger.error` with the error name only. The fallback is itself wrapped in a second minimal
  boundary that renders plain markup (an `h1` and an `<a href="/">Reload the page</a>`) with no
  primitives. `RouteError`'s retry label changes from "Reload page" to "Reload the page" for one
  name per action (FR-005).
- **Rationale**: React still needs a class for boundaries. The route `ErrorBoundary` cannot catch
  failures above the router. The nested fallback covers the edge case "an error inside the
  recovery screen itself".

## R8 Single service down: verified with mocked networks in e2e

- **Decision**: New `e2e/resilience.spec.ts`, with one `describe` per service. It routes that
  service's paths to `503` (inventory REST, orders GraphQL and REST, notifications REST, AI chat
  and usage) while the others answer normally, then visits every screen in the spec's
  expectations for that case. Current behaviour already isolates regions (route boundaries, the
  badge returns `count: null` on failure). Any page that blanks or fails as a whole is fixed in its
  hook, and the fix is listed in the audit. A one-time manual check with a stopped compose
  container is recorded in `docs/ui-audit.md`.
- **Rationale**: FR-023 needs automated coverage. `page.route` can fail one service in a full
  production build without a backend.

## R9 Demo mode is a build-time flag, and the guide is a feature

- **Decision**:
  - `VITE_DEMO_MODE` is declared in `vite-env.d.ts` and documented in `.env.example` as
    `VITE_DEMO_MODE=false`.
  - `App.tsx` passes `loadDemo: import.meta.env.VITE_DEMO_MODE === 'true' ? demoLoader :
undefined` to `buildRoutes`, mirroring `loadStyleguide`. Vite replaces the expression at build
    time, so with the flag off the dynamic import is dropped and no chunk is emitted. `/demo` then
    falls through to `*` (404).
  - The guide lives in a new feature, `src/features/demo` (`DemoPage`, `DemoStep`, `copy.ts`). It
    imports only `shared` and does not import the assistant feature. Its two starter prompts are
    its own copy, with the same words as the assistant starters ("What is the status of my last
    order?", "Cancel my pending order"). A test in each feature asserts the literal strings, so a
    change in one shows up.
  - `scripts/check-bundle-size.mjs` also fails if the default build's manifest contains any
    `src/features/demo/` source while `VITE_DEMO_MODE` is not `true` (FR-030 "absent from the
    build").
  - The route is public (outside `RequireSession`). No header or footer link is added.
- **Rationale**: Same proven pattern as the styleguide. The feature layer is where screens live
  (principle I). `features/*` is already matched by the boundaries config.
- **Alternatives**: Runtime flag from `/config.json`. The guide would ship in every bundle, which
  breaks AC 4. Put it in `src/app/demo`. `app` is bootstrap-only, and the guide is a screen with a
  hook.

## R10 Copy to clipboard with announced result

- **Decision**: `shared/lib/useCopyToClipboard()` returns `{ state: 'idle' | 'copied' | 'failed',
copy(text) }`. It calls `navigator.clipboard.writeText` only when present. Any rejection (insecure
  context, permission denied) gives `'failed'`, and the error name is logged at `warn` with no text.
  `'copied'` returns to `'idle'` after 2,000 ms, and a new copy restarts the timer. The `DemoStep`
  button shows "Copy prompt" → "Copied" (check icon). A polite status region says "Prompt copied."
  or "Couldn't copy. Select the prompt and copy it by hand." The prompt is shown in a `<q>` with
  `user-select` intact and is linked to the button with `aria-describedby`, so two "Copy prompt"
  buttons are told apart.
- **Rationale**: AC 2 and edge case "clipboard unavailable". No dependency is needed.

## R11 Demo script content and example accounts

- **Decision**: Eight steps (FR-031). Each has a title, instruction, "What to look for" and a link:
  1. Sign in (or register Alice) at `/sign-in`.
  2. Browse the shop at `/`.
  3. Add to cart from a product page (`/`).
  4. Place the order at `/cart`.
  5. Watch it confirm at `/orders`.
  6. Ask the assistant at `/assistant`, with the prompt "What is the status of my last order?".
  7. Request a cancellation and approve it at `/assistant`, with the prompt "Cancel my pending
     order" and the approval card.
  8. As the administrator, open the AI usage at `/admin/ai-usage`.

  The accounts shown are `alice@example.com` (customer, registered in step 1 as in the infra
  README) and `admin@example.com` (administrator, seeded from `ADMIN_EMAIL`). The guide says:
  "Passwords are in the ecommerce-infra README. Sign-in is never filled in for you." Neither the
  guide nor the bundle has a password. Links are plain router links, so the sign-in form opens
  empty.

- **Rationale**: Matches the Assumptions and FR-033. Step 7 needs a _pending_ order. In the
  compose stack, orders confirm within seconds, so the guide says to place a second order and ask
  right away, or to cancel a pending one if one is shown. This is recorded as a known limitation
  in `docs/demo.md`.

## R12 Lighthouse URLs: signed out, five pages

- **Decision**: `lighthouserc.json` URLs become `/`, `/cart`, `/orders`, `/assistant` (the last
  three redirect to sign-in with `returnTo`, per Clarifications) and `/products/SKU-001` (kept
  from before, still a main public route). The thresholds are unchanged. The production preview is
  served with the security headers (R16), so the audit also runs under the CSP.
- **Rationale**: FR-040 lists four "MUST" URLs. Dropping the product page would lose coverage
  that already exists. `/sign-in` is still measured through the redirects.

## R13 Bundle report in the job summary

- **Decision**: `scripts/bundle-budget.mjs` gains a pure `report(result)` function that returns rows
  `{ chunk, kind: 'initial' | 'lazy', size, budget, pass }` and `toMarkdown(rows)`. The CLI prints
  the table to stdout, and when `GITHUB_STEP_SUMMARY` is set it appends the markdown table with a
  heading "Bundle sizes (gzip)". The failure behaviour is unchanged (exit 1 with the names).
  `bundle-budget.test.ts` covers the rows, markdown and pass/fail.
- **Rationale**: FR-041. This keeps the build script the single owner of the budgets, with no new
  action and no third-party reporter.

## R14 Accessibility, responsive and target sweep as a Playwright project

- **Decision**: New `e2e/sweep.spec.ts`, driven by a route list (`e2e/support/routes.ts`, see
  [data-model.md](data-model.md#sweep-route)) that covers every route in its main state with
  mocked data, plus 404, not-authorized (customer on `/admin`) and demo. Signed-in routes are
  reached through the real sign-in form with mocked Identity (no bypass in shipped code). For each
  route it checks:
  - axe has no serious or critical violation, at 1280 and 360 px, with the message naming the
    route and the rule id;
  - there is no sideways scroll at 360, 768 and 1280 (`scrollWidth <= clientWidth`);
  - every visible `a`, `button`, `input`, `select`, `textarea` and `[role=tab]` is at least
    44×44 px, except links inside running text (`p a`, `li > p a`), which is WCAG 2.5.8's inline
    exception;
  - with `reducedMotion: 'reduce'`, `document.getAnimations()` is empty, and with motion allowed
    on a pending order the dot is present;
  - `document.title` matches `"{Page} | Parcel"`, and titles are distinct across routes (SC-009);
  - there is one `h1`.

  Playwright gets three projects: `e2e` (the existing specs plus navigation, resilience and
  privacy), `demo` (`demo.spec.ts` plus the demo row of the sweep, against a demo-mode build) and
  `sweep`. There are two `webServer` entries: the default build on 4173 (`dist/`) and a demo build
  on 4174 (`VITE_DEMO_MODE=true vite build --outDir dist-demo` through `webServer.env`, then
  `vite preview --outDir dist-demo`). The demo build skips the bundle check (it is not shipped).

- **Rationale**: FR-042, FR-050, FR-052 and SC-004/006/009 all need "every route". Mocked
  `page.route` data already exists in `e2e/support/*`. One project per CI job keeps them
  separately required.
- **Alternatives**: Build once with demo mode on for all e2e runs. Every e2e run would then test a
  build that is never shipped, and the 404-when-off behaviour could not be seen end to end.

## R15 CI jobs become blocking

- **Decision**: In `ci.yml`, the `e2e` job loses `continue-on-error` and becomes
  "End-to-end (Playwright)" running `--project=e2e --project=demo`. A new `a11y` job,
  "Accessibility sweep", runs `--project=sweep`. Both install Chromium only and upload the report
  on failure. The header comment is updated. Making them **required** is a branch-protection
  setting on GitHub. The maintainer applies it (quickstart §7 gives the exact checks), because it
  changes repository settings outside this PR.
- **Rationale**: FR-042, AC 5.4. Actions stay pinned by SHA. actionlint covers the change.

## R16 Security headers: documented and enforced on `preview`

- **Decision**: New `docs/security-headers.md` for the Dockerfile chore:
  - `Content-Security-Policy: default-src 'self'; script-src 'self'; style-src 'self';
img-src 'self' data:; font-src 'self'; connect-src 'self'; object-src 'none';
base-uri 'self'; form-action 'self'; frame-ancestors 'none'`
  - `X-Content-Type-Options: nosniff`
  - `Referrer-Policy: strict-origin-when-cross-origin`
  - `X-Frame-Options: DENY`
  - `Cross-Origin-Opener-Policy: same-origin`

  The same headers are set in `vite.config.ts` `preview.headers`, from one exported object in
  `security-headers.config.ts` at the root. The e2e and Lighthouse runs therefore execute under the
  real policy, and any inline script or style breaks tests. Dev keeps Vite's defaults, since HMR
  needs inline scripts. The README "Delivery" section links the doc.

- **Rationale**: FR-072 and principle II. Enforcing the CSP in tests turns the documentation into
  a checked fact.
- **Risk**: React 19 `<title>` is fine. If a production chunk injects a `<style>`, the run shows
  it, and the policy is fixed at the source, not relaxed to `'unsafe-inline'`.

## R17 Fonts: keep `swap`, add a metric-matched fallback

- **Decision**: Fontsource already ships `font-display: swap` and the Latin subsets (verified in
  `latin-400.css`). Add `@font-face { font-family: 'Schibsted Grotesk Fallback'; src:
local('Arial'); size-adjust / ascent-override / descent-override / line-gap-override }` in
  `styles.css`. The values are derived once from the font's `hhea` metrics, and the derivation is
  noted in the CSS comment and `docs/design-system.md`. It goes into `--font-sans` between the
  web font and `ui-sans-serif`. Lighthouse CLS proves it.
- **Rationale**: FR-061 asks for "no layout shift above the threshold" at swap. A tuned local
  fallback removes most of the reflow at no byte cost.
- **Alternatives**: `font-display: optional`. The first visit could show the fallback for good.
  Preloading all four weights costs initial bytes on every route.

## R18 Query freshness inventory and a request-count test

- **Decision**: The audit gets a "Server-state freshness" table, with one row per query key
  factory entry: the key, `staleTime`, `refetchOnWindowFocus`, polling and why. The current
  default is `staleTime: 30_000` and focus refetch on, with polling from `usePendingPolling`.
  Any query without a deliberate choice gets one. Request counts are checked by
  `e2e/polling.spec.ts`: Playwright `page.clock` drives a pending order on `/orders/:id` for
  60 s while orders GraphQL calls are recorded. It asserts that the count matches the documented
  3 s → 15 s schedule (±1), that two requests for the same key are never in flight together, and
  that focus/blur events do not add requests while polling.
- **Rationale**: FR-062 and AC 7.3. A real browser clock and network give the only trustworthy
  count.

## R19 Storage and log privacy check

- **Decision**: `e2e/privacy.spec.ts` runs sign-in, add to cart, place order and one assistant
  exchange, all mocked. Then `page.evaluate` asserts that `localStorage.length === 0`,
  `sessionStorage.length === 0`, `indexedDB.databases()` is empty, `document.cookie === ''` and
  `caches.keys()` is empty. Collected console messages must not contain the fake token, the fake
  password, the user's prompt text or the fake email. The lint rules that ban
  `dangerouslySetInnerHTML` and storage already exist, and the audit records them. The bundle check
  (R9) also scans `dist/**/*.js` for the fake fixture password strings and `Passw0rd`, as a
  tripwire for SC-008.
- **Rationale**: FR-070, FR-071 and SC-008.

## R20 Lint additions

- **Decision**:
  - Add to `designSyntax`: arbitrary font families (`font-[`), `rgb(` / `hsl(` / `oklch(`
    outside arbitrary brackets, and the raw `<title>` ban (R2).
  - Apply `designSyntax` to `src/app/**/*.tsx` (layouts, guards, pages), not only to features and
    `shared/ui`. The styleguide is included.
  - `no-console` already covers everything.
- **Rationale**: FR-006 ("font stack" was not yet linted, and `app` was outside the design rules).

## R21 Copy review rules

- **Decision**: `docs/ui-audit.md` records the copy pass. Sentence case. One name per action
  across a flow: "Reload the page", "Go to the home page", "Go to the shop", "Go back", "Try again"
  for retries (current variants like "Retry" stay only where the design system documents them, for
  example the approval card). Error messages say what happened and what to do, with no apology and
  no raw code, and the reference id comes from `ErrorState`'s `requestId`. Placeholder and filler
  scan: `grep -ri "lorem\|todo\|placeholder\|sample"` over `src/**/*.tsx` outside tests and the
  styleguide.
- **Rationale**: FR-005 and FR-020. A written rule makes the review repeatable.

## R22 Dependencies

- **Decision**: Check every entry in `package.json` with a grep of imports and config. Every
  runtime dependency is imported. `axe-core` and `@testing-library/dom` are peer dependencies of
  `vitest-axe` / `@axe-core/playwright` and `@testing-library/react`. They stay, and the reason is
  recorded in the audit. Nothing is added: Lighthouse CI is still run through `npx` with a pinned
  version. `npm audit --audit-level=high` stays in the quality job.
- **Rationale**: FR-063 and FR-073 with no new tooling dependency.

## R23 Documentation

- **Decision**:
  - `README.md` is rewritten for a stranger. It covers what it is, the features of US-01 to US-08,
    requirements, starting the platform (link to the ecommerce-infra README) and the app, demo
    mode, scripts, CI, architecture with a Mermaid diagram (`app → features → shared → /api →
gateway → services`), the known limitations from FR-080, and links to `docs/demo.md`,
    `docs/ui-audit.md` and `docs/security-headers.md`.
  - `docs/demo.md` has the same eight steps as the guide, start-up, enabling demo mode and the
    accounts (emails only).
  - `docs/design-system.md` and `/styleguide` are updated for `OfflineBanner`, `PageTitle`
    (documented as a non-visual primitive), the fallback font and the `NoAccessState` actions slot.
  - `src/features/README.md` lists `demo`.
  - `CLAUDE.md` is untouched (no command or rule changes), except "Shop" if it is mentioned
    (it is not).
- **Rationale**: FR-034, FR-080, FR-081 and the documentation standards.

## R24 How the audit is produced

- **Decision**: `docs/ui-audit.md` is filled in three passes:
  1. **Baseline**: run the sweep, Lighthouse and lint on the unchanged code, and record every
     violation as a finding (FR-043: fixed, never suppressed).
  2. **Manual pass** per screen: four states (forced with MSW in dev or by component tests),
     keyboard-only walk, 360 px.
  3. **Re-run** after the fixes, so that every cell is "Pass" or "N/A: reason".

  The findings table records each gap with its fix commit. Backend follow-ups record the service,
  what is needed and why (for example, no product images, Inventory `TODO(IMAGES)`).

- **Rationale**: FR-001 to FR-003 and SC-002. The automated checks keep the table honest.
