import type { Ref } from 'react';
import { formatAmount } from '@/shared/lib/money';
import { ApprovalCard, type ApprovalSummaryItem } from '@/shared/ui/ApprovalCard';
import { StatusBadge } from '@/shared/ui/StatusBadge';
import {
  CARD_APPROVE,
  CARD_DECLINE,
  CARD_ORDER,
  CARD_RETRY,
  CARD_STATUS,
  CARD_TITLE,
  CARD_TOTAL,
  CARD_TOTAL_UNKNOWN,
  CARD_UNKNOWN_BODY,
  CARD_UNKNOWN_DECLINE,
  CARD_UNKNOWN_TITLE,
  FAILURE_UNAVAILABLE,
} from '../lib/copy';
import { failureCopy } from '../lib/failure';
import type { ApprovalState, Decision } from '../lib/turn';

export interface CancelOrderApprovalProps {
  readonly state: ApprovalState;
  readonly onDecide: (approvalId: string, decision: Decision) => void;
  readonly onRetry: (approvalId: string) => void;
  readonly onExpire: (approvalId: string) => void;
  /** Given to the card whose outcome takes focus after a decision. */
  readonly outcomeRef?: Ref<HTMLParagraphElement> | undefined;
  /** Clock source for tests. */
  readonly now?: number | undefined;
}

/**
 * The assistant's proposed cancellation as an `ApprovalCard` (research R8): the full order id,
 * its status as a badge and the total without a currency (A-06/A-16). An action this page cannot
 * describe gets a neutral card with only "Don't approve": approving something not shown would
 * break principle III.
 */
export function CancelOrderApproval({
  state,
  onDecide,
  onRetry,
  onExpire,
  outcomeRef,
  now,
}: CancelOrderApprovalProps) {
  const { request } = state;
  const id = request.approvalId;
  const known = request.action === 'cancel_order';
  const summary: ApprovalSummaryItem[] = known
    ? [
        { label: CARD_ORDER, value: <span className="break-all">{request.orderId}</span> },
        { label: CARD_STATUS, value: <StatusBadge status={request.summary.status} /> },
        {
          label: CARD_TOTAL,
          value:
            request.summary.totalAmount === null
              ? CARD_TOTAL_UNKNOWN
              : formatAmount(request.summary.totalAmount),
        },
      ]
    : [];
  const errorText =
    state.error === null ? null : (failureCopy(state.error)?.text ?? FAILURE_UNAVAILABLE);

  return (
    <ApprovalCard
      title={known ? CARD_TITLE : CARD_UNKNOWN_TITLE}
      description={known ? state.note : CARD_UNKNOWN_BODY}
      summary={summary}
      expiresAt={request.expiresAt}
      approveLabel={CARD_APPROVE}
      declineLabel={known ? CARD_DECLINE : CARD_UNKNOWN_DECLINE}
      onApprove={
        known
          ? () => {
              onDecide(id, 'approve');
            }
          : undefined
      }
      onDecline={() => {
        onDecide(id, 'reject');
      }}
      onExpire={() => {
        onExpire(id);
      }}
      phase={state.phase}
      outcome={state.outcome}
      error={
        errorText === null
          ? null
          : {
              text: errorText,
              reference: state.error?.reference,
              retryLabel: CARD_RETRY,
              onRetry: () => {
                onRetry(id);
              },
            }
      }
      outcomeRef={outcomeRef}
      now={now}
    />
  );
}
