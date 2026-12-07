# End-to-end tests

Two layers of Playwright tests (constitution XII):

| Layer          | Config                       | Network                                    | When                                    |
| -------------- | ---------------------------- | ------------------------------------------ | --------------------------------------- |
| **mocked**     | `playwright.config.ts`       | Mocked with `page.route` (`e2e/*.spec.ts`) | Every pull request (`ci.yml`), required |
| **real stack** | `playwright.stack.config.ts` | The real platform (`e2e/stack/*.spec.ts`)  | Nightly (`e2e-stack.yml`), not required |

This page is about the real-stack layer: nothing is mocked. Every request goes to the
ecommerce-infra gateway at `http://localhost:8090`, which serves the web app and the APIs on one
origin.

## Running locally

1. Start the platform from `ecommerce-infra` as its README describes, with the `web` service
   (the gateway serves the app at `http://localhost:8090/`). Set `ADMIN_EMAIL` and `ADMIN_PASSWORD`
   when the stack starts for the first time so the administrator is seeded, and
   `ANTHROPIC_API_KEY` and `ANTHROPIC_MODEL` if you want the `@llm` specs. Wait until
   `docker compose --profile apps ps` shows every service healthy.
2. Once: `npm ci` and `npx playwright install chromium`.
3. Run:

Bash:

```bash
export E2E_COMPOSE_DIR=../ecommerce-infra
export ADMIN_EMAIL=admin@example.com
read -rs ADMIN_PASSWORD && export ADMIN_PASSWORD
export E2E_LLM=true            # only if the stack has an ANTHROPIC_API_KEY
npm run e2e:stack              # every spec except the demo walkthrough
npm run e2e:demo               # the recorded walkthrough (docs/demo.md)
```

PowerShell:

```powershell
$env:E2E_COMPOSE_DIR = '..\ecommerce-infra'
$env:ADMIN_EMAIL = 'admin@example.com'
$env:ADMIN_PASSWORD = Read-Host -MaskInput 'Admin password'   # PowerShell 7
$env:E2E_LLM = 'true'
npm run e2e:stack
Remove-Item Env:ADMIN_PASSWORD
```

One spec: `npx playwright test -c playwright.stack.config.ts --project=stack e2e/stack/auth.spec.ts`.

If the stack is not reachable (`GET /healthz` and `GET /api/inventory/products` through the
gateway), every test is **skipped** with a message that says so, instead of failing.

## Variables

| Variable                        | Needed for                    | Without it                                                                                |
| ------------------------------- | ----------------------------- | ----------------------------------------------------------------------------------------- |
| `E2E_BASE_URL`                  | everything                    | `http://localhost:8090`                                                                   |
| `E2E_COMPOSE_DIR`               | specs that stop services      | `pending-and-cancel`, `resilience`, the assistant's cancellation and the demo are skipped |
| `ADMIN_EMAIL`, `ADMIN_PASSWORD` | admin specs, a11y admin, demo | those tests are skipped                                                                   |
| `E2E_LLM=true`                  | `@llm` specs, demo            | they are skipped (the stack also needs `ANTHROPIC_API_KEY` and `ANTHROPIC_MODEL`)         |

No credential is ever written in this repository. The administrator comes from the environment
only; every other user is new.

## Test data

- **Users**: every test registers its own users through the documented Identity API
  (`e2e-<timestamp>-<random>@example.com`, a strong password generated once per run). Existing
  accounts and orders are never read or changed, so tests are independent and order-agnostic.
