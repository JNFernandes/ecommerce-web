# Implementation Plan: US-08 Polish and demo readiness

**Branch**: `feature/US-08-polish-demo-readiness` | **Date**: 2026-12-04 | **Spec**: [spec.md](spec.md)

**Input**: Feature specification from `specs/008-polish-demo-readiness/spec.md`

## Summary

This story adds no product feature. It makes every screen consistent, lets a stranger demo the app
in five minutes, and puts quality measurements in CI that block merges.

- **Orientation**: The brand becomes **Parcel**, from one constant in `shared/lib/brand.ts`. A new
  `PageTitle` primitive is the only way to set a `<title>` (lint-enforced) and gives
  "{Page} | Parcel" on every route. The 404 and no-access pages get "Go back" when there is
  history. Skip link, heading focus and deep links are proven per route.
- **Resilience**:
  - An `OfflineBanner` shows from the browser's online signal.
  - TanStack Query moves to `networkMode: 'always'`. Otherwise mutations are _paused and sent on
    reconnect_, which the spec forbids.
  - A global `AppErrorBoundary` shows a recovery screen with "Reload the page", backed by a static
    last resort.
  - Single-service outages are tested per service.
- **Demo**: a public `/demo` guide in a new `features/demo`, included only when
  `VITE_DEMO_MODE=true` (build-time, the same tree-shaking pattern as the styleguide; the bundle
  check proves it is absent). It has eight steps, example account emails (never passwords) and
  "Copy prompt" buttons with announced feedback. `docs/demo.md` mirrors it.
- **Measurement**:
  - Lighthouse covers `/`, `/cart`, `/orders`, `/assistant` (signed out) and the product page.
  - The bundle table goes to the job summary.
  - A Playwright **sweep** project checks every route for axe, 360/768/1280 overflow, 44 px
    targets, reduced motion and titles.
  - New e2e specs cover navigation/back, resilience, polling request counts and storage privacy.
  - `vite preview` serves the documented security headers, so every e2e and Lighthouse run
    executes under the real CSP.
  - The e2e job becomes blocking, and a new accessibility job is added.
- **Audit**: `docs/ui-audit.md` (18 screens × 9 columns, findings, backend follow-ups, query
  freshness) is produced from a baseline run, a manual pass and a re-run. Every finding is fixed,
  never suppressed.

Details: [research.md](research.md) (R1–R24) · [data-model.md](data-model.md) ·
[contracts/](contracts/) · [quickstart.md](quickstart.md).

## Technical Context

**Language/Version**: TypeScript ~6.0 (strict, `noUncheckedIndexedAccess`), Node ≥ 24.

**Primary Dependencies**: React 19 (hoisted `<title>`, class error boundary), React Router 8,
TanStack Query 5 (`networkMode`), Tailwind CSS 4, Fontsource. Dev: Playwright 1.65
(`page.clock`, projects, multiple `webServer`), `@axe-core/playwright`, Lighthouse CI 0.16.1 via
pinned `npx`. **No new dependency** (R22).

**Storage**: N/A. Nothing is added to browser storage, and `privacy.spec.ts` asserts all storage
is empty after a demo. Online status and copy state are derived or local.

**Testing**:

- Vitest with Testing Library and vitest-axe for the new primitives, hooks, `features/demo`,
  `AppErrorBoundary`, routes (titles, demo gating), and `bundle-budget` (report and markdown).
- Playwright in three projects (`e2e`, `demo`, `sweep`), with two preview servers (default build
  on 4173, demo build on 4174), both with security headers.

**Target Platform**: Evergreen browsers, same origin (`/api` through the gateway). CI is
`ubuntu-latest` with Chromium.

**Project Type**: Single-page web application (frontend only).

**Performance Goals**: Lighthouse performance ≥ 90, accessibility ≥ 95 and CLS ≤ 0.1 on five
URLs. Initial JS ≤ 200 kB gzipped and lazy chunks ≤ 100 kB. The demo chunk exists only in demo
builds. A fallback font with matched metrics keeps the swap shift small (R17).

**Constraints**:

