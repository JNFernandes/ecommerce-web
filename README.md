# Parcel (ecommerce-web)

The React storefront of a polyglot e-commerce platform: customers shop, follow their orders live
and ask an AI assistant that can cancel an order only after they approve it.

[![CI](https://github.com/JNFernandes/ecommerce-web/actions/workflows/ci.yml/badge.svg)](https://github.com/JNFernandes/ecommerce-web/actions/workflows/ci.yml)
[![E2E (real stack)](https://github.com/JNFernandes/ecommerce-web/actions/workflows/e2e-stack.yml/badge.svg)](https://github.com/JNFernandes/ecommerce-web/actions/workflows/e2e-stack.yml)

![Demo: sign in, buy a product, watch the order confirm, cancel an order through the assistant, open AI usage as an administrator](docs/media/demo.gif)

The demo, recorded against the real platform: a customer signs in and buys a product, the order
changes from Pending to Confirmed by itself, the assistant proposes a cancellation that happens
only when the customer presses Approve, and an administrator opens the AI usage page.

## What this shows

- **Feature-based architecture** with import boundaries enforced by ESLint: app → features →
  shared, and no feature imports another.
- **Server state in TanStack Query**, one key factory per feature, every response validated with
  zod.
- **Live order status by polling**: a pending order is re-read until it settles, and the change
  is announced to screen readers.
- **A streaming AI assistant with human approval**: answers stream over SSE, and a proposed
  cancellation is a card whose buttons are the only way to approve it.
- **Accessibility and performance budgets**: axe in every component test and a CI sweep of every
  route (WCAG 2.2 AA target), Lighthouse CI and gzipped bundle budgets.
- **Real-stack end-to-end tests**: Playwright against the whole platform, nothing mocked, run
  nightly.

## Screens

| Screen               | Route                                  | What it does                                                          |
| -------------------- | -------------------------------------- | --------------------------------------------------------------------- |
| Shop                 | `/`                                    | Catalog with search, "In stock only", sort and pages, kept in the URL |
| Product              | `/products/:productId`                 | Product details, stock badge and Add to cart                          |
| Sign in and register | `/sign-in`, `/register`                | Session in memory, renewed before it expires                          |
| Cart                 | `/cart`                                | Re-checks stock and prices, then Place order (never retried)          |
| Order placed         | `/orders/placed/:orderId`              | Follows the new order's status                                        |
| My orders            | `/orders`, `/orders/:orderId`          | Tabs by status, timeline, cancellation reason, Order again            |
| Notifications        | `/notifications`, `/notifications/:id` | Header bell with a count, "New" markers, link to the order            |
| Assistant            | `/assistant`                           | Streaming answers and the approval card for cancellations             |
| Admin (read-only)    | `/admin`, `/admin/orders`              | Overview, all orders with a status filter, read-only order page       |
| AI usage (admin)     | `/admin/ai-usage`                      | Calls, tokens, estimated cost, latencies and guardrail blocks         |

## Architecture

```mermaid
flowchart LR
  app["app<br/>routes, layout, guards"] --> features["features<br/>catalog, cart, checkout, orders,<br/>notifications, assistant, admin"]
  features --> shared["shared<br/>api, ui, lib, store"]
  app --> shared
  shared -- "/api (fetch, GraphQL)" --> gateway["API gateway :8090"]
  shared -. "/api/ai/chat (SSE over POST)" .-> gateway
  gateway --> services["Identity, Inventory, Orders,<br/>Payments, Notifications"]
  gateway -. SSE .-> ai["AI service"]
```

- Server state lives only in TanStack Query; components render, feature hooks own queries and
  mutations.
- UI state lives in one Zustand store in `shared/store`; form state stays in the form and routing
  state in the URL.
- The access token lives in memory only (`shared/store/session`), never in browser storage.
- All HTTP goes through `shared/api`, with a timeout and an abort signal on every request.
- Only safe reads retry; requests involving orders or money are never retried or applied
  optimistically.

## Run it

**Prerequisites:** Node 24 (see `.nvmrc`), npm, and Docker for the platform.

1. Start the platform from [ecommerce-infra](https://github.com/JNFernandes/ecommerce-infra) as
   its README describes (`docker compose --profile apps up -d`) and wait until every service is
   healthy. The API gateway listens on `http://localhost:8090`.
2. Install and start the app:

   ```bash
   npm ci          # installs exactly what package-lock.json pins
   npm run dev     # http://localhost:5173, /api proxied to http://localhost:8090
   ```

3. Sign in with the local demo accounts. Passwords are in the
   [ecommerce-infra README](https://github.com/JNFernandes/ecommerce-infra#readme), never in this
   repository.

| Role          | Email               |
| ------------- | ------------------- |
| Customer      | `alice@example.com` |
| Administrator | `admin@example.com` |

Register the customer at `/register` if it does not exist yet; the administrator is created at
startup from `ADMIN_EMAIL` and `ADMIN_PASSWORD`. The five-minute walkthrough, including the
`/demo` build, is in [docs/demo.md](docs/demo.md).

**Docker.** The [Dockerfile](Dockerfile) builds the app with Node and serves it with unprivileged
nginx on port 8080 ([docker/nginx.conf](docker/nginx.conf),
[security headers](docs/security-headers.md)):

```bash
docker build -t ecommerce-web:local .
docker run --rm -p 8080:8080 --read-only --tmpfs /tmp --cap-drop ALL ecommerce-web:local
node scripts/docker-smoke.mjs http://localhost:8080   # the smoke test CI runs
```

| Script                  | What it does                                                        |
| ----------------------- | ------------------------------------------------------------------- |
| `npm run dev`           | Vite dev server on port 5173 with the `/api` proxy                  |
| `npm run build`         | Production build, then the bundle size check                        |
| `npm run preview`       | Serves the production build with the proxy and security headers     |
| `npm run lint`          | ESLint with zero warnings, including import boundaries and jsx-a11y |
| `npm run format`        | Formats everything with Prettier (`format:check` only checks)       |
| `npm run typecheck`     | `tsc --noEmit` in strict mode                                       |
| `npm run test`          | Vitest unit, component and contract tests, HTTP mocked with MSW     |
| `npm run test:coverage` | Tests with coverage thresholds                                      |
| `npm run e2e`           | Playwright against the production build with a mocked network       |
| `npm run e2e:stack`     | Playwright against the real platform at `http://localhost:8090`     |
| `npm run e2e:demo`      | Records the demo walkthrough to `e2e/artifacts/demo.webm`           |
| `npm run check`         | The full quality gate CI runs                                       |

## Quality

- **The gate:** `npm run check` runs lint (zero warnings), format check, typecheck, tests with
  coverage and the build, in that order. CI runs the same command on every pull request.
- **Coverage:** at least 80% of lines on `src/features` and `src/shared`.
- **Bundle budgets:** initial JavaScript ≤ 200 kB and each lazy chunk ≤ 100 kB, gzipped; the
  build fails above them.
- **Lighthouse CI:** performance ≥ 90, accessibility ≥ 95, CLS ≤ 0.1 on the main routes.
- **Accessibility:** axe in every component test, plus a CI sweep of every route at 1280 and
  360 px (44 px targets, no sideways scroll, reduced motion).
- **End-to-end:** `npm run e2e` (run `npx playwright install chromium` once) on every pull
  request; `npm run e2e:stack` nightly against the real platform. How to run the real-stack
  tests, their variables and how to read failures: [docs/e2e.md](docs/e2e.md).
- **Security:** gitleaks, npm audit and CodeQL ([security.yml](.github/workflows/security.yml)),
  a strict CSP checked by `e2e/csp.spec.ts`, and actions pinned by commit SHA.

## Decisions

- [Constitution](.specify/memory/constitution.md): the rules this repository follows.
- [ADR 0001](docs/adr/0001-access-token-in-memory-and-session-handling.md): access token in
  memory and session handling.
- [ADR 0002](docs/adr/0002-tanstack-query-for-server-state-zustand-for-ui.md): TanStack Query for
  server state, Zustand for UI state.
- [ADR 0003](docs/adr/0003-design-tokens-and-tailwind.md): design tokens and Tailwind.
- [ADR 0004](docs/adr/0004-approval-ux-for-assistant-actions.md): approval UX for assistant
  actions.
- [ADR 0005](docs/adr/0005-polling-for-live-order-status.md): polling for live order status.
- [ADR 0006](docs/adr/0006-session-only-new-notifications.md): session-only "new"
  notifications.

More: [design system](docs/design-system.md), [UI audit](docs/ui-audit.md),
[API assumptions](docs/api-assumptions.md).

## Known limitations

- **A reload signs you out.** The token lives in memory only, by design ([ADR 0001](docs/adr/0001-access-token-in-memory-and-session-handling.md)).
- **Order status is polled, not pushed.** Every 3 s at first, backing off to 15 s, paused while
  the tab is hidden.
- **Product images are placeholders.** Inventory has no image field yet.
- **English only.**
- **No dark mode.** Colours come from tokens, so one can be added later.
- **The demo accounts are local fixtures** for the compose stack, not real users.

## Links

| Repository                                                                        | What it is                                          |
| --------------------------------------------------------------------------------- | --------------------------------------------------- |
| [ecommerce-infra](https://github.com/JNFernandes/ecommerce-infra)                 | Docker Compose platform, API gateway, event catalog |
| [ecommerce-identity](https://github.com/JNFernandes/ecommerce-identity)           | Identity service                                    |
| [ecommerce-inventory](https://github.com/JNFernandes/ecommerce-inventory)         | Inventory service                                   |
| [ecommerce-orders](https://github.com/JNFernandes/ecommerce-orders)               | Orders service                                      |
| [ecommerce-payments](https://github.com/JNFernandes/ecommerce-payments)           | Payments service                                    |
| [ecommerce-notifications](https://github.com/JNFernandes/ecommerce-notifications) | Notifications service                               |
| [ecommerce-ai](https://github.com/JNFernandes/ecommerce-ai)                       | AI assistant service                                |
| [verdict](https://github.com/JNFernandes/verdict)                                 | Agent evaluation framework used by ecommerce-ai     |
