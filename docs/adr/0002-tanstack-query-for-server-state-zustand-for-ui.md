# 0002. TanStack Query for server state, Zustand for UI state

- Status: Accepted
- Date: 2026-11-30

## Context

Most of the app's data belongs to services: products, orders whose status changes asynchronously
through the Kafka saga, notifications and assistant conversations. That data needs caching,
deduplication, cancellation, background refetching and polling. A smaller amount of state is
purely about the interface (whether the assistant panel is open, which toasts are showing), and
some state belongs in forms or in the URL.

## Decision

- **Server state lives only in TanStack Query.** It is never copied into a store or into component
  state. Each feature has exactly one query-key factory. Feature hooks (`use<Feature…>`) own the
  queries and mutations; components only render.
- Query functions call `shared/api`, which owns timeouts, abort, validation and **retries of safe
  reads**. TanStack Query's own retries are therefore off (`retry: false` for queries and
  mutations), so a request is never retried twice over and mutations are never retried.
  `staleTime` defaults to 30 s.
- **Cross-component UI state lives in one small Zustand store** (`src/shared/store/ui.ts`): the
  assistant panel and the toast queue. The session store (ADR 0001) is a separate vanilla Zustand
  store so the token is not reachable from React.
- Form state stays in the form (React Hook Form); routing state (current order, filters, page)
  stays in the URL.

## Consequences

- One source of truth per kind of state; live order status (ADR 0005) is a query concern
  (polling, focus refetch), not a store concern.
- Both libraries are small: the initial bundle is 106.8 kB gzipped against a 200 kB budget at
  bootstrap.
- Reviewers reject code that mirrors query data into Zustand or `useState`.