- No endpoint, field, enum or event is added.
- No password or token appears in the bundle or the guide, and sign-in is never prefilled.
- No suppression of violations found (FR-043).
- No request queues while offline.
- The styleguide stays dev-only.
- Required-check settings are changed by the maintainer, not by this PR.

**Scale/Scope**:

- 18 audited screens.
- About 25 title call sites move to `PageTitle`.
- 4 new `shared/lib` modules (`brand`, `useOnlineStatus`, `useCanGoBack`, `useCopyToClipboard`)
  and 2 new primitives (`PageTitle`, `OfflineBanner`). `NoAccessState` changes.
- 1 new feature (`demo`: 1 page, 2 components, copy).
- 3 new app files (`AppErrorBoundary`, `RecoveryScreen`, the removed `brand.ts`).
- 6 new or changed e2e specs plus the route list.
- 2 changed scripts, and changes to CI, Lighthouse, Playwright, Vite, ESLint and `.env.example`.
- 4 new or rewritten docs (`ui-audit.md`, `demo.md`, `security-headers.md`, README).

No NEEDS CLARIFICATION remain. The brand and the Lighthouse state were settled in Clarifications
(2026-12-04). The technical choices are R1–R24.

## Constitution Check

_GATE: Must pass before Phase 0 research. Re-checked after Phase 1 design (below)._

| #    | Principle                | How this plan complies                                                                                                                                                                                                                                                                                                                                                                           | Status |
| ---- | ------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------ |
| I    | Layered architecture     | The brand moves to `shared` so features and primitives can use it without importing `app`. The demo guide is a feature that imports only `shared`, and its prompts are its own copy (no import of `assistant`). The app layer only wires routes, the boundary and the banner. There is no new server state.                                                                                      | ✅     |
| II   | Security first           | No password or token in the guide or bundle (bundle tripwire, R19), and sign-in is not prefilled. The storage, cookie and IndexedDB emptiness check runs in e2e. CSP and headers are documented and **enforced on preview** (R16). Return paths stay validated, and e2e covers external and protocol-relative cases. No HTML injection.                                                          | ✅     |
| III  | Assistant & HITL         | Behaviour is unchanged. The demo step teaches that only the approval card's button approves. Assistant outage isolation is tested (R8). Prompt text never appears in logs (privacy spec).                                                                                                                                                                                                        | ✅     |
| IV   | Reliability & live state | `networkMode: 'always'` keeps offline mutations from being queued or retried (R6). The global boundary is added on top of the per-route boundaries. Single-service-down is tested per service. Polling cadence is verified with a request-count test and not changed (ADR 0005).                                                                                                                 | ✅     |
| V    | API contracts            | No new endpoint, field, enum or event. Unknown-status fallback is checked across screens in the audit. Nothing new goes into `docs/api-assumptions.md` unless the audit finds a contract gap, and then it is a backend follow-up.                                                                                                                                                                | ✅     |
| VI   | Design system            | `PageTitle` and `OfflineBanner` are new primitives, and `NoAccessState` gets an actions slot. Each gets tests, a styleguide entry where visual, and `docs/design-system.md` rows, including the fallback font face. Lint is extended to font stacks, colour functions, raw `<title>` and `src/app`. Status stays colour + icon + word.                                                           | ✅     |
| VII  | UX quality               | The audit enforces four states per screen, sentence case and one name per action ("Reload the page"). 404 and no-access get a way back. Every route has a title. Layout is checked at 360/768/1280. Motion is checked under reduced motion.                                                                                                                                                      | ✅     |
| VIII | Accessibility            | The sweep runs axe on every route (serious or critical blocks the merge), checks 44 px targets, one focusable `h1`, the skip link and `aria-current`. The offline banner and copy result are polite announcements. Copy buttons are told apart with `aria-describedby`.                                                                                                                          | ✅     |
| IX   | Performance              | The demo is a lazy chunk and absent when off (bundle check). Admin and assistant stay lazy, and the styleguide stays absent. Budgets are printed in the job summary. Lighthouse runs on five URLs. Fonts use `swap` and a metric-matched fallback. No new dependency.                                                                                                                            | ✅     |
| X    | Observability & privacy  | The boundary reports through `reportError` with name and message only. The clipboard failure logs the error name only. Console output is checked for token, password, prompt and email in e2e. No analytics.                                                                                                                                                                                     | ✅     |
| XI   | Coverage                 | Every new module gets happy and edge tests: offline/online, clipboard denied or absent, boundary fallback throwing, demo off/on, no history for "Go back", budget fail rows. The 80% gate applies.                                                                                                                                                                                               | ✅     |
| XII  | Testing strategy         | Unit, component (axe in each), and e2e on the production build with a mocked network (sweep, navigation, resilience, polling, privacy, demo). Behavioural names, role queries, `page.clock` instead of sleeps, fake fixtures.                                                                                                                                                                    | ✅     |
| XIII | Branching                | `feature/US-08-polish-demo-readiness`, with `feat(US-08)`, `fix(US-08)`, `test(US-08)`, `docs(US-08)` and `ci(US-08)` commits. The PR has screenshots and the bundle table.                                                                                                                                                                                                                      | ✅     |
| XIV  | Build integrity          | `npm run check` after every task, and `npm run e2e` before finishing. Warnings are blocking. Violations found are fixed, not disabled.                                                                                                                                                                                                                                                           | ✅     |
| Docs | Documentation standards  | README rewrite (features, start-up, scripts, architecture diagram, limitations). New `docs/demo.md`, `docs/ui-audit.md` and `docs/security-headers.md`. `design-system.md` and the styleguide are updated. `src/features/README.md` lists `demo`. No ADR is needed: no new dependency or pattern (the build-time flag mirrors the styleguide, and `networkMode` enforces existing principle IV). | ✅     |