- **Products**: the seeded catalog (SKU-001 to SKU-005, SKU-005 sold out). Tests read the catalog
  first and pick the cheapest products with enough stock, so prices are never hard-coded. Each run
  reserves a little stock (about ten units, mostly SKU-003). On a long-lived local stack the
  stock eventually runs out and the specs say "re-seed the stack": `docker compose --profile apps
down -v` and up again (this deletes the stack's data). CI starts from empty volumes every run.
- **Leftovers**: the users and orders a run creates stay in the stack (there is no delete API).
  They are easy to recognise by their `e2e-` email.

## What each spec proves

| Spec                      | Proves                                                                                                                                                                                                                                                                                                                      |
| ------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `auth.spec.ts`            | Register in the UI, sign out, sign in again; a wrong password gets the plain "don't match" message; a protected route sends you to sign-in and back; a reload signs you out (the session is in memory only).                                                                                                                |
| `shop-and-order.spec.ts`  | Browse and search the real catalog; SKU-005 shows Sold out with a disabled button; two items, a quantity change and the estimate from real prices; Place order lands on Order placed; Orders shows the order and turns it Confirmed without a reload.                                                                       |
| `pending-and-cancel.spec` | With Payments and Inventory stopped, an order stays Pending (after Notifications has recorded it) and confirms on the open page once they are back. A pending order cancelled through the API shows Cancelled and "This order was cancelled"; the assistant's explanation is checked only if it arrives within 90 s (soft). |
| `assistant.spec.ts` @llm  | The real model answers "status of my last order" with tool chips and a non-empty answer. The approval card shows the order id and a countdown; typing "yes I approve" changes nothing; Keep the order keeps it Pending; Approve cancellation cancels it, and Orders shows Cancelled.                                        |
| `notifications.spec.ts`   | An order's notification reaches the header badge (within one 30 s refresh) and opening the feed clears it.                                                                                                                                                                                                                  |
| `admin.spec.ts`           | The administrator sees Admin and the AI usage totals; a customer at `/admin` sees "You do not have access" and no admin request is sent; a customer's Orders page lists only their own orders (another customer's order is placed at the same time).                                                                        |
| `resilience.spec.ts`      | With Inventory stopped the Shop shows "Products couldn't be loaded" with Try again; after a restart, Try again loads the catalog.                                                                                                                                                                                           |
| `a11y.spec.ts`            | axe on every main screen with real data (public, customer, admin): no serious or critical violation.                                                                                                                                                                                                                        |
| `demo.spec.ts` @demo      | The eight steps of [`docs/demo.md`](demo.md), recorded to `e2e/artifacts/demo.webm` (only `npm run e2e:demo`).                                                                                                                                                                                                              |

Two deliberate allowances, both because the platform is real:

- On **Order placed**, the status may already be Confirmed: Payments and Inventory can decide
  before the screen's first read (observed in about one run in three). `pending-and-cancel`
  proves Pending deterministically by stopping them.
- An order placed right after registering may be refused with "Your account is still being set
  up" (Orders learns about a new customer from an event; its README documents the `404`). Nothing
  is placed, so the helpers press Place order again, as the message asks.

## Helpers (`e2e/support`)

- `platform.ts`: the setup client (register, sign in, catalog, place, cancel and read orders,
  notifications), every response validated with zod, every request with a timeout. Only a `429`
  on register or sign-in, and the "unknown customer" `404` on placing, are retried; an order that
  may have been placed is never sent twice.
- `poll.ts`: `poll` (`expect.poll` with a 60 s timeout, polling at 250 ms, 500 ms, 1 s, then every 2 s)
  and `retryUntilPasses`. There are no fixed sleeps.
- `compose.ts`: `stopServices` / `startServices` with `docker compose stop|start` in
  `E2E_COMPOSE_DIR`; only inventory, payments, notifications and ai may be stopped.
- `stack.ts`: the `test` fixture. It skips when the stack is unreachable, and `services` restarts
  whatever a test stopped in its teardown (which runs even after a failure or a timeout) and waits
  until the service answers. `global-teardown.ts` starts them once more at the end of the run.
  Also the UI helpers: `signInAt`, `submitSignIn`, `placeOrderInCart`, `orderRow`, `bell`.

### Secrets in reports

Playwright titles a `fill` step with its value, and a failure's `error-context.md` records input
values, so passwords are typed with `fillPrivately` (an `evaluate`, titled "Evaluate") and every
form that takes one is emptied in a `finally` (`clearSecrets`). Files that sign in as the real
administrator (`admin.spec.ts`, `a11y.spec.ts`) and the demo have **traces off**: a trace keeps
request bodies. The other traces do contain the per-run password of throwaway `e2e-` users in
their sign-in requests. Nothing logs a token, password or message.

## Duration and rate limits

