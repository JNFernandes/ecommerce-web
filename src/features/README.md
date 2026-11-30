# src/features

One folder per feature (`auth`, `catalog`, `cart`, `checkout`, `orders`, `notifications`,
`assistant`, `admin`), each holding its screens, components, hooks, local types and tests.

- **Responsibility:** product behaviour. Feature hooks (`use<Feature…>`) are the view model: they
  own queries, mutations, derived state and actions. Components only render.
- **Allowed imports:** files of the **same** feature and `src/shared/*`.
- **Forbidden:** another feature (move shared code to `src/shared`), `src/app`.
- Each feature has exactly one TanStack Query key factory.

No feature exists yet; they arrive with their user stories.
