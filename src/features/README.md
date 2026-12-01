# src/features

One folder per feature (`auth`, `catalog`, `cart`, `checkout`, `orders`, `notifications`,
`assistant`, `admin`), each holding its screens, components, hooks, local types and tests.

- **Responsibility:** product behaviour. Feature hooks (`use<Feature…>`) are the view model: they
  own queries, mutations, derived state and actions. Components only render.
- **Allowed imports:** files of the **same** feature and `src/shared/*`.
- **Forbidden:** another feature (move shared code to `src/shared`), `src/app`.
- Each feature has exactly one TanStack Query key factory.

Features so far (US-01, US-02):

- `auth`: sign-in and register screens, `useSignOut`, the `authKeys` factory. The screens are
  exported from `auth/pages` (loaded lazily by the router) and the hooks from `auth/index`, so
  the shell can import the hooks without pulling the screens into the initial bundle.
- `orders`, `cart`, `notifications`: signed-in placeholder pages (empty states).
- `admin`: the administrators-only placeholder page, in its own chunk.
- `catalog` (US-02): the Shop (home page) and the product detail page, the `catalogKeys` factory.
  The screens are exported from `catalog/pages` (lazy) and the key factory from `catalog/index`.

The other features arrive with their user stories.
