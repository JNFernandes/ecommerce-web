# src/shared

Code used by more than one feature.

| Folder  | Responsibility                                                                  |
| ------- | ------------------------------------------------------------------------------- |
| `api`   | HTTP client and typed service wrappers; the only code that talks to the network |
| `ui`    | Design-system primitives (see `docs/design-system.md`)                          |
| `lib`   | Pure helpers, the logger and the error-report hook                              |
| `store` | In-memory session store and the small Zustand UI store                          |
| `test`  | Test utilities (MSW server, render helpers, axe helper); test code only         |

- **Allowed imports:** `src/shared/*` only.
- **Forbidden:** `src/features/*`, `src/app`.
