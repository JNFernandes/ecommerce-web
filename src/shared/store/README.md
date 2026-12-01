# src/shared/store

The in-memory session store (access token, roles, customer id), the small Zustand UI store and the
in-memory cart (`cart.ts`: lines capped by last known stock, undo of the latest add, emptied when
a session ends or the page reloads; never persisted). Server state never goes here: it lives in
TanStack Query.

**Allowed imports:** `src/shared/lib`.
