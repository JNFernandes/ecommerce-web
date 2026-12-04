# Quality and CI contract: US-08

## Jobs (`.github/workflows/ci.yml`)

| Job id       | Name                    | Runs                                                      | Fails when                                                                                                                | Required                      |
| ------------ | ----------------------- | --------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------- | ----------------------------- |
| `quality`    | Quality gate            | `npm ci`, `npm run check`, `npm audit --audit-level=high` | any gate step, budget, demo chunk present, high audit finding                                                             | yes                           |
| `lighthouse` | Lighthouse CI           | build, `npx @lhci/cli@0.16.1 autorun`                     | perf < 0.90, a11y < 0.95, CLS > 0.1 (median of 3) on any URL                                                              | yes                           |
| `e2e`        | End-to-end (Playwright) | `npx playwright test --project=e2e --project=demo`        | any test                                                                                                                  | yes (was `continue-on-error`) |
| `a11y`       | Accessibility sweep     | `npx playwright test --project=sweep`                     | any serious/critical axe issue, sideways scroll, target < 44 px, animation under reduced motion, wrong or duplicate title | yes                           |
| `actionlint` | Workflow lint           | unchanged                                                 |                                                                                                                           | yes                           |

Actions stay pinned by commit SHA. Reports are uploaded as artifacts on failure with 7-day
retention, and nothing goes to public storage.

The "Required" column is a **branch-protection setting** that the maintainer applies (quickstart §7).

## Lighthouse URLs (signed out)

`/`, `/cart`, `/orders`, `/assistant`, `/products/SKU-001`, on `vite preview` with
`SECURITY_HEADERS`. The `/cart`, `/orders` and `/assistant` runs measure the sign-in screen
reached through `RequireSession` (Clarifications 2026-12-04). There is no backend in CI, so data
regions show their error state.

## Bundle report

stdout, and `$GITHUB_STEP_SUMMARY` when set:

```markdown
### Bundle sizes (gzip)

| Chunk                       | Kind    |     Size |   Budget | Result  |
| --------------------------- | ------- | -------: | -------: | ------- |
| initial                     | initial | 148.2 kB | 200.0 kB | ✅ pass |
| src/features/admin/pages.ts | lazy    |  18.4 kB | 100.0 kB | ✅ pass |
| …                           |         |          |          |         |
```

The run also fails (exit 1, message on stderr) when:

- a budget is exceeded (unchanged);
- `VITE_DEMO_MODE !== 'true'` and the manifest has any `src/features/demo/` source:
  "Demo guide found in a build without demo mode";
- any emitted `.js` contains a fixture or example password string (`fake password`,
  `Passw0rd`, `a-long-password`): "Possible password in the bundle: {file}".

## Playwright projects

| Project | baseURL                          | Build                                                      | testMatch                                        |
| ------- | -------------------------------- | ---------------------------------------------------------- | ------------------------------------------------ |
| `e2e`   | `http://localhost:4173`          | `npm run build` → `dist/`                                  | all specs except `demo.spec.ts`, `sweep.spec.ts` |
| `demo`  | `http://localhost:4174`          | `vite build --outDir dist-demo` with `VITE_DEMO_MODE=true` | `demo.spec.ts`                                   |
| `sweep` | 4173 (and 4174 for the demo row) | both                                                       | `sweep.spec.ts`                                  |

Both preview servers send `SECURITY_HEADERS`. Any unmocked `/api` request fails the test (the
support helpers `route.abort()` unknown paths and record them).

### New and changed specs

| Spec                     | Covers                                                                                                                                                       |
| ------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `sweep.spec.ts`          | every route: axe (1280, 360), no sideways scroll (360/768/1280), targets ≥ 44, reduced motion, title pattern + uniqueness, one `h1`                          |
| `navigation.spec.ts`     | deep links per family (FR-015), external/protocol-relative → `/`, Back after sign-in/sign-out/checkout/admin nav (FR-016), skip link, `aria-current`         |
| `resilience.spec.ts`     | inventory, orders, notifications, assistant each down (FR-023); offline banner on/off; mutation offline fails, not queued                                    |
| `polling.spec.ts`        | pending order for 60 s with `page.clock`: count matches schedule ±1, no parallel duplicates, no focus refetch while polling (FR-062)                         |
| `privacy.spec.ts`        | storage, cookies, IndexedDB and Cache empty after a full mocked demo; console free of token, password, prompt and email (FR-070/071)                         |
| `demo.spec.ts`           | (demo build) eight steps in order, links, copy button with granted and denied clipboard permission, sign-in form empty from the guide link, no password text |
| `smoke.spec.ts` (CHANGE) | brand "Parcel"; `/demo` → 404 on the default build                                                                                                           |

## Security headers (`security-headers.config.ts`, `docs/security-headers.md`)

| Header                     | Value                                                                                                                                                                                                |
| -------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Content-Security-Policy    | `default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data:; font-src 'self'; connect-src 'self'; object-src 'none'; base-uri 'self'; form-action 'self'; frame-ancestors 'none'` |
| X-Content-Type-Options     | `nosniff`                                                                                                                                                                                            |
| Referrer-Policy            | `strict-origin-when-cross-origin`                                                                                                                                                                    |
| X-Frame-Options            | `DENY`                                                                                                                                                                                               |
| Cross-Origin-Opener-Policy | `same-origin`                                                                                                                                                                                        |

These are applied to `vite preview` only (dev needs inline HMR scripts). The Dockerfile chore
copies them into the web container or gateway config.
