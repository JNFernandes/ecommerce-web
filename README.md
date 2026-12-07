# Parcel (ecommerce-web)

Parcel is the web storefront of a polyglot e-commerce platform. The platform's services are
Identity, Inventory, Orders, Payments, Notifications and an AI assistant, behind one API gateway.
Customers browse a catalog, fill a cart, place orders and follow them live, read their
notifications and ask an AI assistant about their orders. The assistant can propose a cancellation,
but only the customer's own click approves it. Administrators get a read-only admin area. The app
is a React single-page app; "Shop" is the name of its home page, and "Parcel" is the product's
name.

New here? Follow the five-minute [demo guide](docs/demo.md).

## Features

- **US-01 App shell and sign-in:** sign-in, register, session renewal and sign-out. The session
  lives in memory only.
- **US-02 Catalog:** the Shop as the public home page (search by name or SKU, "In stock only",
  sort, pages of 24, all kept in a shareable address), the public product page, and an in-memory
  cart with Add to cart, Undo and a header count.
- **US-03 Cart and checkout:** `/cart` re-checks stock and prices each time it opens, then
  **Place order** sends one order that is never retried. A plain message covers every failure and
  keeps the cart. The "Order placed" screen follows the order's status.
- **US-04 My orders:** `/orders` with All, Active, Confirmed and Cancelled tabs, and `/orders/{id}`
  with items, total and a timeline. Pending orders update by themselves on one polling schedule. A
  cancelled order shows the assistant's explanation or the reason. "Order again" is there too.
- **US-05 Notifications:** a header bell with the number of new notifications, `/notifications`
  with "New" markers and tabs, and `/notifications/{id}` with the full message and "View order".
- **US-06 Assistant with human approval:** `/assistant` streams answers about the customer's
  orders, products and notifications. A proposed cancellation appears as a card with a live
  countdown; only its buttons decide, exactly once, and the outcome comes from the service.
- **US-07 Admin area (read-only):** `/admin` with an overview, **All orders** with a status
  filter, a read-only order page, and **AI usage** (calls, tokens, estimated cost, latencies and
  guardrail blocks for a range of days). Customers see "You do not have access".
- **US-08 Polish and demo readiness:**
  - Every page has a "{Page} | Parcel" title and a way back from "Page not found" and "No access".
  - An offline banner shows when the connection drops, and a recovery screen replaces a crash.
  - The `/demo` guide is included in demo builds only.
  - Every screen was audited and fixed ([UI audit](docs/ui-audit.md)).
  - CI checks accessibility, layout, motion and titles on every route.

## Requirements

- **Node 24** (see `.nvmrc`) and npm.
- **The platform**, for real data: the API gateway at `http://localhost:8090`, started from
  [`ecommerce-infra`](../ecommerce-infra) as its README describes
  (`docker compose --profile apps up -d`). Without the platform the app still renders its shell,
  and every data region shows its error state.

## Getting started

```bash
npm ci
cp .env.example .env     # optional: VITE_API_BASE_URL defaults to /api
npm run dev              # http://localhost:5173
```

In development and preview, Vite proxies `/api` unchanged to `http://localhost:8090`. The gateway
strips only `/api`, so `/api/orders` reaches Orders as `/orders`. The browser talks to one origin,
so no CORS setup is needed. The design-system styleguide is at `/styleguide` in development only.

### Signing in

- **Customer:** create an account at `/register` with any fake email (for example
  `you@example.test`); you are signed in straight away.
- **Administrator:** Identity creates one at startup from `ADMIN_EMAIL` and `ADMIN_PASSWORD` in
  the `ecommerce-infra` environment.

Never commit a password, a token or a real email address.

### Demo mode

`VITE_DEMO_MODE=true` is a build setting that adds the public `/demo` guide: eight steps, with
prompts you can copy for the assistant. In a build without it, `/demo` shows "Page not found", and
the bundle check fails if any trace of the guide is present. Changing the setting needs a rebuild.

```bash
VITE_DEMO_MODE=true npx vite build --outDir dist-demo
npx vite preview --outDir dist-demo --port 4174   # http://localhost:4174/demo
```

The [demo guide](docs/demo.md) has the PowerShell commands, the example accounts (emails only;
passwords are in the `ecommerce-infra` README) and the same eight steps.

## Scripts

