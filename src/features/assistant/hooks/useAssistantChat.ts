import { useQueryClient } from '@tanstack/react-query';
import { useCallback, useEffect, useMemo, useReducer, useRef, type RefObject } from 'react';
import { ApiError } from '@/shared/api/errors';
import {
  createConversation,
  decideApproval,
  sendMessage,
  type ConversationDetail,
} from '@/shared/api/services/assistant';
import { NOTIFICATIONS_QUERY_ROOT } from '@/shared/api/services/notifications';
import { ORDERS_QUERY_ROOT } from '@/shared/api/services/orders';
import { logger } from '@/shared/lib/logger';
import { useDelayedFlag } from '@/shared/lib/useDelayedFlag';
import { useAssistantStore } from '@/shared/store/assistant';
import { assistantKeys } from '../assistantKeys';
import {
  ANSWER_STOPPED,
  COMPOSER_MAX_LENGTH,
  CONNECTION_LOST,
  DECISION_NOT_SENT,
  REPLACEMENT_NOTE,
} from '../lib/copy';
import { failureFromError, type AssistantFailure } from '../lib/failure';
import {
  outcomeForExpiry,
  outcomeForRefusal,
  outcomeForResolved,
  outcomeForUnknownAfterReconcile,
  type DecisionOutcome,
} from '../lib/outcome';
import {
  applyEvent,
  checkApproval,
  closeApproval,
  failApproval,
  finishTurn,
  historyToTurns,
  isApprovalOpen,
  openTurn,
  placeApprovals,
  reopenApproval,
  sendApproval,
  startAssistantTurn,
  startUserTurn,
  type ApprovalState,
  type AssistantTurn,
  type Decision,
  type Turn,
  type TurnEnding,
} from '../lib/turn';
import { conversationQuery, useConversation } from './useConversation';

/** What `send` did with the text: the composer clears it only when it was `sent`. */
export type SendResult = 'sent' | 'blocked' | 'refused';

/** Text put back in the composer (after a connection loss with no reply); `key` remounts it. */
export interface ComposerSeed {
  readonly key: number;
  readonly text: string;
}

/**
 * The assistant page's view model (specs/006-assistant-approval contracts/assistant-module.md
 * "useAssistantChat").
 */
export interface AssistantChat {
  readonly view: 'loading' | 'notFound' | 'readError' | 'empty' | 'conversation';
  /** The platform's request id of the failed read, shown with the read error (FR-020). */
  readonly readErrorRequestId: string | undefined;
  /** The conversation's turns in order: what was read back, then what streamed since. */
  readonly turns: readonly Turn[];
  /** The approval card shown in each turn, by turn key. */
  readonly cards: ReadonlyMap<string, ApprovalState>;
  /** An answer (or a decision's follow-up) is being written. */
  readonly streaming: boolean;
  /** The typing indicator: 300 ms into an answer that has no text yet. */
  readonly showTyping: boolean;
  /** A card is `waiting`, `sending` or `checking`: typed messages are not sent (R10). */
  readonly approvalOpen: boolean;
  /** The composer points to the card instead of sending. */
  readonly composerNote: 'useCard' | null;
  /** A refusal before any answer, shown above the composer. */
  readonly pendingFailure: AssistantFailure | null;
  /** The polite status region's text: set once per finished turn, never from tokens. */
  readonly announcement: string;
  readonly composerSeed: ComposerSeed | null;
  send: (text: string) => Promise<SendResult>;
  /** Stops the answer being written, keeping what arrived; nothing once it finished. */
  stop: () => void;
  /** Only the card's buttons call this; at most one decision per approval. */
  decide: (approvalId: string, decision: Decision) => void;
  retryDecision: (approvalId: string) => void;
  /** The card's countdown reached zero: closes it, sends nothing. */
  expire: (approvalId: string) => void;
  /** The next step of the latest failure (research R11). */
  tryAgain: () => void;
  /** Starts over; the page asks first while an answer is being written. */
  newConversation: () => void;
  /** Reads the conversation again after a read error. */
  reloadConversation: () => void;
  /** The approval whose outcome line receives `outcomeRef`. */
  readonly outcomeApprovalId: string | null;
  readonly outcomeRef: RefObject<HTMLParagraphElement | null>;
  /** The composer's field: focused when a reply finishes (FR-008). */
  readonly composerRef: RefObject<HTMLTextAreaElement | null>;
}

