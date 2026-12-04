# Quickstart and validation: US-08 Polish and demo readiness

Run these checks before the PR leaves draft. References: [contracts/ui.md](contracts/ui.md),
[contracts/quality-ci.md](contracts/quality-ci.md), [data-model.md](data-model.md).

## Prerequisites

- Node ≥ 24 (`.nvmrc`), `npm ci` done, `npx playwright install chromium`.
- For §5 only: the ecommerce-infra compose stack running (see its README), with `ADMIN_EMAIL`
  and `ADMIN_PASSWORD` set the first time.

## 1. Quality gate

```bash
npm run check
```

**Expected**:

- Lint has zero warnings (it now also rejects `font-[…]`, raw colour functions and raw `<title>`,
  and covers `src/app`).
- Coverage is ≥ 80%.
- The build prints the bundle table: initial ≤ 200 kB, every lazy chunk ≤ 100 kB, and no
  `src/features/demo` row.

Lint must fail if `<title>x</title>` is added to any page. Revert it afterwards.

## 2. Demo gating

```bash
npm run build && npm run preview          # default: VITE_DEMO_MODE unset/false
# open http://localhost:4173/demo → "Page not found"
VITE_DEMO_MODE=true npx vite build --outDir dist-demo && npx vite preview --outDir dist-demo --port 4174
# open http://localhost:4174/demo → "Demo guide", eight steps
```

PowerShell: `$env:VITE_DEMO_MODE='true'; npx vite build --outDir dist-demo; Remove-Item Env:VITE_DEMO_MODE`.

**Expected**: the default build has no demo chunk in `dist/.vite/manifest.json`. On the demo
build, "Copy prompt" shows "Copied" for about 2 s. In a non-secure context (open via the LAN IP),
it shows "Couldn't copy. Select the prompt and copy it by hand." The sign-in link opens an empty
form.

## 3. End-to-end, sweep and Lighthouse locally

```bash
npm run e2e                                # all three projects (builds both variants)
npx playwright test --project=sweep        # the accessibility/responsive sweep only
npm run build && npx --yes @lhci/cli@0.16.1 autorun
```

**Expected**:

- All green.
- The sweep has no serious or critical violation on any route, no sideways scroll at
  360/768/1280, no target under 44 px, no animation with reduced motion, and every title is
  `… | Parcel` and unique.
- Lighthouse passes on all five URLs.

## 4. Manual pass (fills `docs/ui-audit.md`)

For each of the 18 screens (spec US2 AC1):

1. Force loading, empty and error (dev server + MSW handlers or devtools "Offline"), and check the
   copy rules (contracts/ui.md, research R21).
2. Keyboard only: Tab once → "Skip to content" → Enter → focus is in `main`. Navigate with the
   keyboard: focus lands on the `h1`. Change a filter: focus stays.
3. Devtools at 360 px: no sideways scroll, and tables scroll inside their own box.
4. OS "reduce motion" on: the pending dot is static and skeletons do not pulse.
5. Devtools → Network "Offline": the banner "You are offline. Changes will not be sent." appears
   and is announced. Place an order → normal error, nothing is sent when back online.

## 5. Real stack (once, recorded in the audit)

```bash
npm run dev     # with ecommerce-infra running
```

1. Follow `docs/demo.md` with demo mode on (`VITE_DEMO_MODE=true npm run dev`) as a stranger
   would. Time it: the demo itself should take ≤ 5 min (SC-001).
2. `docker compose stop inventory` (then orders, notifications, ai, one at a time): only the
   dependent screens show errors (spec US4 AC4–7). Start each again afterwards.
3. After the full demo, check devtools → Application: Local/Session storage, IndexedDB, Cookies
   and Cache are empty for `localhost:5173`.

## 6. Documentation check

- The README has the features of US-01 to US-08, start-up, scripts, the Mermaid architecture
  diagram, the five known limitations, and links to `docs/demo.md`, `docs/ui-audit.md` and
  `docs/security-headers.md`.
- `docs/ui-audit.md` has every cell Pass or N/A with a reason, plus findings, backend follow-ups
  and the freshness table.
- There is no "Shop" brand text left: `git grep -n "'Shop'"` shows only the page and nav name.

## 7. Required checks (maintainer, after the PR's first green run)

In GitHub → Settings → Branches → `main` protection, require: **Quality gate**,
**Lighthouse CI**, **End-to-end (Playwright)**, **Accessibility sweep**, **Workflow lint**.
Claude does not change repository settings, and this is listed in the PR description as a
follow-up for the maintainer.

## 8. PR evidence

Take screenshots, using fake data only: the Demo guide, the offline banner, the recovery screen,
404 with "Go back", no access with actions, and a browser tab title. Also attach the job-summary
bundle table, kept with the other evidence folders (`../us08-pr-evidence/`).