| Script                  | What it does                                                                                                                                                                          |
| ----------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `npm run dev`           | Vite dev server on port 5173 with the `/api` proxy                                                                                                                                    |
| `npm run build`         | Production build, then the bundle check: initial JS ≤ 200 kB and each lazy chunk ≤ 100 kB gzipped (a table on stdout and in the CI job summary), no demo guide, no fixture password   |
| `npm run preview`       | Serves the production build on port 4173 with the proxy and the [security headers](docs/security-headers.md)                                                                          |
| `npm run lint`          | ESLint with zero warnings: typescript-eslint, react-hooks, jsx-a11y, import boundaries, no `console`, design-token rules, titles only through `PageTitle`                             |
| `npm run format`        | Formats everything with Prettier                                                                                                                                                      |
| `npm run format:check`  | Fails on unformatted files                                                                                                                                                            |
| `npm run typecheck`     | `tsc --noEmit`, strict with `noUncheckedIndexedAccess`                                                                                                                                |
| `npm run test`          | Vitest (unit, component, contract); MSW fails any unhandled request, so tests never touch the network                                                                                 |
| `npm run test:coverage` | Tests with coverage; fails below 80% lines on `src/features` and `src/shared`                                                                                                         |
| `npm run e2e`           | Playwright with a mocked network, all three projects (run `npx playwright install chromium` once): `mocked` on the default build, `demo` on a demo-mode build, `sweep` on every route |
| `npm run e2e:stack`     | Playwright against the real platform at `http://localhost:8090` (see [End-to-end tests](#end-to-end-tests))                                                                           |
| `npm run e2e:demo`      | The recorded demo walkthrough against the real platform, written to `e2e/artifacts/demo.webm`                                                                                         |
| `npm run check`         | The quality gate: lint → format:check → typecheck → test:coverage → build. CI runs it                                                                                                 |

Run one Playwright project with `npx playwright test --project=mocked` (or `demo`, or `sweep`).

## Continuous integration

| Workflow         | Job                                                                                                                                                        |
| ---------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `ci.yml`         | **Quality gate**: `npm ci`, `npm run check`, `npm audit --audit-level=high`, with the bundle table in the job summary                                      |
| `ci.yml`         | **Lighthouse CI** on `/`, `/cart`, `/orders`, `/assistant` and `/products/SKU-001`: performance ≥ 90, accessibility ≥ 95, CLS ≤ 0.1 (median of 3)          |
| `ci.yml`         | **End-to-end (Playwright)**: the `mocked` and `demo` projects, with every service mocked                                                                   |
| `e2e-stack.yml`  | **End-to-end (real stack)**: nightly, on demand and on PRs that change `e2e/` or the `Dockerfile`; not required. See [End-to-end tests](#end-to-end-tests) |
| `ci.yml`         | **Accessibility sweep**: every route for axe at 1280 and 360 px, no sideways scroll, 44 px targets, nothing animating under reduced motion, titles         |
| `ci.yml`         | **Workflow lint** (actionlint)                                                                                                                             |
| `ci.yml`         | **Container image**: builds the [Docker](#docker) image (never pushed) and smoke-tests the running container                                               |
| `pr-rules.yml`   | Conventional Commits title with a scope and the branch naming convention                                                                                   |
| `security.yml`   | gitleaks (full history), npm audit, CodeQL (TypeScript and Actions); also weekly                                                                           |
| `dependabot.yml` | Weekly grouped updates for npm, GitHub Actions and the Dockerfile's base images                                                                            |

Every job blocks a merge once it is a required check in branch protection. Actions are pinned by
commit SHA.

## End-to-end tests

Two Playwright layers (constitution XII). Pull requests run the **mocked** specs (`e2e/*.spec.ts`,
`npm run e2e`) against the production build with every service mocked. The **real-stack** specs
(`e2e/stack/*.spec.ts`, `npm run e2e:stack`) run nightly against the whole platform from
`ecommerce-infra`, through the gateway at `http://localhost:8090`: sign-in, shopping and ordering,
an order held pending while Payments and Inventory are stopped, the assistant with the real model
and its approval card (`@llm`), notifications, the admin boundary, an Inventory outage, and an axe
sweep with real data. Each test registers its own users; nothing existing is touched.

```bash
E2E_COMPOSE_DIR=../ecommerce-infra npm run e2e:stack   # with the stack up and healthy
```

Admin tests need `ADMIN_EMAIL` and `ADMIN_PASSWORD`; `@llm` tests need `E2E_LLM=true`; tests that
stop services need `E2E_COMPOSE_DIR`. Each is skipped with a message when its variable is missing.
How to run, what each spec proves, the duration, the token cost and how to read failures:
[`docs/e2e.md`](docs/e2e.md).

## Architecture

```mermaid
flowchart LR
  app["app<br/>routes, layout, guards,<br/>error boundary"] --> features["features<br/>auth, catalog, cart, checkout,<br/>orders, notifications,<br/>assistant, admin, demo"]
  features --> shared["shared<br/>api, ui, lib, store"]
  app --> shared
  shared -- "/api (fetch, GraphQL, SSE)" --> gateway["API gateway<br/>:8090"]
  gateway --> services["Identity · Inventory · Orders ·<br/>Payments · Notifications · AI"]
```

- Imports flow **app → features → shared**. A feature never imports another feature, and `shared`
  never imports up. ESLint enforces both rules.
- Server state lives in TanStack Query, with one key factory per feature. UI state lives in one
  Zustand store, form state in the form, and routing state in the URL.
- All HTTP goes through `shared/api`. Every response is validated with zod, and every request has a
  timeout and an abort signal. Only safe reads retry; orders and money are never retried or applied
  optimistically.
- Every feature except the shell is loaded lazily. The admin code loads only for administrators,
  and the demo guide is built only in demo mode.

```text
src/
  app/           bootstrap: entry, providers, routes, layout, guards, error boundaries, pages, styleguide
  features/      one folder per feature, each with a README of its responsibility and imports
  shared/
    api/         HTTP client, 401 handler, GraphQL and SSE helpers, typed service modules
    ui/          design-system primitives
    lib/         logger, error reporting, hooks and pure helpers
    store/       in-memory session store and the Zustand UI store
    test/        test setup, MSW server, render and axe helpers
e2e/             Playwright specs and their mocks (support/)
scripts/         bundle check
docs/            ADRs, design system, demo guide, UI audit, security headers, API assumptions
```

## Known limitations

- **A reload signs you out.** The token lives in memory only, never in browser storage.
- **Order status is polled, not pushed.** A pending order is re-read every 3 s at first, backing
  off to every 15 s, and polling pauses while the tab is hidden.
- **Product data is sample data** seeded by Inventory.
- **There are no product images.** Inventory has no image field yet, so products show a
  placeholder (a backend follow-up in the [UI audit](docs/ui-audit.md)).
- **English only.**

## Docker

The [`Dockerfile`](Dockerfile) builds the production image in two stages:

1. **build**: `node:24.x-alpine` (the major in [`.nvmrc`](.nvmrc), pinned by exact tag and digest)
   runs `npm ci` and `npm run build`, so the bundle budgets are enforced in the image too.
   `VITE_API_BASE_URL` is a build argument and defaults to `/api`.
2. **runtime**: `nginxinc/nginx-unprivileged` (pinned by exact tag and digest) serves only the
   built files from `/usr/share/nginx/html` on port **8080** as the unprivileged user (uid 101).
   No Node.js, `node_modules`, source or dev dependency ends up in it (CI checks).

```bash
docker build -t ecommerce-web:local .
docker run --rm -p 8080:8080 --read-only --tmpfs /tmp --cap-drop ALL ecommerce-web:local
node scripts/docker-smoke.mjs http://localhost:8080   # the smoke test CI runs
```

What [`docker/nginx.conf`](docker/nginx.conf) does:

| Path                                      | Response                                                                                                        |
| ----------------------------------------- | --------------------------------------------------------------------------------------------------------------- |
| `/healthz`                                | `200 ok`: the image's `HEALTHCHECK` and the compose healthcheck                                                 |
| `/assets/*`                               | Vite's hashed files with `Cache-Control: public, max-age=31536000, immutable`; a missing one is a `404`         |
| `/`, `/index.html` and every client route | `index.html` with `Cache-Control: no-cache`, so a deploy is picked up on the next load (`/orders` is the shell) |
| A missing file with a static extension    | A real `404` (`.js`, `.css`, `.png`, `.woff2`, …), never the shell, so a stale chunk fails visibly              |
| `/api/*`                                  | `404`: the gateway routes `/api`, so reaching this container is a routing mistake                               |

Every response, errors included, carries the [security headers](docs/security-headers.md); gzip is
on and `server_tokens` is off. Access logs record the path without the query string. The
container works with a read-only root filesystem (`--tmpfs /tmp`) and no capabilities.

Out of scope: TLS (the ecommerce-infra gateway terminates it), runtime configuration (the API base
is fixed at build time) and a CDN.

### Image labels and tags

The image carries the OCI labels `org.opencontainers.image.source`, `revision` (the commit),
`version` (the tag below), `created` (the commit time, so rebuilds are reproducible), `title`
and `description`, set from build arguments by CI.

Images are not pushed yet. When they are, to `ghcr.io/jnfernandes/ecommerce-web`:

| Tag                   | When                                    | Mutable                           |
| --------------------- | --------------------------------------- | --------------------------------- |
| `sha-<7-char commit>` | every commit on `main`                  | no                                |
| `main`                | every commit on `main`                  | yes: the newest `main` build      |
| `X.Y.Z` and `X.Y`     | a release tag `vX.Y.Z`                  | `X.Y.Z` no; `X.Y` follows patches |
| `pr-<number>`         | every pull request (CI only, local tag) | never pushed                      |

There is no `latest`: deployments name an immutable tag (`sha-…` or `X.Y.Z`).

## Documentation

- Demo guide: [`docs/demo.md`](docs/demo.md)
- End-to-end tests against the real platform: [`docs/e2e.md`](docs/e2e.md)
- UI audit (states, keyboard, small screens, accessibility, findings): [`docs/ui-audit.md`](docs/ui-audit.md)
- Security headers (the policy and where it is enforced): [`docs/security-headers.md`](docs/security-headers.md)
- Design system: [`docs/design-system.md`](docs/design-system.md)
- API assumptions and open questions: [`docs/api-assumptions.md`](docs/api-assumptions.md)
- Architecture decisions: [`docs/adr/`](docs/adr/README.md)
- Constitution (the rules for this repository): [`.specify/memory/constitution.md`](.specify/memory/constitution.md)
- Contracts (the source of truth): each service's `README.md`, `ecommerce-infra/docs/events.md`
  and `ecommerce-ai/docs/chat-contract.md`