interface ChatState {
  /** Turns streamed since the conversation was last read (`liveBase`). */
  readonly live: readonly Turn[];
  /** The read (`dataUpdateCount`) the live turns follow; a newer read replaces them. */
  readonly liveBase: number;
  readonly approvals: Readonly<Record<string, ApprovalState>>;
  readonly announcement: string;
  /** Set on the next frame, after the region was cleared, so it is read even when repeated. */
  readonly pendingAnnouncement: string | null;
  /** Counts message replies that ended; the composer takes focus each time it grows. */
  readonly repliesEnded: number;
  /** Counts decided outcomes; the outcome line takes focus each time it grows. */
  readonly outcomesShown: number;
  readonly outcomeApprovalId: string | null;
  readonly pendingFailure: AssistantFailure | null;
  readonly composerNote: 'useCard' | null;
  readonly composerSeed: ComposerSeed | null;
}

type ChatAction =
  | { readonly type: 'start'; readonly turns: readonly Turn[]; readonly base: number }
  | {
      readonly type: 'apply';
      readonly key: string;
      readonly update: (t: AssistantTurn) => AssistantTurn;
    }
  | { readonly type: 'drop'; readonly keys: readonly string[] }
  | { readonly type: 'rebase'; readonly base: number }
  | { readonly type: 'synced'; readonly base: number }
  | { readonly type: 'announce' }
  | {
      readonly type: 'approval';
      readonly current: ApprovalState;
      readonly update: (s: ApprovalState) => ApprovalState;
      readonly focus?: boolean;
    }
  | { readonly type: 'failure'; readonly failure: AssistantFailure | null }
  | { readonly type: 'note'; readonly note: 'useCard' | null }
  | { readonly type: 'seed'; readonly text: string }
  | { readonly type: 'reset' };

const INITIAL: ChatState = {
  live: [],
  liveBase: 0,
  approvals: {},
  announcement: '',
  pendingAnnouncement: null,
  repliesEnded: 0,
  outcomesShown: 0,
  outcomeApprovalId: null,
  pendingFailure: null,
  composerNote: null,
  composerSeed: null,
};

/** What the status region says when a turn leaves `streaming` (research R7). */
function announcementFor(turn: AssistantTurn): string {
  switch (turn.status) {
    case 'stopped':
      return ANSWER_STOPPED;
    case 'incomplete':
      return CONNECTION_LOST;
    default:
      return turn.replaced ? `${turn.text} ${REPLACEMENT_NOTE}` : turn.text;
  }
}

function reduce(state: ChatState, action: ChatAction): ChatState {
  switch (action.type) {
    case 'start':
      // Live turns of an older read were already replaced by the newer one.
      return state.liveBase === action.base
        ? { ...state, live: [...state.live, ...action.turns] }
        : { ...state, live: action.turns, liveBase: action.base };
    case 'drop':
      return { ...state, live: state.live.filter((t) => !action.keys.includes(t.key)) };
    case 'rebase':
      return { ...state, liveBase: action.base };
    case 'synced':
      return { ...state, live: [], liveBase: action.base };
    case 'announce':
      return state.pendingAnnouncement === null
        ? state
        : { ...state, announcement: state.pendingAnnouncement, pendingAnnouncement: null };
    case 'apply': {
      const index = state.live.findIndex((t) => t.key === action.key);
      const turn = state.live[index];
      if (turn?.kind !== 'assistant') return state;
      const next = action.update(turn);
      if (next === turn) return state;
      const live = state.live.with(index, next);
      if (turn.status !== 'streaming' || next.status === 'streaming') return { ...state, live };
      return {
        ...state,
        live,
        announcement: '',
        pendingAnnouncement: announcementFor(next),
        repliesEnded: next.source === 'message' ? state.repliesEnded + 1 : state.repliesEnded,
      };
    }
    case 'approval': {
      const id = action.current.request.approvalId;
      const before = state.approvals[id] ?? action.current;
      const next = action.update(before);
      if (next === state.approvals[id]) return state;
      const approvals = { ...state.approvals, [id]: next };
      return action.focus
        ? {
            ...state,
            approvals,
            outcomesShown: state.outcomesShown + 1,
            outcomeApprovalId: id,
          }
        : { ...state, approvals };
    }
    case 'failure':
      return { ...state, pendingFailure: action.failure };
    case 'note':
      return { ...state, composerNote: action.note };
    case 'seed':
      return {
        ...state,
        composerSeed: { key: (state.composerSeed?.key ?? 0) + 1, text: action.text },
      };
    case 'reset':
      return { ...INITIAL, composerSeed: state.composerSeed };
  }
}

