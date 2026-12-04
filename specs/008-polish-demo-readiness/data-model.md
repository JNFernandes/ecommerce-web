# Data model: US-08 Polish and demo readiness

This story adds no server data, endpoint, field, enum or event. The entities below are
documentation records, static configuration and client-side UI state.

## Screen audit row

`docs/ui-audit.md`, table "Screens". There is one row per screen in spec User Story 2, AC 1 (18 rows).

| Field    | Type                      | Rule                                                      |
| -------- | ------------------------- | --------------------------------------------------------- |
| screen   | text + route              | e.g. "Order detail (`/orders/:orderId`)"                  |
| loading  | `Pass` \| `N/A: <reason>` | skeleton after 300 ms, shaped like the content            |
| empty    | `Pass` \| `N/A: <reason>` | says what the screen is for and what to do next           |
| error    | `Pass` \| `N/A: <reason>` | what happened, what to do, retry if sensible, request id  |
| success  | `Pass`                    | never N/A                                                 |
| keyboard | `Pass`                    | logical order, visible focus, skip link, `h1` focus       |
| 360px    | `Pass`                    | no sideways scroll at 360/768/1280 (sweep)                |
| axe      | `Pass`                    | zero serious or critical in component tests and the sweep |
| notes    | text                      | fixes made (with finding ids), why a state does not apply |

**Validation**: no cell may say "Fail" at merge (SC-002). "N/A" always carries a reason.

## Finding

`docs/ui-audit.md`, table "Findings and fixes".

| Field     | Type                                                    | Rule                        |
| --------- | ------------------------------------------------------- | --------------------------- |
| id        | `F-NN`                                                  | sequential                  |
| screen(s) | text                                                    |                             |
| principle | `VI`–`IX`, `II`, `IV`, `X`                              |                             |
| found by  | `lint` \| `sweep` \| `lighthouse` \| `manual` \| `test` |                             |
| gap       | text                                                    |                             |
| fix       | text + commit                                           | never "suppressed" (FR-043) |

## Backend follow-up

`docs/ui-audit.md`, table "Backend follow-ups". **State**: open (until the service changes).

| Field   | Type | Example                                                  |
| ------- | ---- | -------------------------------------------------------- |
| what    | text | Product image field                                      |
| service | text | ecommerce-inventory                                      |
| why     | text | ProductPlate placeholder until documented (TODO(IMAGES)) |

## Query freshness entry

`docs/ui-audit.md`, table "Server-state freshness" (FR-062).

| Field                | Type    | Rule                                   |
| -------------------- | ------- | -------------------------------------- |
| feature / key        | text    | from the feature's key factory         |
| staleTime            | ms      | explicit or "default 30 s"             |
| refetchOnWindowFocus | boolean | explicit or "default on"               |
| polling              | text    | none / schedule (ADR 0005, badge 30 s) |
| reason               | text    |                                        |

## Page title entry

Static. The table is in [contracts/ui.md](contracts/ui.md#page-titles).

| Field     | Type         | Rule                                                                       |
| --------- | ------------ | -------------------------------------------------------------------------- |
| route     | path pattern | each route in `buildRoutes`, plus 404, no access and recovery              |
| page      | text         | sentence case, unique across routes                                        |
| item part | text \| none | short identifier when known, else omitted                                  |
| title     | derived      | `documentTitle(itemPart ? \`${page} ${itemPart}\` : page)` → "… \| Parcel" |

## Demo step

`src/features/demo/copy.ts` (`DEMO_STEPS`) and `docs/demo.md`. They are kept identical by review,
and the demo test asserts that the count and order match the spec.

| Field       | Type                | Rule                                          |
| ----------- | ------------------- | --------------------------------------------- |
| order       | 1–8                 | fixed order of FR-031                         |
| title       | text                | sentence case, starts with a verb             |
| instruction | text                | what to do                                    |
| lookFor     | text                | "What to look for" note, one or two sentences |
| link        | `{ to, label }`     | an in-app relative path in the route table    |
| prompts     | `readonly string[]` | optional; steps 6 and 7 only                  |

## Example account

`src/features/demo/copy.ts` (`DEMO_ACCOUNTS`) and `docs/demo.md`.

| Field         | Type                            | Rule                                           |
| ------------- | ------------------------------- | ---------------------------------------------- |
| role          | `'Customer' \| 'Administrator'` | display word, not the Identity enum            |
| email         | text                            | `alice@example.com`, `admin@example.com`       |
| passwordWhere | text                            | "ecommerce-infra README"; **never a password** |

## Copy state (UI)

`useCopyToClipboard` holds this state for each button, as local component state.

```text
idle ──copy() ok──▶ copied ──2 s──▶ idle
  │                   │
  │                   └─copy() again─▶ copied (timer restarts)
  └──copy() rejected or no clipboard──▶ failed ──copy() ok──▶ copied
```

## Online status (UI)

`useOnlineStatus(): boolean` reads `navigator.onLine` and is updated by `online` / `offline`
events. It is derived, not stored, and nothing in Zustand. The banner is shown when `false`.

## Sweep route

`e2e/support/routes.ts`. This is the test configuration that drives `sweep.spec.ts`.

| Field   | Type                               | Rule                                                |
| ------- | ---------------------------------- | --------------------------------------------------- |
| name    | text                               | used in failure messages                            |
| path    | text                               | concrete address with fake ids                      |
| as      | `'guest' \| 'customer' \| 'admin'` | signed in through the mocked sign-in form           |
| mocks   | `(page) => Promise<void>`          | from `e2e/support/*`; unhandled `/api` → test fails |
| ready   | accessible locator                 | the main-state element (e.g. heading + first row)   |
| title   | text                               | expected `document.title`                           |
| project | `'sweep' \| 'demo'`                | `/demo` only on the demo build                      |

## Bundle report row

`scripts/bundle-budget.mjs`, `report()`.

| Field  | Type                     |
| ------ | ------------------------ |
| chunk  | source path or "initial" |
| kind   | `'initial' \| 'lazy'`    |
| size   | bytes (gzip)             |
| budget | bytes (200 kB / 100 kB)  |
| pass   | boolean                  |
