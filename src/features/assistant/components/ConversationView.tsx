import type { Ref } from 'react';
import type { ApprovalState, Turn } from '../lib/turn';
import { AssistantMessage, type ApprovalHandlers } from './AssistantMessage';
import { UserMessage } from './UserMessage';

export interface ConversationViewProps {
  readonly turns: readonly Turn[];
  /** Shows the typing indicator in the answer being written. */
  readonly showTyping: boolean;
  /** The approval card of each turn, by turn key. */
  readonly cards?: ReadonlyMap<string, ApprovalState>;
  readonly approvalHandlers?: ApprovalHandlers;
  /** The approval whose outcome line takes focus, and the ref it takes. */
  readonly outcomeApprovalId?: string | null;
  readonly outcomeRef?: Ref<HTMLParagraphElement>;
  /** Next steps of the latest turn's failure. */
  readonly onTryAgain?: () => void;
  readonly onNewConversation?: () => void;
}

/**
 * The conversation's turns in order. A plain list without live semantics: no `role="log"`, which
 * would read every fragment; the page announces each finished answer once (research R7).
 */
export function ConversationView({
  turns,
  showTyping,
  cards,
  approvalHandlers,
  outcomeApprovalId = null,
  outcomeRef,
  onTryAgain,
  onNewConversation,
}: ConversationViewProps) {
  const lastKey = turns.at(-1)?.key;
  return (
    <ol className="flex flex-col gap-6">
      {turns.map((turn) => {
        if (turn.kind === 'user') return <UserMessage key={turn.key} text={turn.text} />;
        const card = cards?.get(turn.key);
        const latest = turn.key === lastKey;
        return (
          <AssistantMessage
            key={turn.key}
            turn={turn}
            typing={showTyping && turn.status === 'streaming'}
            card={card}
            approvalHandlers={approvalHandlers}
            outcomeRef={
              card !== undefined && card.request.approvalId === outcomeApprovalId
                ? outcomeRef
                : undefined
            }
            onTryAgain={latest ? onTryAgain : undefined}
            onNewConversation={latest ? onNewConversation : undefined}
          />
        );
      })}
    </ol>
  );
}