**Result**: PASS, no violations.

**Post-design re-check (after Phase 1)**: PASS.

- `features/demo` duplicates two prompt strings from `features/assistant` instead of importing
  them. This is deliberate (no feature-to-feature imports), and each feature's test pins the
  literal.
- Moving `BRAND` into `shared/lib` keeps `shared` independent (it imports nothing upward), and
  `app/brand.ts` is deleted, not left as a re-export (no dead code).
- The demo route is public and outside the guards, and it holds no data. Its absence when off is
  proven by the bundle check, not only by the route table.
- `networkMode: 'always'` changes behaviour only while offline (requests fail fast instead of
  pausing). Existing tests that assume paused queries are none. Any found by the gate are updated
  with a finding.
- Running preview under the CSP may expose inline-style injection by a dependency. The fix is at
  the source. Weakening the policy would violate principle II and FR-043.

## Project Structure

### Documentation (this feature)

```text
specs/008-polish-demo-readiness/
├── spec.md                  # + Clarifications (brand, Lighthouse state)
├── plan.md                  # this file
├── research.md              # Phase 0: R1–R24
├── data-model.md            # Phase 1: audit rows, demo step, accounts, sweep route, report row
├── quickstart.md            # Phase 1: gate, gating, e2e/sweep/Lighthouse, manual, real stack
├── contracts/
│   ├── ui.md                # titles table, brand, 404/no-access, banner, recovery, demo guide
│   ├── modules.md           # shared / feature / app / root surfaces
│   └── quality-ci.md        # jobs, Lighthouse URLs, bundle report, projects, specs, headers
├── checklists/requirements.md
└── tasks.md                 # Phase 2 (/speckit-tasks)
```

### Source code (repository root)

