# Design system

The design system of ecommerce-web: tokens, primitives and the rules of constitution principles
VI (design system), VII (UX quality) and VIII (accessibility). It lives in code as Tailwind theme
tokens (CSS variables, `src/app/styles.css`) and primitives (`src/shared/ui`), and here. Every
primitive renders in every state on the development-only `/styleguide` route
([ADR 0003](adr/0003-design-tokens-and-tailwind.md)).

**Changing a token or a primitive updates this file in the same PR.**

## Tokens

Tailwind's default palette, radii and fonts are removed (`--color-*: initial`, …), so only these
exist as utilities (`bg-bone`, `text-ink-soft`, `rounded-control`, …). Each is also a CSS variable
(`var(--color-spruce)`), so a dark theme can be added later without touching features.

### Colour

| Token          | Role                                 | Value     | Utility                            |
| -------------- | ------------------------------------ | --------- | ---------------------------------- |
| `bone`         | ground (page background)             | `#F1F3EF` | `bg-bone`                          |
| `paper`        | panel; text on spruce or brick       | `#FBFBF9` | `bg-paper`, `text-paper`           |
| `ink`          | text                                 | `#16221D` | `text-ink`                         |
| `ink-soft`     | secondary text; form-control borders | `#4B5A53` | `text-ink-soft`, `border-ink-soft` |
| `line`         | dividers, skeletons                  | `#D5DAD3` | `border-line`, `bg-line`           |
| `line-strong`  | strong decorative border             | `#B9C1B8` | `border-line-strong`               |
| `spruce`       | action, confirmed                    | `#0E6B5C` | `bg-spruce`, `text-spruce`         |
| `spruce-hover` | action hover                         | `#09493F` | `hover:bg-spruce-hover`            |
| `spruce-tint`  | selected, confirmed background       | `#DDEEE9` | `bg-spruce-tint`                   |
| `amber-tint`   | pending background                   | `#FFF3CC` | `bg-amber-tint`                    |
| `amber-text`   | pending text and dot                 | `#5C4300` | `text-amber-text`                  |
| `brick`        | danger action, error border          | `#B3261E` | `bg-brick`, `border-brick`         |
| `brick-text`   | danger text on tint and paper        | `#8C1D18` | `text-brick-text`                  |
| `brick-tint`   | cancelled, error background          | `#FBE4E1` | `bg-brick-tint`                    |

The constitution names the strong border `line-strong`; the bootstrap request called it
`border-strong`. The constitution's name is used.

Measured contrast (WCAG 2.2 AA needs 4.5:1 for text, 3:1 for large text and non-text indicators):

| Pair                                         | Ratio           |
| -------------------------------------------- | --------------- |
| `ink` on `bone`                              | 14.7            |
| `ink-soft` on `bone` / `paper`               | 6.5 / 7.0       |
| `paper` text on `spruce` / `spruce-hover`    | 6.2 / 10.0      |
| `spruce` on `paper` / `bone` / `spruce-tint` | 6.2 / 5.7 / 5.3 |
| `amber-text` on `amber-tint`                 | 8.4             |
| `brick-text` on `brick-tint` / `paper`       | 7.5 / 8.8       |
| `paper` text on `brick`                      | 6.3             |
| `line-strong` on `paper`                     | **1.8**         |
| `line` on `paper`                            | **1.4**         |

`line` and `line-strong` are below 3:1, so they are **decorative only**. A boundary that people
need to see to use a control (inputs, selects, checkboxes, the quantity stepper, neutral buttons)
uses `ink-soft` (7.0:1).

### Type

- **Schibsted Grotesk**, self-hosted from `@fontsource/schibsted-grotesk`: the Latin subset only,
  weights 400, 500, 600 and 700, `font-display: swap`. No runtime CDN.
- Tabular numbers everywhere (`font-variant-numeric: tabular-nums` on `html`), so prices, counts
  and times line up.
- Sizes are Tailwind's rem scale (`text-sm`, `text-base`, `text-lg`, `text-xl`). Prose is capped
  at 65 characters (`max-w-prose`).

### Shape and space

| Token             | Value                           | Use                                            |
| ----------------- | ------------------------------- | ---------------------------------------------- |
| `rounded-image`   | 6px                             | images and the product plate                   |
| `rounded-control` | 8px                             | buttons, inputs, chips                         |
| `rounded-panel`   | 10px                            | cards, dialogs, toasts, empty and error states |
| `rounded-full`    |                                 | badges, markers, the avatar                    |
| spacing           | 4px base (`--spacing: 0.25rem`) | `p-1` = 4px, `p-6` = 24px                      |
| `max-w-page`      | 1240px                          | page content width                             |
| `max-w-prose`     | 65ch                            | text measure                                   |
| `grid-products`   | columns of at least 13.125rem   | the product grid (`ul.grid grid-products`)     |

`grid-products` is a layout utility in `src/app/styles.css`:
`repeat(auto-fill, minmax(min(100%, 13.125rem), 1fr))`. 13.125rem is 210px: one column at 360px,
two from about 480px, up to five in the 1240px page. It is a named utility because the arbitrary
`grid-cols-[…]` value it replaces would break the no-arbitrary-px rule, and the `min(100%, …)`
keeps a single column from overflowing narrow screens.

