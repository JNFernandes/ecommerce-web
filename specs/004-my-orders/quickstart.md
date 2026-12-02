# Quickstart: validating US-04 My Orders with Live Status

How to prove the feature works. Contracts: [contracts/](contracts/); types:
[data-model.md](data-model.md).

## Automated (after every task)

```bash
npm run check                                   # lint, format, typecheck, coverage ≥ 80 %, build + budgets
npx vitest run src/features/orders              # the feature's hook and component tests
npx vitest run src/shared/api/services/orders.contract.test.ts src/shared/api/services/notifications
npm run e2e -- e2e/orders.spec.ts               # before finishing the story (critical flow)
```

Expected: all green; the `features/orders/pages` chunk ≤ 100 kB gzipped; the initial bundle
unchanged (≤ 200 kB).

Hook and component tests that must exist (names as behaviour, fake timers, MSW only):

| Area         | Proves                                                                                                                                                                                                               |
| ------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| List         | own orders only (ADMIN fixture with a foreign order), tab in URL, unknown tab → All, load more without duplicates, focus on first new row, empty per tab, error + reference, `FORBIDDEN`                             |
| Live status  | 3 s first checks, back-off to 15 s, stop when nothing pending, pause when hidden, immediate check + fast interval on visible, one announcement per change, stop + Alert on failure, no request for an unknown status |
| Detail       | items, total and timeline from the API; pending waiting step; missing details notice; same not-found for unknown, malformed (no request) and foreign id                                                              |
| Cancellation | explanation with label and literal markup; reason only; neither; notifications failure → neutral; turning CANCELLED on screen → re-checks ≤ 3 then stop                                                              |
| Order again  | all added, some skipped (gone, unpriced, sold out), none added; not offered for PENDING                                                                                                                              |
| Primitives   | `Tabs` keyboard (arrows wrap, Home/End, one tab stop), `UpdatingIndicator`, `OrderRail` dated step — each with axe                                                                                                   |

## End-to-end (`e2e/orders.spec.ts`, mocked network with `page.route`)

1. Sign in as the fake customer; open **Orders**; see three rows (pending, confirmed, cancelled)
   with badges, dates, item counts and totals; axe clean.
2. Choose **Cancelled**; URL is `/orders?tab=cancelled`; reload keeps the tab; Back returns to All.
3. Open the pending order; the mock flips it to CONFIRMED on the second read; the badge and rail
   change without reload, "Order XXXXXXXX is now confirmed" is in the status region, and no more
   GraphQL requests are made in the next 20 s.
4. Open the cancelled order with an explanation; see the labelled block; open one with only a
   reason; open `/orders/not-a-uuid` and an unknown UUID: the same "Order not found".
5. At 360 px width: no horizontal scroll on both pages (`scrollWidth ≤ clientWidth`).

## Manual against the compose stack (acceptance)

Prerequisites: `ecommerce-infra` compose up (gateway on :8090 with Orders, Notifications,
Inventory, Identity, AI), `npm ci`, `npm run dev` (http://localhost:5173).

1. Sign in as `ana@example.com` (seeded customer). Open **Orders**: only Ana's orders, newest
   first, within 2 s (SC-001).
2. Place an order from the cart (US-03), follow **View order** on the placed screen: the detail
   page opens; it is pending with "Updating"; within a few seconds it becomes Confirmed or
   Cancelled without reload (SC-002); DevTools Network shows no more `/api/graphql` requests after
   the change (SC-003).
3. Hide the tab for 60 s while an order is pending: no requests (SC-003); show it again: an
   immediate request.
4. Get an order cancelled (e.g. quantity above stock in Inventory): the detail shows the
   assistant explanation within ~15 s, or the reason / neutral message when none is recorded
   (SC-004).
5. Sign in as an ADMIN who also has Ana's customer id, then as one without: only own orders, or
   the empty state (US1-5). Open another customer's order id: "Order not found" (SC-005).
6. Keyboard only: Tab to the tabs, arrows between them, Enter on a row, "Back to orders"; screen
   reader (NVDA or VoiceOver) hears each status change once (SC-006).
7. Lighthouse on `/orders`: performance ≥ 90, accessibility ≥ 95, CLS ≤ 0.1.

Take screenshots of: list (each tab, empty, error), detail (pending, confirmed, cancelled with
explanation, with reason, not found, details pending), and "Order again" results — for the PR.
