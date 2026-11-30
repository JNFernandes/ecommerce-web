# 0003. Design tokens and Tailwind

- Status: Accepted
- Date: 2026-11-30

## Context

Principle VI requires one design system, in code and in `docs/design-system.md`, with tokens that
can later support a dark theme without touching features, and lint that catches ad-hoc colours and
sizes. Principle VIII requires WCAG 2.2 AA contrast and a focus style that is never removed.

## Decision

- **Tailwind CSS v4** with the tokens declared in `@theme` in `src/app/styles.css`. Tailwind emits
  every token as a CSS variable (`--color-spruce`, `--radius-control`, …), and utilities refer to
  the variables, so a theme can override them in one place.
- Tailwind's default palette, radii and font families are removed (`--color-*: initial`, …), so
  only the design tokens exist as utilities.
- Tokens: the colours of the constitution (`bone`, `paper`, `ink`, `ink-soft`, `line`,
  `line-strong`, `spruce` and its hover and tint, `amber-tint` and its text, `brick` with its text
  and tint), radii `image` 6px, `control` 8px and `panel` 10px, a 4px spacing base, `max-w-page`
  1240px.
- Schibsted Grotesk is self-hosted from `@fontsource/schibsted-grotesk` (Latin subset, weights
  400–700, `font-display: swap`), with tabular numbers globally. No font CDN.
- The 2px spruce focus outline with a 2px offset is defined once on `:focus-visible`.
- ESLint forbids hex colours, arbitrary Tailwind colour or pixel values and inline `style` in
  `src/features` and `src/shared/ui`.
- Primitives live in `src/shared/ui`; each has tests with an axe check and a `/styleguide` entry.

## Consequences

- Contrast was measured for every token pair (`docs/design-system.md`): `line` and `line-strong`
  are below 3:1 on `paper`, so they are decorative only and form-control borders use `ink-soft`.
- The constitution names the strong border `line-strong`; that name is used.
- Changing a token or primitive updates `docs/design-system.md` in the same PR.
- Dark mode remains out of scope until the constitution is amended; adding it means overriding the
  variables, not editing features.