### Focus

`:focus-visible` draws a **2px `spruce` outline with a 2px offset** on everything. It is set once
in `src/app/styles.css` and must never be removed or overridden.

### Motion

Motion is rare and only explains a change. Animations use `motion-safe:`, and a global
`prefers-reduced-motion: reduce` rule shortens every animation and transition. The pending dot is
the only looping animation.

## Primitives

All in `src/shared/ui`, each with tests (behaviour, keyboard, every state) and an axe check, and
an entry on `/styleguide`.

| Primitive                   | Purpose                              | States and rules                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| --------------------------- | ------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `Button`                    | An action that says what happens     | `primary`, `outline`, `neutral`, `danger` (destructive), disabled; at least 44×44 px; `type="button"` unless set                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| `TextField`                 | Labelled text input                  | label (always visible), hint, error with icon and text via `aria-describedby`, `aria-invalid`, disabled; accepts a `ref` (React Hook Form)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| `SearchField`               | `type="search"` input                | decorative magnifier; the label may be visually hidden (it stays accessible)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| `Select`                    | Labelled native select               | hint, error, disabled                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| `Checkbox`                  | Native checkbox                      | the label row is the 44 px target; hint; disabled                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| `QuantityStepper`           | Whole number in `[min, max]`         | decrease and increase buttons disable at the bounds; typed values are clamped; an optional `describedBy` (id list) goes to the input's `aria-describedby`, e.g. to link an "Only N left" badge                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| `StatusBadge`               | Order status                         | `PENDING` amber with a dot that pulses only when motion is allowed, `CONFIRMED` spruce with a check, `CANCELLED` brick with a cross; an unknown value renders a neutral "Unknown" badge                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| `StockBadge`                | Product availability                 | colour + icon + word from a `StockState`: in stock (`spruce-tint`, check, "In stock"), low (`amber-tint` / `amber-text`, alert, "Only N left" for 1–5), sold out (`bone` with `line` border, cross, "Sold out"), unknown (`bone`, info, "Availability unknown"), gone (sold-out styling, cross, "No longer available"; never derived from a stock number, set by the cart for a product that is sold out or no longer exists); same height as `StatusBadge`                                                                                                                                                                                                                                                                                                                 |
| `Tabs`                      | Filter or switch views in place      | WAI-ARIA tab list with automatic activation: props `label`, `tabs` (`{ id, label }`), `selected`, `onSelect`, `panelId` (the caller renders the `tabpanel`; `tabIdOf(panelId, id)` labels it); one tab stop; Arrow Left/Right move and select, wrapping; Home/End; at least 44 px high; selected tab has a `spruce` underline, `spruce-tint` and semibold weight, never colour alone                                                                                                                                                                                                                                                                                                                                                                                        |
| `UpdatingIndicator`         | A screen is checking for changes     | the visible word "Updating" with a `spruce` dot that pulses only when motion is allowed (`motion-safe:animate-ping`, dot `aria-hidden`); not a live region: the screen's status region announces changes                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| `Pagination`                | Page links for a paged list          | `nav` (label "Pages" by default) with a list of router links built by `hrefFor(page)`; Previous and Next with chevrons and visible words, omitted on the first and last page; the current page has `aria-current="page"`; links are named "Page N"; long ranges show the first, the last, the current page and its neighbours with a decorative "…"; every link at least 44×44 px; renders nothing for one page                                                                                                                                                                                                                                                                                                                                                             |
| `Skeleton`, `LoadingRegion` | Loading state                        | skeletons shaped like the content, shown after 300 ms, announced politely; never a lone spinner                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| `EmptyState`                | Empty state                          | what the screen is for and the next action; an optional `headingRef` makes the heading focusable (`tabIndex=-1`) as a focus target, e.g. after the last cart item is removed                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| `ErrorState`                | Error state                          | plain words, no apology, no raw code; retry when sensible; shows the request id as "Reference"                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| `Toast`, `ToastRegion`      | Feedback after a mutation            | neutral, success, danger; dismissible; at least 5 s; one polite live region; optional `action` (e.g. "Undo") rendered as a text button before dismiss, named "{label}: {title}", which runs and dismisses; with an action the toast lasts 8 s; the timer pauses while the pointer is over it or focus is inside; a `group` replaces queued toasts of the same group (only the latest add to cart can be undone)                                                                                                                                                                                                                                                                                                                                                             |
| `Dialog`                    | Modal                                | labelled, traps focus, Escape and the close button close it, focus returns to the trigger                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| `ProductPlate`              | Product image placeholder            | initials on `spruce-tint`; `dimmed` (sold out) swaps to `ink-soft` on `bone` with a `line` border instead of lowering opacity, so the initials keep AA contrast; decorative (`aria-hidden`), the name is always shown as text (`TODO(IMAGES)`)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| `OrderRail`                 | Order timeline                       | ordered list; per step time (`HH:MM` for a step today, date and time otherwise, "—" without a time), marker, title, source service; `done` (check), `failed` (cross), `terminal` (square, "Final"), `pending` (amber dot, "Waiting"); the state word is read by screen readers                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| `ApprovalCard`              | Assistant action awaiting a decision | "Proposed by the assistant"; title naming action and target; summary list with the event's exact details; expiry time; danger approve and neutral decline buttons; single use (disabled after a click, the expiry or an outcome); a decline or expiry is a neutral outcome ("Not approved"), never an error                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| `Alert`                     | Form-level and notice messages       | `danger` (`role="alert"`) and `info` (`role="status"`); colour + icon + title, optional body (may hold a link); `autoFocus` moves focus to it after a failed submit; an optional `onDismiss` adds a 44×44 px icon button named by `dismissLabel` (default "Dismiss")                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| `AvatarMenu`                | Account menu button                  | WAI-ARIA menu button: initials in a 44×44 px circle, name "Account menu for {name}, initials {initials}" (visible text in the name, WCAG 2.5.3), `aria-haspopup="menu"`, `aria-expanded`; the name as a non-interactive label; Enter, Space or Arrow Down open on the first item, Arrow Up on the last; arrows wrap, Home and End; Escape returns focus to the button; Tab and outside click close                                                                                                                                                                                                                                                                                                                                                                          |
| `AssistantExplanation`      | Text written by the assistant        | label "Written by the assistant from the order events" (`EXPLANATION_LABEL`) on `spruce-tint`; the text is always a React text node (never markup), keeps line breaks, wraps at `max-w-prose` and breaks long words; optional `headingLevel` (2 or 3) makes the label a heading, a paragraph otherwise; `children` (e.g. "View order") render inside the block; the one block for the order page and the notification detail                                                                                                                                                                                                                                                                                                                                                |
| `NoAccessState`             | Signed in without the role           | lock icon, title (default "You do not have access"), explanation, "Go to the home page"; neutral tone, never an error; `headingLevel` 1 (a whole page) or 2                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| `AppHeader`                 | Global header                        | wordmark, main navigation with `aria-current="page"`; a `cart` prop (`{ href, count }`) renders the cart link for everyone, named "Cart" / "Cart, 1 item" / "Cart, {n} items" with a decorative count badge, next to "Sign in" when signed out and before the avatar menu when signed in; a visually hidden `role="status"` announces "Cart, {n} items" or "Cart is empty" when the count changes (never on first render); `account` is `null` when signed out or the signed-in controls: notifications link with unread count, assistant toggle (`aria-expanded`) and the `AvatarMenu` with "Sign out" (`account.onSignOut`); `HeaderAccount` no longer carries the cart; the nav label is configurable when several headers show; counts are part of the accessible names |
| `PageShell`                 | Page frame                           | skip link, header, `main` at most 1240px wide with 24px gutters                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |

