import type { Ref } from 'react';
import { AlertIcon, InfoIcon, StopIcon } from '@/shared/ui/icons';
import {
  ASSISTANT_LABEL,
  CHIPS_LABEL,
  INCOMPLETE_MARKER,
  REPLACEMENT_NOTE,
  STOPPED_MARKER,
} from '../lib/copy';
import type { ApprovalState, AssistantTurn, Decision } from '../lib/turn';
import { AssistantFailureAlert } from './AssistantFailureAlert';
import { AssistantText } from './AssistantText';
import { CancelOrderApproval } from './CancelOrderApproval';
import { ToolChip } from './ToolChip';
import { TypingIndicator } from './TypingIndicator';

/** What the approval card in a turn can do. */
export interface ApprovalHandlers {
  readonly onDecide: (approvalId: string, decision: Decision) => void;
  readonly onRetryDecision: (approvalId: string) => void;
  readonly onExpire: (approvalId: string) => void;
}

export interface AssistantMessageProps {
  readonly turn: AssistantTurn;
  /** Shows "Assistant is writing…" (300 ms into an answer with no text yet). */
  readonly typing?: boolean;
  /** The card this turn shows, if any. */
  readonly card?: ApprovalState | undefined;
  readonly approvalHandlers?: ApprovalHandlers | undefined;
  /** Given when this card's outcome takes focus after a decision. */
  readonly outcomeRef?: Ref<HTMLParagraphElement> | undefined;
  /** The failure's next steps; only the latest turn offers them. */
  readonly onTryAgain?: (() => void) | undefined;
  readonly onNewConversation?: (() => void) | undefined;
}

function Marker({ status }: { readonly status: AssistantTurn['status'] }) {
  if (status === 'stopped') {
    return (
      <p className="inline-flex items-center gap-1.5 self-start rounded-full bg-bone px-2.5 py-1 text-sm font-semibold text-ink-soft">
        <StopIcon className="size-4" />
        {STOPPED_MARKER}
      </p>
    );
  }
  if (status === 'incomplete' || status === 'failed') {
    return (
      <p className="inline-flex items-center gap-1.5 self-start rounded-full bg-amber-tint px-2.5 py-1 text-sm font-semibold text-amber-text">
        <AlertIcon className="size-4" />
        {INCOMPLETE_MARKER}
      </p>
    );
  }
  return null;
}

/**
 * The assistant's turn: the visible "Assistant" label, what it looked up, the answer through the
 * allowlist, the replacement note, its status marker, the proposed action's card and the failure.
 * `aria-busy` while the answer is being written, so assistive technology waits for the page's
 * single announcement instead of reading fragments (research R7). `tool_limit`, `tool_loop` and
 * `blocked` answers look like any finished answer.
 */
export function AssistantMessage({
  turn,
  typing = false,
  card,
  approvalHandlers,
  outcomeRef,
  onTryAgain,
  onNewConversation,
}: AssistantMessageProps) {
  return (
    <li aria-busy={turn.status === 'streaming'} className="flex flex-col gap-3">
      <p className="text-sm font-semibold text-ink">{ASSISTANT_LABEL}</p>
      {turn.chips.length > 0 ? (
        <ul aria-label={CHIPS_LABEL} className="flex flex-wrap gap-2">
          {turn.chips.map((chip) => (
            <ToolChip key={chip.callId} label={chip.label} />
          ))}
        </ul>
      ) : null}
      {turn.text === '' ? null : <AssistantText text={turn.text} />}
      {turn.replaced ? (
        <p className="flex items-start gap-2 text-sm text-ink-soft">
          <InfoIcon className="mt-px size-4 shrink-0" />
          {REPLACEMENT_NOTE}
        </p>
      ) : null}
      {typing ? <TypingIndicator /> : null}
      <Marker status={turn.status} />
      {card && approvalHandlers ? (
        <CancelOrderApproval
          state={card}
          onDecide={approvalHandlers.onDecide}
          onRetry={approvalHandlers.onRetryDecision}
          onExpire={approvalHandlers.onExpire}
          outcomeRef={outcomeRef}
        />
      ) : null}
      {turn.failure ? (
        <AssistantFailureAlert
          failure={turn.failure}
          onTryAgain={onTryAgain}
          onNewConversation={onNewConversation}
        />
      ) : null}
    </li>
  );
}
