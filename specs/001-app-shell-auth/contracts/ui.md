# Contract: screens, routes and primitives

The user-facing contract of US-01: routes, page titles, headings, copy and the props of new or
changed primitives. Tests query these roles and names; changing them is a contract change.

## Routes and screens

| Path               | Title (`<title>`)        | `h1`                     | States                                                                                                                                                                                 |
| ------------------ | ------------------------ | ------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `/sign-in`         | "Sign in"                | "Sign in"                | success: form · submitting: button "Signing in…" disabled · error: `Alert` (danger) · notice: `Alert` (info) · loading: route skeleton after 300 ms · empty: n/a (form always present) |
| `/register`        | "Create an account"      | "Create an account"      | as sign-in, button "Creating account…"                                                                                                                                                 |
| `/orders`          | "Your orders"            | "Your orders"            | empty: "No orders yet" / "Orders you place will show up here with their live status."                                                                                                  |
| `/cart`            | "Your cart"              | "Your cart"              | empty: "Your cart is empty" / "Products you add will show up here."                                                                                                                    |
| `/notifications`   | "Notifications"          | "Notifications"          | empty: "No notifications yet" / "Updates about your orders will show up here."                                                                                                         |
| `/admin` (admin)   | "Admin"                  | "Admin"                  | empty: "The admin area is on its way" / "Tools for managing the shop will appear here."                                                                                                |
| `/admin` (no role) | "You do not have access" | "You do not have access" | `NoAccessState`: "This page is for administrators. If you think you should have access, ask an administrator." + "Go to the home page"                                                 |
| `*`                | "Page not found"         | "Page not found"         | existing                                                                                                                                                                               |

Loading, empty and error states of the placeholder pages are the route skeleton, the empty state
above, and the route error boundary (`RouteError`).

### Sign-in screen

- Fields: "Email" (`type="email"`, `autocomplete="email"`), "Password" (`type="password"`,
  `autocomplete="current-password"`).
- Button: "Sign in". Link: "Create an account" → `/register?returnTo=…`.
- Field errors and form-level messages: see [data-model.md](../data-model.md) and research R12.

### Register screen

- Fields: "Name" (`autocomplete="name"`), "Email" (`autocomplete="email"`), "Password"
  (`autocomplete="new-password"`, hint "At least 10 characters.").
- Button: "Create account". Link: "Sign in" → `/sign-in?returnTo=…`.
- `409`: `Alert` "An account may already exist for this email." with a "Sign in" link (keeps
  `returnTo`) and "Or use another email."

## Header (`AppHeader`, changed)

```ts
interface AppHeaderProps {
  brand: string;
  nav: readonly NavItem[]; // Home; + Orders (signed in); + Admin (ADMIN only)
  navLabel?: string;
  signInHref: string;
  /** null → signed out: only wordmark, nav and "Sign in". */
  account: {
    name: string;
    initials: string;
    onSignOut: () => void;
    notificationsHref: string;
    unreadNotifications: number; // 0 placeholder
    cartHref: string;
    cartCount: number; // 0 placeholder
    assistantOpen: boolean;
    onAssistantClick: () => void;
  } | null;
}
```

Accessible names: "Notifications", "Assistant" (`aria-expanded`), "Cart", avatar button
"Account menu for {name}, initials {initials}" with visible initials (the name contains the visible
text, WCAG 2.5.3). The current nav link has `aria-current="page"`.

## New primitives (`src/shared/ui`)

### `AvatarMenu`

```ts
interface AvatarMenuProps {
  initials: string;
  name: string; // shown at the top of the menu, not a menu item
  items: readonly { label: string; onSelect: () => void }[]; // US-01: [{ label: 'Sign out' }]
}
```

Button: `aria-haspopup="menu"`, `aria-expanded`, `aria-controls`, 44×44 px. Menu: `role="menu"`,
items `role="menuitem"` (`<button>`), roving `tabIndex`. Keys: Enter / Space / ArrowDown open and
focus the first item; ArrowUp opens on the last; ArrowUp/Down wrap; Home/End; Escape closes and
returns focus to the button; Tab closes; outside click closes.

### `Alert`

```ts
interface AlertProps {
  tone: 'danger' | 'info';
  title: string;
  children?: ReactNode; // explanation and optional actions (links)
  /** Moves focus here when it appears (form-level errors). */
  autoFocus?: boolean;
}
```

`danger`: `role="alert"` (assertive), brick border + alert icon + words. `info`: `role="status"`
(polite), spruce-tint + info icon + words. Focusable with `tabIndex={-1}` when `autoFocus`.

### `NoAccessState`

```ts
interface NoAccessStateProps {
  title?: string; // default "You do not have access"
  description: ReactNode;
  homeHref?: string; // default "/"
  headingLevel?: 1 | 2; // 1 when it is the page
}
```

Lock icon + title + description + "Go to the home page" link styled as a button. Neutral (not an
error tone): the person did nothing wrong.

### Styleguide and design-system document

`/styleguide` gains sections for `AvatarMenu` (closed, open), `Alert` (danger, info, with link),
`NoAccessState`, and the changed `AppHeader` (signed in as customer, as admin, signed out).
`docs/design-system.md` documents the three primitives and the header change in the same PR.

## Focus and announcements

- After every route change (not the first load) focus moves to the page's `h1`.
- Form submit with invalid fields: focus moves to the first invalid field.
- Form-level error: `Alert` (danger) receives focus and is announced assertively.
- Notices (`sessionEnded`, `accountReady`): announced politely, focus stays on the `h1`.
- Toast "You're signed out": the existing polite toast region, ≥ 5 s, dismissible.
