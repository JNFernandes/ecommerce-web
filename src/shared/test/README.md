# src/shared/test

Test-only utilities: the Vitest setup, the MSW server, render helpers and the axe helper. Never
imported by application code.

**Allowed imports:** any `src/shared/*` module.

MSW handlers, one file per service, shaped exactly like the service's documented contract:

- `handlers/identity.ts`: ecommerce-identity (US-01).
- `handlers/inventory.ts`: ecommerce-inventory products (US-02): the five seeded products,
  `catalogFixture`, `inventoryError`, `inventoryInvalid`, `inventoryPending`.