const NO_TURNS: readonly Turn[] = [];

function isStreaming(turn: Turn): turn is AssistantTurn {
  return turn.kind === 'assistant' && turn.status === 'streaming';
}

function isAborted(error: unknown): boolean {
  return error instanceof ApiError && error.code === 'ABORTED';
}

function logFailure(message: string, error: unknown): void {
  if (error instanceof ApiError) {
    logger.warn(message, { status: error.status, code: error.code });
  } else {
    logger.warn(message, { status: 0, code: 'UNKNOWN' });
  }
}

/** True when the stored conversation has an assistant reply after the message `text`. */
function hasReplyTo(detail: ConversationDetail, text: string): boolean {
  const index = detail.messages.findLastIndex((m) => m.role === 'user' && m.content === text);
  return index !== -1 && detail.messages.slice(index + 1).some((m) => m.role === 'assistant');
}

interface CurrentStream {
  readonly controller: AbortController;
  /** The live assistant turn the stream feeds. */
  readonly key: string;
  /** Set for a decision stream: the approval it decides. */
  readonly approval: ApprovalState | null;
  /** `approval.resolved` arrived for it. */
  resolved: boolean;
}

/**
 * Owns the conversation id (in the memory store), the current stream and its `AbortController`
 * (aborted on Stop, New conversation and unmount), the live turns, the approval cards and the
 * decision latch. The view is the conversation read back plus the turns streamed since; a resync
 * reads it again and the newer read replaces the live turns in one step (research R3).
 *
 * Messages and decisions are never retried automatically. A decision is taken once per approval
 * (a synchronous latch before any await); its outcome comes only from `approval.resolved`, a
 * `409` / `410`, or a read back when the result is uncertain (R9). A cancelled or unconfirmed
 * result invalidates orders and notifications; nothing is optimistic. Logs carry only
 * `{ status, code }` or `{ kind }`, never text or ids.
 */
