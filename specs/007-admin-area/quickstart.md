# Quickstart: validating US-07 Admin area

How to prove the feature works. Details are in [contracts/](contracts/) and
[data-model.md](data-model.md).

## 1. Automated (mocked network): what CI runs

```bash
npm ci
npm run check                      # lint → format → typecheck → test:coverage → build (budgets)
npx vitest run src/features/admin  # the feature alone
npx vitest run src/shared/api/services/aiUsage.contract.test.ts src/shared/api/services/orders.contract.test.ts
npm run e2e -- e2e/admin.spec.ts   # Playwright against the production build, page.route mocks + axe
```

Expected:

- All gates are green. The coverage on `src/features` and `src/shared` is ≥ 80%.
- The build report lists one `admin` lazy chunk ≤ 100 kB gzipped, and the initial bundle does not
  grow beyond the noise from the route table.
- The tests include (names indicative):
  - `should_list_orders_from_every_customer_newest_first`
  - `should_send_the_status_filter_to_the_service_and_keep_it_in_the_address`
  - `should_hide_load_more_when_there_is_no_next_page`
  - `should_show_order_details_without_any_action_buttons`
  - `should_show_you_do_not_have_access_when_the_service_answers_forbidden`
  - `should_not_show_earlier_data_after_a_forbidden_answer`
  - `should_show_the_cost_exactly_as_returned`
  - `should_omit_guardrail_blocks_when_grouped_by_model`
  - `should_label_a_null_model_key_as_no_model_answered`
  - `should_reject_a_range_longer_than_90_days_without_a_request`
  - `should_show_a_plain_message_when_the_service_refuses_the_range`
  - `should_keep_the_orders_summary_when_the_usage_summary_fails`
  - `should_clear_admin_data_when_the_session_ends`
- In e2e, a customer opening `/admin`, `/admin/orders` and `/admin/ai-usage` sees "You do not have
  access". **No** request goes to `/api/graphql` or `/api/ai/usage/summary`, and **no** `admin-*.js`
  chunk is fetched.

## 2. Manual check with mocks (`npm run dev`, MSW not involved)

The dev server proxies `/api` to the gateway, so this needs the real stack (section 3). For a quick
visual pass without it, open `/styleguide` and check `StatTile`, `BarChart` and `TableScroll` in
every state at 360 px and 1240 px.

## 3. Real stack (SC-007)

Prerequisites:

- The ecommerce-infra compose stack is up (`docker compose up` in `ecommerce-infra`), with
  `deploy/compose.ai-demo.yml` from ecommerce-ai if the assistant budget matters.
- The ecommerce-infra PR `chore/gateway-ai-usage-route` is **merged** (A-28). Without it, only the
  Orders part of this section can run, and AI usage shows the error state because the gateway
  answers 404.
- Some assistant usage exists (for example from the US-06 real-stack run), and orders exist from at
  least two customers.

Steps (`npm run dev`, http://localhost:5173):

1. Sign in as `admin@example.com` (Identity seed). The header shows **Admin**. Open it: you land on
   Overview with three cards.
2. **Orders**: rows from more than one customer id appear, newest first. Choose **Cancelled**: the
   address gains `?status=CANCELLED` and only cancelled rows remain. Reload and the filter is still
   there. Open a row: you see the summary, timeline and items, with no confirm or cancel.
3. **AI usage**: the last 7 days (UTC) by day. Tiles show calls and `US$ …` cost. Compare the cost
   with
   `curl -H "Authorization: Bearer $ADMIN_TOKEN" "http://localhost:8090/api/ai/usage/summary?from=…&to=…&groupBy=day"`.
   The digits match exactly (SC-002). Switch to **Model**: the guardrail column disappears, and a
   null model reads "No model answered".
4. Choose a start date 120 days back and press Apply: "Choose a range of 90 days or less." appears,
   no request shows in DevTools, and the previous result stays.
5. Sign out and sign in as `ana@example.com`. The header has no Admin link. Open `/admin/ai-usage`:
   "You do not have access". The Network tab shows no admin request and no admin chunk.
6. Keyboard only: Tab through the sub-nav, the filters, the table region and Load more. Check that
   the focus is visible and that no control is pointer-only. Set the width to 360 px: there is no
   page-level horizontal scroll.

## 4. PR evidence

Screenshots for the PR (principle XIII), with fake data only: Overview, All orders (filtered),
Order page, AI usage by day and by model, the range error, the no-access page and the 360 px Orders
view.
