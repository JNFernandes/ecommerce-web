# Demo guide

A five-minute walkthrough of Parcel for someone who has never seen it. The same eight steps are
in the app at `/demo` when demo mode is on (`src/features/demo/copy.ts`). Keep the two in step.

## 1. Start the platform

The app needs the API gateway at `http://localhost:8090`. Start the services from
[`ecommerce-infra`](../../ecommerce-infra) as its README describes
(`docker compose --profile apps up -d`), then wait until every service reports healthy.

## 2. Start the app with demo mode on

Demo mode is a build setting: `VITE_DEMO_MODE=true` includes the `/demo` guide. Without it,
`/demo` is the "Page not found" page and the build contains no trace of the guide. Changing it
needs a rebuild.

Bash:

```bash
npm ci
VITE_DEMO_MODE=true npx vite build --outDir dist-demo
npx vite preview --outDir dist-demo --port 4174
# open http://localhost:4174/demo
```

PowerShell:

```powershell
npm ci
$env:VITE_DEMO_MODE='true'; npx vite build --outDir dist-demo; Remove-Item Env:VITE_DEMO_MODE
npx vite preview --outDir dist-demo --port 4174
# open http://localhost:4174/demo
```

For development, put `VITE_DEMO_MODE=true` in `.env` and run `npm run dev`
(`http://localhost:5173/demo`).

## 3. Example accounts

| Role          | Email               | Password                         |
| ------------- | ------------------- | -------------------------------- |
| Customer      | `alice@example.com` | In the `ecommerce-infra` README. |
| Administrator | `admin@example.com` | In the `ecommerce-infra` README. |

Register Alice in step 1 if the account does not exist yet. The administrator is created at
startup from `ADMIN_EMAIL` and `ADMIN_PASSWORD` in the `ecommerce-infra` environment. Passwords
are never written in this app, its guide or its bundle, and sign-in is never filled in for you.

## 4. The eight steps

1. **Sign in** (`/sign-in`). Sign in as the customer. If the account does not exist yet, choose
   Create an account and register it first.
   - What to look for: the header shows your initials and the Orders link. Reloading the page
     signs you out: the session lives in memory only.
2. **Browse the shop** (`/`). Search for a product, filter the list and open a product page.
   - What to look for: search and filters stay in the address, and the stock badges use colour,
     an icon and a word.
3. **Add a product to your cart** (`/`). Add a product that is in stock, from the shop or from
   its product page.
   - What to look for: the cart count in the header goes up, and Undo is offered for 5 seconds.
4. **Place the order** (`/cart`). Open your cart, check the order summary and press Place order.
   - What to look for: Place order is disabled while it is sent. You land on Order placed with
     the status Pending.
5. **Watch the order confirm** (`/orders`). Open your orders and keep the new order in view.
   - What to look for: Pending changes to Confirmed by itself within seconds, and the change is
     announced.
6. **Ask the assistant a question** (`/assistant`). Open the assistant and send this question, or
   pick it from the starters: "What is the status of my last order?"
   - What to look for: the answer streams in, labelled as the assistant's, with chips that say
     what it looked up.
7. **Request a cancellation and approve it** (`/assistant`). Place a new order, then ask the
   assistant to cancel it right away: "Cancel my pending order". Read the approval card before
   you decide.
   - What to look for: nothing happens until you press Approve cancellation on the card. Typing
     "yes" does not approve. Place a new order first if none is pending.
8. **Open the AI usage as an administrator** (`/admin/ai-usage`). Sign out, sign in as the
   administrator and open AI usage.
   - What to look for: sign out, sign in as the administrator, and see calls, tokens and the
     estimated cost for the last 7 days.

## Recording the walkthrough

`npm run e2e:demo` plays the eight steps against the running stack and records them
(`e2e/stack/demo.spec.ts`, Playwright project `stack-demo`: 1280×720, slowed down). It needs the
whole platform: `ADMIN_EMAIL` and `ADMIN_PASSWORD`, `E2E_LLM=true` and `E2E_COMPOSE_DIR` (it pauses
Payments so the second order stays pending for step 7); see [`docs/e2e.md`](e2e.md). The video is
written to `e2e/artifacts/demo.webm`, which is git-ignored: never commit videos.

To turn it into the README GIF (ffmpeg, two passes for a palette that keeps the text sharp):

```bash
ffmpeg -i e2e/artifacts/demo.webm   -vf "fps=10,scale=960:-1:flags=lanczos,split[a][b];[a]palettegen=stats_mode=diff[p];[b][p]paletteuse=dither=bayer:bayer_scale=5"   -loop 0 e2e/artifacts/demo.gif
```

Trim first with `-ss <start> -to <end>` before `-i` if needed. Check the GIF's size before adding
it to the README; keep it under about 10 MB.

## Known limitation

Step 7 needs a **pending** order. In the compose stack an order usually confirms within seconds
(step 5), and a confirmed order cannot be cancelled. Place a new order and ask the assistant
right away, or cancel a pending one if the orders list shows one.