export function useAssistantChat(): AssistantChat {
  const queryClient = useQueryClient();
  const conversationId = useAssistantStore((s) => s.conversationId);
  const conversation = useConversation(conversationId);
  const [state, dispatch] = useReducer(reduce, INITIAL);
  const composerRef = useRef<HTMLTextAreaElement | null>(null);
  const outcomeRef = useRef<HTMLParagraphElement | null>(null);
  const streamRef = useRef<CurrentStream | null>(null);
  const latch = useRef(new Set<string>());
  const lastText = useRef<string | null>(null);
  const keySeq = useRef(0);

  const nextKey = useCallback((prefix: string) => {
    keySeq.current += 1;
    return `${prefix}-${String(keySeq.current)}`;
  }, []);

  /** The read the live turns follow: the conversation's `dataUpdateCount`, 0 with none open. */
  const readCount = useCallback((): number => {
    const id = useAssistantStore.getState().conversationId;
    if (id === null) return 0;
    return queryClient.getQueryState(assistantKeys.conversation(id))?.dataUpdateCount ?? 0;
  }, [queryClient]);

  // The region is cleared, then set on the next frame (research R7).
  useEffect(() => {
    if (state.pendingAnnouncement === null) return undefined;
    const frame = requestAnimationFrame(() => {
      dispatch({ type: 'announce' });
    });
    return () => {
      cancelAnimationFrame(frame);
    };
  }, [state.pendingAnnouncement]);

  useEffect(() => {
    if (state.repliesEnded > 0) composerRef.current?.focus();
  }, [state.repliesEnded]);

  // After a decision the outcome line takes focus; a later answer does not take it back (FR-022).
  useEffect(() => {
    if (state.outcomesShown > 0) outcomeRef.current?.focus();
  }, [state.outcomesShown]);

  useEffect(
    () => () => {
      streamRef.current?.controller.abort();
      streamRef.current = null;
    },
    [],
  );

  const detail = conversationId === null ? undefined : conversation.data;
  // Re-read on every render: the query result changes whenever a read lands.
  const dataCount = readCount();
  const history = useMemo(
    () =>
      detail
        ? historyToTurns(detail, () => {
            logger.warn('assistant message skipped', { role: 'unknown' });
          })
        : [],
    [detail],
  );
  const live = state.liveBase === dataCount ? state.live : NO_TURNS;
  const turns = useMemo(() => [...history, ...live], [history, live]);
  const cards = useMemo(() => placeApprovals(turns, state.approvals), [turns, state.approvals]);
  const approvalOpen = [...cards.values()].some(isApprovalOpen);

  const invalidate = useCallback(() => {
    void queryClient.invalidateQueries({ queryKey: ORDERS_QUERY_ROOT });
    void queryClient.invalidateQueries({ queryKey: NOTIFICATIONS_QUERY_ROOT });
  }, [queryClient]);

  const updateApproval = useCallback(
    (current: ApprovalState, update: (s: ApprovalState) => ApprovalState, focus = false) => {
      dispatch({ type: 'approval', current, update, focus });
    },
    [],
  );

  const closeWith = useCallback(
    (current: ApprovalState, result: DecisionOutcome, focus: boolean) => {
      updateApproval(current, (s) => closeApproval(s, result.outcome), focus);
      if (result.invalidate) invalidate();
    },
    [invalidate, updateApproval],
  );

  /**
   * Reads the conversation again; once the newer read is in, it replaces the live turns. Returns
   * the read, or `null` when it failed.
   */
  const resync = useCallback(async (): Promise<ConversationDetail | null> => {
    const id = useAssistantStore.getState().conversationId;
    if (id === null) return null;
    try {
      const read = await queryClient.query({ ...conversationQuery(id), staleTime: 0 });
      dispatch({ type: 'synced', base: readCount() });
      return read;
    } catch (error: unknown) {
      logFailure('assistant conversation read failed', error);
      return null;
    }
  }, [queryClient, readCount]);

  /** The decision's result is uncertain: read back whether it landed (R9 step 5). */
  const reconcile = useCallback(
    async (current: ApprovalState) => {
      const id = current.request.approvalId;
      updateApproval(current, checkApproval);
      const read = await resync();
      if (read === null) {
        updateApproval(current, (s) => failApproval(s, { kind: 'connectionLost' }, 'reread'));
      } else if (read.pendingApproval?.approvalId === id) {
        latch.current.delete(id);
        updateApproval(current, (s) => reopenApproval(s, DECISION_NOT_SENT));
      } else {
        closeWith(current, outcomeForUnknownAfterReconcile(), true);
      }
    },
    [closeWith, resync, updateApproval],
  );

  const runDecision = useCallback(
    (current: ApprovalState, decision: Decision) => {
      const id = useAssistantStore.getState().conversationId;
      if (id === null) return;
      const approvalId = current.request.approvalId;
      const controller = new AbortController();
      const key = nextKey('assistant');
      const stream: CurrentStream = { controller, key, approval: current, resolved: false };
      streamRef.current = stream;
      updateApproval(current, (s) => sendApproval(s, decision));
      dispatch({ type: 'start', turns: [startAssistantTurn(key, 'decision')], base: readCount() });

      const end = (ending: TurnEnding) => {
        dispatch({ type: 'apply', key, update: (t) => finishTurn(t, ending) });
      };
      let opened = false;
      decideApproval(id, approvalId, decision, {
        signal: controller.signal,
        onOpen: ({ requestId }) => {
          opened = true;
          dispatch({ type: 'apply', key, update: (t) => openTurn(t, requestId) });
        },
        onEvent: (event) => {
          if (event.type === 'approval.resolved' && event.data.approvalId === approvalId) {
            stream.resolved = true;
            closeWith(current, outcomeForResolved(event.data.outcome), true);
          }
          dispatch({ type: 'apply', key, update: (t) => applyEvent(t, event) });
        },
      })
        .then(() => {
          end('incomplete');
          if (!stream.resolved) void reconcile(current);
        })
        .catch((error: unknown) => {
          if (isAborted(error)) return; // Stop reconciles; unmount and New conversation drop it.
          logFailure('assistant decision failed', error);
          if (opened) {
            end('incomplete');
            if (!stream.resolved) void reconcile(current);
            return;
          }
          dispatch({ type: 'drop', keys: [key] });
          const known = error instanceof ApiError ? outcomeForRefusal(error) : null;
          if (known) {
            closeWith(current, known, true);
            return;
          }
          const failure = failureFromError(error);
          if (failure.kind === 'connectionLost') {
            // The request may have left: read back instead of guessing.
            void reconcile(current);
            return;
          }
          if (failure.kind === 'sessionExpired') return; // The central handler signs out.
          latch.current.delete(approvalId);
          updateApproval(current, (s) => failApproval(s, failure, 'decide'));
        })
        .finally(() => {
          if (streamRef.current === stream) streamRef.current = null;
        });
    },
    [closeWith, nextKey, readCount, reconcile, updateApproval],
  );

  const decide = useCallback(
    (approvalId: string, decision: Decision) => {
      if (latch.current.has(approvalId) || streamRef.current !== null) return;
      const current = [...cards.values()].find((c) => c.request.approvalId === approvalId);
      if (current?.phase !== 'waiting') return;
      latch.current.add(approvalId);
      runDecision(current, decision);
    },
    [cards, runDecision],
  );

  const retryDecision = useCallback(
    (approvalId: string) => {
      const current = [...cards.values()].find((c) => c.request.approvalId === approvalId);
      if (current?.phase !== 'failed' || streamRef.current !== null) return;
      if (current.retry === 'reread') {
        void reconcile(current);
        return;
      }
      if (current.pendingDecision === null || latch.current.has(approvalId)) return;
      latch.current.add(approvalId);
      runDecision(current, current.pendingDecision);
    },
    [cards, reconcile, runDecision],
  );

  const expire = useCallback(
    (approvalId: string) => {
      const current = [...cards.values()].find((c) => c.request.approvalId === approvalId);
      if (current?.phase !== 'waiting') return;
      closeWith(current, outcomeForExpiry(), false);
    },
    [cards, closeWith],
  );

  const send = useCallback(
    async (text: string): Promise<SendResult> => {
      const content = text.trim();
      if (content === '' || content.length > COMPOSER_MAX_LENGTH) return 'blocked';
      if (approvalOpen) {
        dispatch({ type: 'note', note: 'useCard' });
        return 'blocked';
      }
      if (streamRef.current !== null) return 'blocked';

      lastText.current = content;
      dispatch({ type: 'failure', failure: null });
      dispatch({ type: 'note', note: null });
      const controller = new AbortController();
      const userKey = nextKey('user');
      const assistantKey = nextKey('assistant');
      const stream: CurrentStream = {
        controller,
        key: assistantKey,
        approval: null,
        resolved: false,
      };
      streamRef.current = stream;
      dispatch({
        type: 'start',
        turns: [startUserTurn(userKey, content), startAssistantTurn(assistantKey, 'message')],
        base: readCount(),
      });

      const end = (ending: TurnEnding) => {
        dispatch({ type: 'apply', key: assistantKey, update: (t) => finishTurn(t, ending) });
      };

      let opened = false;
      return new Promise<SendResult>((resolve) => {
        const run = async () => {
          let id = useAssistantStore.getState().conversationId;
          if (id === null) {
            const created = await createConversation({ signal: controller.signal });
            id = created.id;
            // What the service holds right now: nothing to read back, so nothing duplicates.
            queryClient.setQueryData<ConversationDetail>(assistantKeys.conversation(id), {
              ...created,
              messages: [],
              pendingApproval: null,
            });
            useAssistantStore.getState().openConversation(id);
            dispatch({ type: 'rebase', base: readCount() });
          }
          await sendMessage(id, content, {
            signal: controller.signal,
            onOpen: ({ requestId }) => {
              opened = true;
              dispatch({
                type: 'apply',
                key: assistantKey,
                update: (t) => openTurn(t, requestId),
              });
              resolve('sent');
            },
            onEvent: (event) => {
              dispatch({ type: 'apply', key: assistantKey, update: (t) => applyEvent(t, event) });
            },
          });
          // Closed with neither `message.end` nor `error`: the answer is cut (no-op once ended).
          end('incomplete');
        };
        run()
          .catch((error: unknown) => {
            if (opened) {
              end('incomplete');
              if (!isAborted(error)) logFailure('assistant message failed', error);
              return;
            }
            // Refused before the stream: nothing was answered, the composer keeps the text.
            dispatch({ type: 'drop', keys: [userKey, assistantKey] });
            resolve('refused');
            if (isAborted(error)) return;
            logFailure('assistant message failed', error);
            const failure = failureFromError(error);
            if (failure.kind === 'sessionExpired') return; // The central handler signs out.
            if (failure.kind === 'approvalPending') {
              // A card this page does not know yet (another tab): bring it in.
              dispatch({ type: 'note', note: 'useCard' });
              void resync();
              return;
            }
            logger.warn('assistant failure shown', { kind: failure.kind });
            dispatch({ type: 'failure', failure });
          })
          .finally(() => {
            if (streamRef.current === stream) streamRef.current = null;
          });
      });
    },
    [approvalOpen, nextKey, queryClient, readCount, resync],
  );

  const stop = useCallback(() => {
    const current = streamRef.current;
    if (current === null) return;
    dispatch({ type: 'apply', key: current.key, update: (t) => finishTurn(t, 'stopped') });
    current.controller.abort();
    streamRef.current = null;
    // Stopped before the outcome arrived: the decision may have landed (R9).
    if (current.approval !== null && !current.resolved) void reconcile(current.approval);
  }, [reconcile]);

  const newConversation = useCallback(() => {
    streamRef.current?.controller.abort();
    streamRef.current = null;
    latch.current.clear();
    lastText.current = null;
    useAssistantStore.getState().closeConversation();
    dispatch({ type: 'reset' });
    composerRef.current?.focus();
  }, []);

  const reloadConversation = useCallback(() => {
    void conversation.refetch();
  }, [conversation]);

  const lastFailure =
    state.pendingFailure ??
    turns.findLast((t): t is AssistantTurn => t.kind === 'assistant')?.failure ??
    null;

  const tryAgain = useCallback(() => {
    if (lastFailure === null) return;
    const text = lastText.current;
    switch (lastFailure.kind) {
      case 'full':
        newConversation();
        return;
      case 'connectionLost':
        // The service may have stored the answer: read back first (R11).
        dispatch({ type: 'failure', failure: null });
        void resync().then((read) => {
          if (read !== null && text !== null && !hasReplyTo(read, text)) {
            dispatch({ type: 'seed', text });
          }
        });
        return;
      case 'unavailable':
      case 'busy':
        // The customer chose to send it again: not an automatic retry.
        if (text !== null) void send(text);
        return;
      default:
        return;
    }
  }, [lastFailure, newConversation, resync, send]);

  const streamingTurn = live.find(isStreaming);
  const showTyping = useDelayedFlag(streamingTurn !== undefined && streamingTurn.text === '');

  let view: AssistantChat['view'];
  if (state.pendingFailure?.kind === 'notFound') view = 'notFound';
  else if (conversationId !== null && detail === undefined) {
    if (conversation.error === null) view = 'loading';
    else
      view =
        conversation.error instanceof ApiError && conversation.error.status === 404
          ? 'notFound'
          : 'readError';
  } else view = turns.length === 0 ? 'empty' : 'conversation';

  const readErrorRequestId =
    view === 'readError' && conversation.error instanceof ApiError
      ? conversation.error.requestId
      : undefined;

  return {
    view,
    readErrorRequestId,
    turns,
    cards,
    streaming: streamingTurn !== undefined,
    showTyping,
    approvalOpen,
    composerNote: approvalOpen ? state.composerNote : null,
    pendingFailure: state.pendingFailure,
    announcement: state.announcement,
    composerSeed: state.composerSeed,
    send,
    stop,
    decide,
    retryDecision,
    expire,
    tryAgain,
    newConversation,
    reloadConversation,
    outcomeApprovalId: state.outcomeApprovalId,
    outcomeRef,
    composerRef,
  };
}
