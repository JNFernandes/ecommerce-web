# Architecture decision records

Decisions that shape ecommerce-web, in the Context / Decision / Consequences format. ADRs are
numbered sequentially with a four-digit prefix and are never renumbered. A superseded ADR is kept
and marked as superseded by the newer one.

| ADR                                                            | Title                                                 | Status                                              |
| -------------------------------------------------------------- | ----------------------------------------------------- | --------------------------------------------------- |
| [0001](0001-access-token-in-memory-and-session-handling.md)    | Access token in memory and session handling           | Accepted                                            |
| [0002](0002-tanstack-query-for-server-state-zustand-for-ui.md) | TanStack Query for server state, Zustand for UI state | Accepted                                            |
| [0003](0003-design-tokens-and-tailwind.md)                     | Design tokens and Tailwind                            | Accepted                                            |
| 0004                                                           | Approval UX for assistant actions                     | Reserved: written with the assistant approval story |
| [0005](0005-polling-for-live-order-status.md)                  | Polling for live order status                         | Accepted                                            |
| [0006](0006-session-only-new-notifications.md)                 | Session-only "new" notifications                      | Accepted                                            |

## Template

```markdown
# NNNN. Title

- Status: Proposed | Accepted | Superseded by NNNN
- Date: YYYY-MM-DD

## Context

## Decision

## Consequences
```
