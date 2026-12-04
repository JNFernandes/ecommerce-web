# src/shared/ui

Design-system primitives (constitution principle VI). Each primitive renders only, uses the
design tokens, is keyboard accessible and has tests with an axe check and a `/styleguide` entry.
Documented in `docs/design-system.md`.

**Allowed imports:** `src/shared/lib`, other primitives in `src/shared/ui`.

The full list, with states and rules, is the "Primitives" table in `docs/design-system.md`. US-02
added `StockBadge` and `Pagination` and changed `Toast` (action), `AppHeader` (cart for everyone)
and `ProductPlate` (`dimmed`).

US-04 added `Tabs` (WAI-ARIA tab list, automatic activation) and `UpdatingIndicator` ("Updating"
with a motion-safe pulse) and changed `OrderRail` (a step not dated today shows its date with the
time; props unchanged).

US-05 added `AssistantExplanation` (the labelled block for assistant text, shared by the order page
and the notification detail) and `RefundIcon`, and changed `AppHeader` (the notifications count is
`number | null`, capped at "9+", with a polite announcement of arrivals; the cart keeps "99+").

US-07 added `TableScroll` (a named, focusable region in which a wide table scrolls), `StatTile`
(a labelled figure in a `<dl>`, with a "not available" form) and `BarChart` (horizontal SVG bars
without a library, always with a text or table equivalent).

US-08 added `PageTitle`, a non-visual primitive: it sets the document title to "{page} | Parcel"
and is the only `<title>` allowed (lint-enforced). It has no styleguide entry. It also added `OfflineBanner` (the persistent polite strip shown under the header while the
browser is offline) and the `actions` slot of `NoAccessState`.
