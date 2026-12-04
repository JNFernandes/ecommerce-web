# ecommerce-web

The React storefront of the polyglot e-commerce platform (Orders, Payments, Inventory,
Notifications, Identity and AI services). It will offer customers a catalog, a cart and checkout,
live order tracking, notifications and an AI assistant, and administrators an admin area.

> **Status: in progress.** The tooling, API layer, session handling, design system and app shell
> are in place, with these features:
>
> - **US-01 App shell and sign-in:** sign-in, register, session renewal and sign-out.
> - **US-02 Catalog:** the Shop as the public home page (search by name or SKU, "In stock only",
>   sort by name, pages of 24, all kept in a shareable address), the public product page with a
>   quantity stepper, and the in-memory cart foundation (Add to cart with Undo, the header count,
>   emptied on reload and sign-out).
> - **US-03 Cart and checkout:** the `/cart` page (lines with unit prices, quantities with
>   announced changes, removal with predictable focus, empty state), stock and price revalidation
>   each time the cart opens (lowered quantities and changed prices with a notice, "No longer
>   available", "Availability unknown" with Retry, "Price unavailable"), the "Order summary" with
>   the estimated subtotal, **checkout** (Place order: a re-check, then one never-retried
>   `POST /api/orders`, a plain message for every failure with the cart kept, blocked for
>   non-customers), the cart kept for the same customer across a re-sign-in, and the "Order
>   placed" screen that reads the order's status and total and polls while it is pending.
> - **US-04 My orders:** `/orders` lists the customer's own orders newest first with All, Active,
>   Confirmed and Cancelled tabs kept in the address and "Load more"; `/orders/{id}` shows the
>   items with names, the total and a timeline from the documented times. Pending orders update by
>   themselves on both pages (one polling schedule, paused while the tab is hidden, stopped with
>   Retry on failure, ADR 0005) and each change is announced once; a cancelled order shows the
>   assistant's labelled explanation, else the reason, else a plain message, and a refund step;
>   "Order again" puts still-available items in the cart at current prices.
> - **US-05 Notifications:** a header bell with the number of new notifications on every page
>   ("9+" above 9, refreshed every 30 s while visible, at once on return, never while hidden, rises
>   announced politely; "new" is kept in memory for the session only, ADR 0006); `/notifications`
>   lists the customer's own notifications newest first with "New" markers, "Load more", arrivals
>   merged at the top while open, and All / Order updates tabs kept in the address;
>   `/notifications/{id}` shows the full message, the exact time and "View order", with the
>   assistant's explanation in the same labelled block as the order page.
> - **US-06 Assistant with human approval:** `/assistant` (the header's "Ask assistant" link)
>   answers questions about the customer's orders, products and notifications, streaming the
>   answer with plain "what it looked up" chips, Stop, one announcement per finished answer and
>   safe formatting only. A proposed cancellation appears as a card with the order, its status,
>   the total and a live countdown; only its buttons decide, exactly once, and the outcome comes
>   from the service (an uncertain result is read back, never guessed), then Orders and
>   Notifications refresh. Failures and limits are plain messages with a next step and a
>   reference; replaced answers leave no trace of the original; the open conversation is read back
>   on return and nothing is stored in the browser (ADR 0004).
> - **US-07 Admin area (read-only):** administrators get an "Admin" header link to `/admin`, with
>   an Overview (orders by status on the newest 20 with the total, today's assistant calls and
>   estimated cost, today's guardrail blocks, each card with its own states), **All orders**
>   (every customer's orders newest first, a status filter kept in the address, "Load more",
>   pending rows that update by themselves) with a read-only order page, and **AI usage** (calls,
>   tokens, the estimated cost exactly as returned, latencies, rates and guardrail blocks for a
>   range of UTC days, the last 7 by default, up to 90; grouped by day, model or kind as tiles, a
>   chart and a table). Invalid ranges are refused on the page without a request. Customers see
>   "You do not have access" and never load the admin code; the services enforce the role too.
>
> The other features arrive with their user stories.

The rules for this repository are in the constitution,
[`.specify/memory/constitution.md`](.specify/memory/constitution.md). The design system is
documented in [`docs/design-system.md`](docs/design-system.md).

## Requirements

- **Node 24** (see `.nvmrc`) and npm.
- **The platform running at `http://localhost:8090`**: the API gateway from
  [`ecommerce-infra`](../ecommerce-infra) (`docker compose --profile apps up -d`). The app renders
  its shell without it, but every API call needs it.

## Getting started

```bash
npm ci
cp .env.example .env     # optional: VITE_API_BASE_URL defaults to /api
npm run dev              # http://localhost:5173
```

In development and preview, Vite proxies `/api` unchanged to `http://localhost:8090`, where the
gateway strips only `/api` (`/api/orders` reaches Orders as `/orders`). The browser talks to one
origin, so no CORS setup is needed. The design-system styleguide is at
`http://localhost:5173/styleguide` in development only.

## Signing in locally

Sign-in talks to ecommerce-identity through the gateway, so the `ecommerce-infra` stack must be
running.

- **Customer:** open `/register` in the app and create an account with any fake email (for
  example `you@example.test`); you are signed in straight away.
- **Administrator:** Identity creates one at startup from `ADMIN_EMAIL` and `ADMIN_PASSWORD` in
  the `ecommerce-infra` environment. Set them locally and sign in with them; the header then shows
  "Admin".

Never commit a password, a token or a real email address. The session lives in memory only, so
a reload signs you out.

## Scripts

| Script                  | What it does                                                                                                             |
| ----------------------- | ------------------------------------------------------------------------------------------------------------------------ |
| `npm run dev`           | Vite dev server on port 5173 with the `/api` proxy                                                                       |
| `npm run build`         | Production build, then the bundle-size check (initial JS ≤ 200 kB gzipped, each lazy chunk ≤ 100 kB)                     |
| `npm run preview`       | Serves the production build (port 4173), with the same proxy                                                             |
| `npm run lint`          | ESLint with zero warnings: typescript-eslint, react-hooks, jsx-a11y, import boundaries, no `console`, design-token rules |
| `npm run format`        | Formats everything with Prettier                                                                                         |
| `npm run format:check`  | Fails on unformatted files                                                                                               |
| `npm run typecheck`     | `tsc --noEmit`, strict with `noUncheckedIndexedAccess`                                                                   |
| `npm run test`          | Vitest (unit, component, contract); MSW fails any unhandled request, so tests never touch the network                    |
| `npm run test:coverage` | Tests with coverage; fails below 80% lines on `src/features` and `src/shared`                                            |
| `npm run e2e`           | Playwright against the production build (`npx playwright install chromium` once)                                         |
| `npm run check`         | The quality gate: lint → format:check → typecheck → test:coverage → build. CI runs it                                    |

## Continuous integration

| Workflow         | Job                                                                                                                     | Blocking                             |
| ---------------- | ----------------------------------------------------------------------------------------------------------------------- | ------------------------------------ |
| `ci.yml`         | Quality gate: `npm ci`, `npm run check`, `npm audit --audit-level=high`                                                 | yes                                  |
| `ci.yml`         | Lighthouse CI on the production build (`lighthouserc.json`): performance ≥ 90, accessibility ≥ 95, CLS ≤ 0.1            | yes                                  |
| `pr-rules.yml`   | Pull request rules: Conventional Commits title with a scope, branch naming convention; re-runs when the title is edited | yes                                  |
| `ci.yml`         | actionlint on the workflows                                                                                             | yes                                  |
| `ci.yml`         | Playwright smoke with axe                                                                                               | no, until stories add critical flows |
| `security.yml`   | gitleaks (full history), npm audit, CodeQL (TypeScript and Actions); also weekly                                        | yes                                  |
| `dependabot.yml` | Weekly grouped updates for npm and GitHub Actions                                                                       |                                      |

Actions are pinned by commit SHA, as in the other platform repositories.

## Folder layout

```text
src/
  app/           bootstrap: entry, providers, routes, layout, error boundaries, pages, styleguide
  features/      one folder per feature (auth, catalog, cart, checkout, orders, notifications,
                 assistant, admin)
  shared/
    api/         HTTP client, 401 handler, GraphQL and SSE helpers, typed service modules
    ui/          design-system primitives
    lib/         logger, error-report hook, pure helpers
    store/       in-memory session store and the Zustand UI store
    test/        test setup, MSW server, render and axe helpers
e2e/             Playwright tests
scripts/         bundle-size check
docs/
  adr/           architecture decision records
  design-system.md
  api-assumptions.md
```

Imports flow **app → features → shared**; a feature never imports another feature, and `shared`
never imports `features` or `app`. ESLint enforces it. Each folder's `README.md` states its
responsibility and allowed imports.

## Documentation

- Constitution: [`.specify/memory/constitution.md`](.specify/memory/constitution.md)
- Design system: [`docs/design-system.md`](docs/design-system.md)
- API assumptions and open questions: [`docs/api-assumptions.md`](docs/api-assumptions.md)
- Architecture decisions: [`docs/adr/`](docs/adr/README.md)
- Contracts (source of truth): each service's `README.md`, `ecommerce-infra/docs/events.md`,
  `ecommerce-ai/docs/chat-contract.md`
