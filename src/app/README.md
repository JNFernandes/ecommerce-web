# src/app

Bootstrap only: providers, the route table, error boundaries and layout shells.

- **Responsibility:** wire the application together. No business rules, no data fetching.
- **Allowed imports:** `src/app`, `src/features/*`, `src/shared/*`.
- **Forbidden:** nothing outside `src/app` imports it. `main.tsx` is the entry point.