```text
src/
├── app/
│   ├── App.tsx                        # CHANGE: loadDemo, AppErrorBoundary
│   ├── AppErrorBoundary.tsx           # NEW (+ test): RecoveryScreen + static last resort
│   ├── RecoveryScreen.tsx             # NEW
│   ├── AppLayout.tsx                  # CHANGE: BRAND from shared, OfflineBanner
│   ├── brand.ts                       # DELETED (→ shared/lib/brand.ts)
│   ├── routes.tsx                     # CHANGE: loadDemo option, demoLoader
│   ├── routes.test.tsx                # CHANGE: titles per route, /demo on/off
│   ├── queryClient.ts (+ test)        # CHANGE: networkMode 'always'
│   ├── RouteError.tsx, guards/RequireRole.tsx, pages/NotFoundPage.tsx   # CHANGE: PageTitle, actions, copy
│   ├── vite-env.d.ts                  # CHANGE: VITE_DEMO_MODE
│   ├── styles.css                     # CHANGE: fallback font face
│   └── styleguide/StyleguidePage.tsx  # CHANGE: OfflineBanner, NoAccessState actions
├── features/
│   ├── demo/                          # NEW: DemoPage, DemoStep, CopyPromptButton, copy (+ tests)
│   ├── admin|assistant|auth|cart|catalog|checkout|notifications|orders/
│   │                                  # CHANGE: <title> → PageTitle; audit fixes
│   └── README.md                      # CHANGE: demo
└── shared/
    ├── lib/brand.ts, useOnlineStatus.ts, useCanGoBack.ts, useCopyToClipboard.ts   # NEW (+ tests)
    └── ui/PageTitle.tsx, OfflineBanner.tsx (NEW), NoAccessState.tsx (CHANGE)      # (+ tests)

e2e/
├── support/routes.ts                  # NEW: sweep route list
├── support/a11y.ts                    # CHANGE: target-size, motion, title helpers
├── sweep.spec.ts, navigation.spec.ts, resilience.spec.ts,
│   polling.spec.ts, privacy.spec.ts, demo.spec.ts        # NEW
└── smoke.spec.ts (+ brand-dependent specs)               # CHANGE

scripts/bundle-budget.mjs (+ .d.mts, test), scripts/check-bundle-size.mjs   # CHANGE
security-headers.config.ts             # NEW
vite.config.ts, playwright.config.ts, lighthouserc.json, eslint.config.js, .env.example   # CHANGE
.github/workflows/ci.yml               # CHANGE: blocking e2e, a11y job
.gitignore                             # CHANGE: dist-demo/
docs/ui-audit.md, docs/demo.md, docs/security-headers.md   # NEW
docs/design-system.md, README.md       # CHANGE
```

**Structure Decision**: This keeps the single-SPA, feature-based layout. The only new feature
folder is `features/demo`, because the guide is a screen. Cross-cutting UI goes into `shared` as
primitives or hooks, and bootstrap concerns (boundary, flag wiring, banner placement) stay in
`app`.

## Delivery order (input for /speckit-tasks)

1. **Baseline**: before any change, run lint, the (new) sweep and Lighthouse on the current code.
   Record every violation as a finding in `docs/ui-audit.md` (R24).
2. **Foundation**:
   - `shared/lib/brand.ts` (Parcel) and the `PageTitle` primitive. Replace every `<title>` and
     add the lint rule.
   - Lint extensions (font stacks, colour functions, `src/app`).
   - `security-headers.config.ts` with preview headers.
   - Playwright projects and the second web server, and `e2e/support/routes.ts`.
3. **US3 (P1) Orientation**: titles per route (routes test), `useCanGoBack`, 404 and no-access
   actions, skip link and focus tests, and `navigation.spec.ts` (deep links and Back), fixing any
   gap.
4. **US1 (P1) Demo**: `VITE_DEMO_MODE` wiring, `features/demo`, `useCopyToClipboard`, the
   bundle absence and password tripwire, `demo.spec.ts`, and `docs/demo.md`.
5. **US2 (P1) Audit and consistency**: the manual pass, copy fixes, four-state gaps, status badge
   usage, and filling `docs/ui-audit.md` (including freshness and follow-ups).
6. **US4 (P2) Failures**: `networkMode`, `useOnlineStatus` with `OfflineBanner` (styleguide and
   docs), `AppErrorBoundary` with `RecoveryScreen`, error-copy review, and `resilience.spec.ts`.
7. **US5 (P2) CI**: the bundle report and job summary, Lighthouse URLs, `sweep.spec.ts`, CI jobs
   (blocking e2e, a11y), and fixing every violation found.
8. **US6 (P3) Responsive and motion**: sweep widths, targets and reduced motion, with fixes.
9. **US7 (P3) Fast and private**: fallback font metrics, `polling.spec.ts`, `privacy.spec.ts`,
   the dependency review, and `docs/security-headers.md`.
10. **Polish**: README rewrite, design-system and styleguide updates, the final audit re-run (all
    Pass), the real-stack quickstart §5, screenshots, and the maintainer note for required checks.

## Complexity Tracking

No constitution violations to justify.
