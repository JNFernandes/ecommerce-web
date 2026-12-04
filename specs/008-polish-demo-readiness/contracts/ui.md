# UI contract: US-08 Polish and demo readiness

These are the user-visible changes. Every string is final copy in sentence case. Screens that are
not listed keep their current contracts (specs 001–007), apart from fixes recorded in
`docs/ui-audit.md`.

## Page titles

`documentTitle(page)` → `"{page} | Parcel"`. The item part is added only once the data is
known. While loading or on failure, the title is the page name alone.

| Route                     | Page name (loading / failure) | With item                                  |
| ------------------------- | ----------------------------- | ------------------------------------------ |
| `/`                       | Shop                          | —                                          |
| `/products/:productId`    | Product                       | `{product name}` (name replaces "Product") |
| `/cart`                   | Cart                          | —                                          |
| `/orders/placed/:orderId` | Order placed                  | `Order placed {SHORT}`                     |
| `/orders`                 | Orders                        | —                                          |
| `/orders/:orderId`        | Order                         | `Order {SHORT}`                            |
| `/notifications`          | Notifications                 | —                                          |
| `/notifications/:id`      | Notification                  | `{type label}` (e.g. "Order confirmed")    |
| `/assistant`              | Order assistant               | —                                          |
| `/admin`                  | Admin overview                | —                                          |
| `/admin/orders`           | All orders                    | —                                          |
| `/admin/orders/:orderId`  | Admin order                   | `Admin order {SHORT}`                      |
| `/admin/ai-usage`         | AI usage                      | —                                          |
| `/sign-in`                | Sign in                       | —                                          |
| `/register`               | Create an account             | —                                          |
| `*` (404)                 | Page not found                | —                                          |
| no access (role or `403`) | No access                     | —                                          |
| route error               | Something went wrong          | —                                          |
| `/styleguide` (dev only)  | Styleguide                    | —                                          |
| `/demo` (demo mode only)  | Demo guide                    | —                                          |

`{SHORT}` is `shortOrderId(id)` (8 upper-case characters, e.g. `2EF4C203`). Each `h1` keeps its
current wording ("Your orders" and so on). The title is the short name used in the nav and in
browser history.

## Brand

The `AppHeader` wordmark reads **Parcel**. The nav item "Shop" is unchanged (it is a page name).

## Not found and no access

```text
h1  Page not found
p   The address may be mistyped, or the page has moved. Check the address or go back.
[Go to the home page] (primary)   [Go back] (neutral, only when there is a previous page)
```

```text
(icon) h1  You do not have access
p   {existing description per context}
[Go to the shop] (primary)        [Go back] (neutral, only when there is a previous page)
```

"Go back" is `navigate(-1)` and is shown only when history `idx > 0` (research R4).

## Offline banner

A full-width strip under the header, inside a persistent `role="status"` region (polite). It
cannot be dismissed. While online, the region is empty and takes no height.

```text
(warning icon)  You are offline. Changes will not be sent.
```

Amber tint with amber text (pending tokens), an icon and words: never colour alone. At 360 px the
text wraps, and the strip never makes the page scroll sideways.

## Recovery screen (global error boundary)

```text
Parcel                                  ← wordmark, not a link
h1  Something went wrong
p   The app stopped working. Reload the page to start again.
p   Reloading signs you out, because your session is kept only in this tab.
[Reload the page] (primary)
```

The static last-resort fallback is `h1 Something went wrong` with the link
`<a href="/">Reload the page</a>`, without primitives.

The route error state's retry button is renamed "Reload page" → **"Reload the page"**.

## Demo guide (`/demo`, demo mode only)

The page is public. It looks the same signed in or out and as any role.

```text
h1  Demo guide
p   Follow these eight steps to see the whole app in about five minutes. Start the platform first
    (see the README).

h2  Example accounts
dl  Customer        alice@example.com (register it in step 1 if it does not exist)
    Administrator   admin@example.com
p   Passwords are in the ecommerce-infra README. Sign-in is never filled in for you.

ol  (one li per step; each li is a panel)
    h2  {n}. {title}
    p   {instruction}
    p   What to look for: {lookFor}
    [Open {link.label}] → link to the screen
    (steps 6 and 7) for each prompt:
        q   "{prompt}"
        [Copy prompt]  → "Copied" (check icon) for 2 s
```

| #   | Title                                 | Link label (to)              | Prompts                              |
| --- | ------------------------------------- | ---------------------------- | ------------------------------------ |
| 1   | Sign in                               | sign-in (`/sign-in`)         | —                                    |
| 2   | Browse the shop                       | the shop (`/`)               | —                                    |
| 3   | Add a product to your cart            | the shop (`/`)               | —                                    |
| 4   | Place the order                       | your cart (`/cart`)          | —                                    |
| 5   | Watch the order confirm               | your orders (`/orders`)      | —                                    |
| 6   | Ask the assistant a question          | the assistant (`/assistant`) | What is the status of my last order? |
| 7   | Request a cancellation and approve it | the assistant (`/assistant`) | Cancel my pending order              |
| 8   | Open the AI usage as an administrator | AI usage (`/admin/ai-usage`) | —                                    |

"What to look for" notes (final copy is in `features/demo/copy.ts`, matched by `docs/demo.md`):

1. The header shows your initials and the Orders link. Reloading the page signs you out: the
   session lives in memory only.
2. Search and filters stay in the address, and the stock badges use colour, an icon and a word.
3. The cart count in the header goes up, and Undo is offered for 5 seconds.
4. Place order is disabled while it is sent. You land on Order placed with the status Pending.
5. Pending changes to Confirmed by itself within seconds, and the change is announced.
6. The answer streams in, labelled as the assistant's, with chips that say what it looked up.
7. Nothing happens until you press Approve cancellation on the card. Typing "yes" does not
   approve. Place a new order first if none is pending.
8. Sign out, sign in as the administrator, and see calls, tokens and the estimated cost for the
   last 7 days.

**Copy feedback**:

- On success, the button shows "Copied" for at least 2 s, and the status region says
  "Prompt copied."
- On failure, the button returns to "Copy prompt", and the status region and the visible text under
  the prompt say "Couldn't copy. Select the prompt and copy it by hand." The `q` text stays
  selectable.
- Each button has `aria-describedby` → its prompt.

**Keyboard order**: skip link → header → h1 → accounts → each step (link, then copy buttons).
There is no focus trap.

## Four states for the new screens

| Screen         | Loading                   | Empty               | Error                                          | Success |
| -------------- | ------------------------- | ------------------- | ---------------------------------------------- | ------- |
| Demo guide     | N/A: static content       | N/A: static content | N/A: no data; clipboard failure handled inline | guide   |
| Recovery       | N/A: static               | N/A                 | is the error state; static fallback            | —       |
| Offline banner | N/A: region, not a screen | —                   | —                                              | —       |
