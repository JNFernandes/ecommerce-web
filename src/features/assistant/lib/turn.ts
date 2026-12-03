import type {
  ApprovalRequired,
  AssistantEvent,
  ConversationDetail,
} from '@/shared/api/services/assistant';
import type { ApprovalOutcome, ApprovalPhase } from '@/shared/ui/ApprovalCard';
import { failureFromEvent, type AssistantFailure } from './failure';
import { toolLabel, type ToolLabel } from './tools';

/**
 * Turns of a conversation as the page shows them (specs/006-assistant-approval data-model.md
 * "LiveTurn" and "ApprovalState"), and the pure functions that fold a stream's events into the
 * assistant's turn (research R5) and move an approval card through its phases (R9). No React and
 * no I/O: the hook owns the streams and calls these functions.
 */

export interface UserTurn {
  readonly kind: 'user';
  readonly key: string;
  readonly text: string;
}

export type TurnStatus = 'streaming' | 'finished' | 'stopped' | 'incomplete' | 'failed';

export interface ToolChip {
  readonly callId: string;
  readonly label: ToolLabel;
}

export interface AssistantTurn {
  readonly kind: 'assistant';
  readonly key: string;
  /** What started the stream: a posted message or an approval decision (`history` when read back). */
  readonly source: 'message' | 'decision' | 'history';
  readonly messageId: string | null;
  /** The stream's `X-Request-Id`: the reference of a failure. */
  readonly requestId: string | null;
  /** The text shown so far; a replacement overwrites it, the original is never kept. */
  readonly text: string;
  readonly replaced: boolean;
  readonly chips: readonly ToolChip[];
  /** The action this answer proposed (`approval.required`, or `pendingApproval` read back). */
  readonly approval: ApprovalRequired | null;
  readonly status: TurnStatus;
  /** `message.end`'s reason, kept as sent; every value is a finished answer. */
  readonly finishReason: string | null;
  /** Why the answer failed (`failed`) or was cut (`incomplete`). */
  readonly failure: AssistantFailure | null;
}

export type Turn = UserTurn | AssistantTurn;

/** How a stream ended without `message.end`: the customer stopped it, or it was cut. */
export type TurnEnding = 'stopped' | 'incomplete';

export function startUserTurn(key: string, text: string): UserTurn {
  return { kind: 'user', key, text };
}

export function startAssistantTurn(key: string, source: AssistantTurn['source']): AssistantTurn {
  return {
    kind: 'assistant',
    key,
    source,
    messageId: null,
    requestId: null,
    text: '',
    replaced: false,
    chips: [],
    approval: null,
    status: 'streaming',
    finishReason: null,
    failure: null,
  };
}

/** Records the stream's request id once it opened (the reference of a later failure). */
export function openTurn(turn: AssistantTurn, requestId: string | undefined): AssistantTurn {
  return { ...turn, requestId: requestId ?? null };
}

/**
 * The turn after `event`. Only a streaming turn changes: events after the end, a stop or a cut
 * return the same turn. A `tool.call` adds one chip per `callId` (its label, never its name or
 * arguments); a `tool.result` shows nothing. `message.replaced` overwrites the text and ignores
 * any token after it, so the original exists nowhere (FR-023). `error` fails the turn and keeps
 * its partial text. `approval.resolved` is handled by the card state, not here.
 */
export function applyEvent(turn: AssistantTurn, event: AssistantEvent): AssistantTurn {
  if (turn.status !== 'streaming') return turn;
  switch (event.type) {
    case 'message.start':
      return { ...turn, messageId: event.data.messageId };
    case 'token':
      return turn.replaced ? turn : { ...turn, text: turn.text + event.data.text };
    case 'tool.call':
      if (turn.chips.some((chip) => chip.callId === event.data.callId)) return turn;
      return {
        ...turn,
        chips: [...turn.chips, { callId: event.data.callId, label: toolLabel(event.data.name) }],
      };
    case 'message.replaced':
      return { ...turn, text: event.data.text, replaced: true };
    case 'approval.required':
      return { ...turn, approval: event.data };
    case 'message.end':
      return { ...turn, status: 'finished', finishReason: event.data.finishReason };
    case 'error':
      return {
        ...turn,
        status: 'failed',
        failure: failureFromEvent(event.data, turn.requestId ?? undefined),
      };
    default:
      return turn;
  }
}

/**
 * Ends a streaming turn that got no `message.end`, keeping its text; a cut answer gets the
 * "Connection lost" failure. A turn that already ended stays as it is.
 */
export function finishTurn(turn: AssistantTurn, ending: TurnEnding): AssistantTurn {
  if (turn.status !== 'streaming') return turn;
  if (ending === 'stopped') return { ...turn, status: 'stopped' };
  return {
    ...turn,
    status: 'incomplete',
    failure: {
      kind: 'connectionLost',
      ...(turn.requestId === null ? {} : { reference: turn.requestId }),
    },
  };
}

/**
 * The stored conversation as finished turns, oldest first. An assistant message replaced by the
 * gatekeeper shows the replacement note; an assistant message with no text (the service stores
 * one for a proposed action) and a message with an unknown role are skipped (`onUnknown` lets the
 * caller log the latter without its content). A pending approval attaches to the last turn when it
 * is the assistant's, or else to a new empty assistant turn, so it never lands above a later
 * question.
 */