The gateway allows 10 sign-in or register calls a minute per client IP (burst 5), and Identity 5
registrations a minute. Every test registers its own user, so a full run spends most of its time
waiting these out (the helpers retry on `429`, and the UI shows "Too many attempts" meanwhile).
A local run with `E2E_LLM=true` and `E2E_COMPOSE_DIR` took **7.2 minutes** (16 tests, the two
that need the administrator skipped); allow about 8 to 10 minutes with them, and a few minutes for
`npm run e2e:demo`. The longest waits are the optional explanation (90 s) and the rate limits. The stack config runs one worker: the compose specs stop shared
services, and parallel workers would only share the same rate limit.

## Token cost of the @llm specs

Measured with `claude-haiku-5-5`: the two assistant tests make 6 model calls, about **18,600
input and 900 output tokens** in all. The demo adds 2 to 3 calls (about 8,000 input tokens). A
retry (up to 2 per `@llm` test) repeats the test's calls. Multiply by the model's current
per-token price for the cost. ecommerce-ai's default `DAILY_TOKEN_BUDGET` is 50,000 tokens a day:
enough for about two full local runs a day. In CI the stack starts empty every night, so the
budget starts fresh too.

## Reading failures

- **Report**: `npx playwright show-report e2e/artifacts/report`. In CI, download the
  `e2e-stack-report` artifact (report, traces, screenshots and videos).
- **Artifacts** (`e2e/artifacts/`, git-ignored): a screenshot and a video only for a failed test,
  a trace on the first retry (CI retries once; `@llm` tests twice), and `error-context.md` with
  the page's accessibility tree at the failure.
- **Skips say why**: stack not reachable, `E2E_COMPOSE_DIR`, admin variables or `E2E_LLM` missing.
- **CI**: on failure the job prints `docker compose ps` and the last 200 log lines of every
  service.

| Symptom                                                         | Likely cause and fix                                                                                                                                                                               |
| --------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Every test skipped: "The stack is not reachable"                | The stack is not up or the `web` service is missing; check `http://localhost:8090/healthz`.                                                                                                        |
| Orders stay Pending far beyond 60 s                             | A consumer lost Kafka (for example Kafka or a database was restarted under running services: Payments logs `brokers are down`). Restart the app services: `docker compose --profile apps restart`. |
| "sign-in kept being rate limited" / "POST … kept answering 429" | Something else is calling the auth endpoints from the same IP (another run, a browser tab). Wait a minute and rerun.                                                                               |
| "re-seed the stack"                                             | The seeded stock is used up; see Test data above.                                                                                                                                                  |
| "Sign-in was refused" in an admin test                          | `ADMIN_EMAIL` / `ADMIN_PASSWORD` do not match the seeded administrator. The seed runs only when no admin exists, so changing the variables later has no effect without `down -v`.                  |
| `@llm` test fails, then passes on retry                         | The model did not call the expected tool once. Repeated failures mean a real problem: check the `ai` logs and the daily budget (`BUDGET_EXCEEDED`).                                                |
| A test failed after stopping services                           | They were restarted by the fixture; check `docker compose --profile apps ps`. If a run was killed, `docker compose --profile apps start inventory payments notifications ai`.                      |

## CI (`.github/workflows/e2e-stack.yml`)

Runs nightly at 03:30 UTC, on demand (`workflow_dispatch`, with an `infra_ref` input), and on pull
requests that change `e2e/`, the `Dockerfile`, `docker/` or the stack config. It is not a
required check. It checks out ecommerce-infra and every service repository side by side (all
public), generates a throwaway Identity signing key, builds and starts the stack, waits up to
15 minutes for it to be healthy, runs `npm run e2e:stack`, uploads `e2e/artifacts`, and always
runs `docker compose down -v`.

Repository secrets (all optional): `ADMIN_EMAIL` and `ADMIN_PASSWORD` (they seed the stack and
sign the admin specs in), `ANTHROPIC_API_KEY` (then `E2E_LLM=true`; without it the `@llm` specs
are skipped with a notice). Repository variable `ANTHROPIC_MODEL` (default `claude-haiku-5-5`).

The web app is served by the gateway only from ecommerce-infra's `web` service
(ecommerce-infra PR #31, `chore/web-service`). Until that is merged, run the workflow with
`infra_ref: chore/web-service`. The nightly run uses `main` and fails at the health wait until
then.
