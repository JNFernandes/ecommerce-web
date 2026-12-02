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