Internal helpers: `Field` (label, hint and error wiring for form controls), `icons.tsx`
(decorative 20px line icons, always `aria-hidden`; notification types use `ClockIcon` received,
`CheckIcon` confirmed, `CrossIcon` cancelled, `RefundIcon` refunded, `ChatIcon` explanation and
`InfoIcon` for any other type, always next to their word), `buttonStyles.ts` (to style a link as a
button).

## Rules

### Consistency (principle VI)

- Features use the primitives and tokens. Ad-hoc hex colours, arbitrary Tailwind colour or pixel
  values (`bg-[#fff]`, `p-[13px]`) and inline `style` are **lint errors** in `src/features` and
  `src/shared/ui`.
- A visual pattern used in two places becomes a primitive, with tests and a styleguide entry.
- Status is always colour + icon + word.

### UX quality (principle VII)

- Every screen has four states: loading (`LoadingRegion` after 300 ms), empty (`EmptyState`),
  error (`ErrorState`) and success.
- Copy is in sentence case with plain verbs and no backend jargon. A button says what happens, and
  the action keeps its name through the flow ("Place order", then "Order placed").
- Destructive actions name what is lost and are confirmed in a `Dialog` (or an `ApprovalCard` for
  the assistant).
- Forms: visible labels; errors next to the field and announced, on blur or submit only; the first
  invalid field gets focus on submit; submit is disabled only while the request is in flight.
- Feedback within 100 ms; mutation toasts last at least 5 s and can be dismissed.
- No layout shift after load, no horizontal page scroll from 360px up; wide tables and long lists
  scroll inside their own container.
- Navigation shows the current location (`aria-current`); back works everywhere; the 404 page
  offers a way back.

### Accessibility (principle VIII)

- WCAG 2.2 AA. Use the contrast table above; `line` and `line-strong` never carry meaning alone.
- Semantic HTML: real `button`, `a` and `input` elements with labels, lists, ordered headings and
  landmarks. No `role` or `onClick` on non-interactive elements (jsx-a11y strict).
- Everything works by keyboard with visible focus; dialogs trap focus, close on Escape and return
  focus.
- Dynamic updates are announced politely (toasts, loading, approval outcomes); assertive only
  for blocking errors.
- Touch targets are at least 44×44px. Decorative images and icons are hidden from assistive
  technology.
- Every primitive and screen passes an axe check in its component tests.
