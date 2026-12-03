import type { ApprovalOutcome } from '@/shared/ui/ApprovalCard';
import {
  OUTCOME_ALREADY_DECIDED,
  OUTCOME_CANCELLED,
  OUTCOME_DECIDED_UNCONFIRMED,
  OUTCOME_FAILED,
  OUTCOME_NOT_APPROVED,
  OUTCOME_NOT_CANCELLABLE,
  OUTCOME_UNKNOWN,
} from './copy';

/**
 * What a decided card shows and whether orders and notifications must be read again (research R9).
 * Nothing about an order is ever guessed: the outcome comes from `approval.resolved`, a `409` /
 * `410` refusal, or a read back of the conversation.
 */
export interface DecisionOutcome {
  readonly outcome: ApprovalOutcome;
  /** The order may have changed: invalidate `ORDERS_QUERY_ROOT` and `NOTIFICATIONS_QUERY_ROOT`. */
  readonly invalidate: boolean;
}

const RESOLVED: Readonly<Record<string, DecisionOutcome>> = {
  cancelled: { outcome: { tone: 'done', text: OUTCOME_CANCELLED }, invalidate: true },
  rejected: { outcome: { tone: 'neutral', text: OUTCOME_NOT_APPROVED }, invalidate: false },
  not_cancellable: {
    outcome: { tone: 'neutral', text: OUTCOME_NOT_CANCELLABLE },
    invalidate: true,
  },
  failed: { outcome: { tone: 'warning', text: OUTCOME_FAILED }, invalidate: true },
};

const UNKNOWN_RESOLVED: DecisionOutcome = {
  outcome: { tone: 'warning', text: OUTCOME_UNKNOWN },
  invalidate: true,
};

/** The outcome of `approval.resolved`; an undocumented value says to check the Orders page. */
export function outcomeForResolved(outcome: string): DecisionOutcome {
  return Object.hasOwn(RESOLVED, outcome)
    ? (RESOLVED[outcome] ?? UNKNOWN_RESOLVED)
    : UNKNOWN_RESOLVED;
}

const EXPIRED: DecisionOutcome = {
  outcome: { tone: 'neutral', text: OUTCOME_NOT_APPROVED },
  invalidate: false,
};

/**
 * The outcome a refused decision already tells: `410` (expired on the service) or `409
 * APPROVAL_ALREADY_DECIDED`. Any other refusal changed nothing and returns `null` (the card offers
 * Retry instead).
 */
export function outcomeForRefusal(refusal: {
  readonly status: number;
  readonly code: string;
}): DecisionOutcome | null {
  if (refusal.status === 410) return EXPIRED;
  if (refusal.status === 409 && refusal.code === 'APPROVAL_ALREADY_DECIDED') {
    return { outcome: { tone: 'neutral', text: OUTCOME_ALREADY_DECIDED }, invalidate: true };
  }
  return null;
}

/** The card's own countdown reached zero: nothing was sent, nothing changed. */
export function outcomeForExpiry(): DecisionOutcome {
  return EXPIRED;
}

/** The read back shows the approval is no longer pending, but not how it ended. */
export function outcomeForUnknownAfterReconcile(): DecisionOutcome {
  return { outcome: { tone: 'warning', text: OUTCOME_DECIDED_UNCONFIRMED }, invalidate: true };
}
