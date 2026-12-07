# CLAUDE.md

Guidance for Claude Code in ecommerce-web. The constitution
(`.specify/memory/constitution.md`) is the authority; this is a summary.

## Commands

```bash
npm ci                  # install from the lockfile (never npm install in CI)
npm run dev             # http://localhost:5173, /api proxied to the gateway at :8090
npm run check           # the full quality gate (what CI runs)
npm run test            # Vitest only; npx vitest run <path> for one file
npm run e2e             # Playwright, mocked network, against the production build (PRs)
npm run e2e:stack       # Playwright against the real stack at :8090 (docs/e2e.md)
npm run e2e:demo        # the recorded demo walkthrough (e2e/artifacts/demo.webm)
docker build -t ecommerce-web:local .                      # the production image (nginx, :8080)
node scripts/docker-smoke.mjs http://localhost:8080        # smoke-test a running container
```

## Gate order (after every task, before every commit)

1. `npm run lint` (zero warnings)
2. `npm run format:check`
3. `npm run typecheck`
4. `npm run test:coverage` (80% lines on `src/features` and `src/shared`)
5. `npm run build` (bundle budgets: initial ≤ 200 kB gzipped, lazy chunk ≤ 100 kB)

`npm run check` runs all five in this order. Never commit a failing gate; warnings are blocking.
Run `npm run e2e` before finishing a story that changes a critical flow, and `npm run e2e:stack`
(with the stack up) when it changes how the app talks to a service.

CI also runs Lighthouse CI (performance ≥ 90, accessibility ≥ 95, CLS ≤ 0.1), the container image
build and smoke test (never pushed), the PR title and branch-name rules, actionlint, and
`security.yml` (gitleaks, npm audit, CodeQL). Pin new actions by commit SHA, and base images by
exact tag and digest (the build stage's Node major must match `.nvmrc`). Run the image build and
smoke test locally after changing the `Dockerfile`, `docker/` or the security headers.

## Rules summary

- **Layers:** app → features → shared. No feature-to-feature imports; shared never imports up
  (lint-enforced). Components render only; feature hooks own queries, mutations and logic.
- **State:** server state only in TanStack Query (one key factory per feature); UI state in the
  Zustand store in `shared/store`; form state in the form; routing state in the URL.
- **Security:** the token lives in memory only (`shared/store/session`); components never read it
  or touch browser storage. All HTTP goes through `shared/api`. Only `handleUnauthorized` handles
  `401`. No `dangerouslySetInnerHTML`; render API and assistant text as text. GraphQL uses
  variables; encode ids in paths.
- **Headers and CSP:** `security-headers.config.ts` is the source; `docker/security-headers.conf`
  must match it (unit-tested). Never relax the CSP to make code pass (no `'unsafe-inline'`, no
  `'unsafe-eval'`): fix the code. `e2e/csp.spec.ts` fails on any violation.
- **Contracts:** never invent an endpoint, field, enum or event. Sources: each service's
  README, `ecommerce-infra/docs/events.md`, `ecommerce-ai/docs/chat-contract.md`. Validate every
  response with zod. Anything unverifiable goes in `docs/api-assumptions.md`. Unknown enum values
  render a neutral fallback.
- **Reliability:** every request has a timeout and an abort signal; only safe reads retry; never
  retry or optimistically apply mutations involving orders or money.
- **Assistant:** fetch-based SSE over POST with the token in the header; handle the documented
  events, ignore unknown ones; only the approval card's buttons approve.
- **Design system:** use `shared/ui` primitives and tokens; no hex colours, arbitrary px values or
  inline styles (lint-enforced). A token or primitive change updates `docs/design-system.md` and
  `/styleguide` in the same PR. Status is colour + icon + word.
- **UX and accessibility:** four states per screen (loading after 300 ms, empty, error, success);
  WCAG 2.2 AA; keyboard everywhere; 44×44 px targets; axe check in every component test.
- **Logging:** only `shared/lib/logger` (no `console`); no tokens, form values, assistant messages
  or personal data in logs or error reports.
- **Tests:** MSW for HTTP (unhandled requests fail); query by role and name; names like
  `should_show_the_cancellation_reason_for_a_cancelled_order`; no fixed sleeps; fake fixtures.
- **Real-stack e2e** (`e2e/stack`, `playwright.stack.config.ts`): nothing mocked; each test
  registers its own `e2e-` users through `e2e/support/platform.ts` and reads the catalog instead
  of hard-coding prices; waits go through `e2e/support/poll.ts`; services are stopped only through
  the `services` fixture (it always restarts them). Type passwords with `fillPrivately` and clear
  them with `clearSecrets`; files that sign in as the real admin set `trace: 'off'`. Tag
  real-model tests `@llm`. Details in `docs/e2e.md`.
- **Code quality:** no `any` without justification, `@ts-expect-error` with a reason, no
  `@ts-ignore`, no bare `eslint-disable`, no empty `catch`, no `console`, no dead code.

## Git

- Branches: `feature/US-XX-…`, `fix/US-XX-…`, `chore/…`, created from `main`; never commit to
  `main`.
- Conventional Commits with a scope: `feat(US-04): …`, `chore(bootstrap): …`.
- PRs reference the user story, include screenshots of changed screens, and are squash-merged.
- For `/speckit.specify`, create the feature branch before writing any spec file.