export function historyToTurns(
  detail: Pick<ConversationDetail, 'messages' | 'pendingApproval'>,
  onUnknown: () => void = () => undefined,
): Turn[] {
  const turns: Turn[] = [];
  for (const message of detail.messages) {
    if (message.role === 'user') {
      turns.push(startUserTurn(`history-${message.id}`, message.content));
    } else if (message.role === 'assistant') {
      if (message.content.trim() === '') continue;
      turns.push({
        ...startAssistantTurn(`history-${message.id}`, 'history'),
        messageId: message.id,
        text: message.content,
        replaced: message.finishReason === 'replaced',
        status: 'finished',
        finishReason: message.finishReason,
      });
    } else {
      onUnknown();
    }
  }
  const pending = detail.pendingApproval;
  if (pending !== null) {
    const last = turns.at(-1);
    if (last?.kind === 'assistant') {
      turns[turns.length - 1] = { ...last, approval: pending };
    } else {
      turns.push({
        ...startAssistantTurn(`history-approval-${pending.approvalId}`, 'history'),
        status: 'finished',
        approval: pending,
      });
    }
  }
  return turns;
}

// Approval cards (data-model.md "ApprovalState")

export type Decision = 'approve' | 'reject';

export interface ApprovalState {
  readonly request: ApprovalRequired;
  /** The message that proposed it: the card stays there after a read back drops the request. */
  readonly anchor: string | null;
  readonly phase: ApprovalPhase;
  readonly outcome: ApprovalOutcome | null;
  /** Why the card is `failed`. */
  readonly error: AssistantFailure | null;
  /** What Retry sends again. */
  readonly pendingDecision: Decision | null;
  /** After a read back showed the decision did not land. */
  readonly note: string | null;
  /** In `failed`: send the decision again, or only read the conversation again. */
  readonly retry: 'decide' | 'reread';
}

/** A card that waits for the customer. */
export function waitingApproval(request: ApprovalRequired, anchor: string | null): ApprovalState {
  return {
    request,
    anchor,
    phase: 'waiting',
    outcome: null,
    error: null,
    pendingDecision: null,
    note: null,
    retry: 'decide',
  };
}

/** True while the card blocks typed messages (R10): `waiting`, `sending` or `checking`. */
export function isApprovalOpen(state: ApprovalState): boolean {
  return state.phase === 'waiting' || state.phase === 'sending' || state.phase === 'checking';
}

/** `waiting → sending` (or `failed → sending` on Retry). */
export function sendApproval(state: ApprovalState, decision: Decision): ApprovalState {
  if (state.phase !== 'waiting' && state.phase !== 'failed') return state;
  return { ...state, phase: 'sending', pendingDecision: decision, error: null, note: null };
}

/** `sending → checking`: the result is uncertain and is read back. */
export function checkApproval(state: ApprovalState): ApprovalState {
  if (state.phase === 'closed') return state;
  return { ...state, phase: 'checking', error: null };
}

/** `sending | checking → failed`; Retry sends the decision again or reads again. */
export function failApproval(
  state: ApprovalState,
  error: AssistantFailure,
  retry: ApprovalState['retry'],
): ApprovalState {
  if (state.phase === 'closed') return state;
  return { ...state, phase: 'failed', error, retry };
}

/** `→ closed` with `outcome`; a closed card never opens again. */
export function closeApproval(state: ApprovalState, outcome: ApprovalOutcome): ApprovalState {
  if (state.phase === 'closed') return state;
  return { ...state, phase: 'closed', outcome, error: null, note: null };
}

/** `checking → waiting`: the read back shows the decision did not land. */
export function reopenApproval(state: ApprovalState, note: string): ApprovalState {
  if (state.phase !== 'checking') return state;
  return { ...state, phase: 'waiting', note, pendingDecision: null, error: null };
}

/**
 * Which turn shows which card. A turn carrying a request shows its card (the decided state from
 * `approvals`, or `waiting`). A decided card whose request was dropped by a read back stays under
 * the message that proposed it, or else the last assistant turn.
 */
export function placeApprovals(
  turns: readonly Turn[],
  approvals: Readonly<Record<string, ApprovalState>>,
): Map<string, ApprovalState> {
  const placed = new Map<string, ApprovalState>();
  const shown = new Set<string>();
  for (const turn of turns) {
    if (turn.kind !== 'assistant' || turn.approval === null) continue;
    const id = turn.approval.approvalId;
    placed.set(turn.key, approvals[id] ?? waitingApproval(turn.approval, turn.messageId));
    shown.add(id);
  }
  for (const state of Object.values(approvals)) {
    if (shown.has(state.request.approvalId)) continue;
    const target =
      turns.find(
        (turn) =>
          turn.kind === 'assistant' && state.anchor !== null && turn.messageId === state.anchor,
      ) ?? turns.findLast((turn) => turn.kind === 'assistant' && !placed.has(turn.key));
    if (target && !placed.has(target.key)) {
      placed.set(target.key, state);
      shown.add(state.request.approvalId);
    }
  }
  return placed;
}
