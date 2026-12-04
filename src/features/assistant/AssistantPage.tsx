import { useMemo, useState } from 'react';
import { Button } from '@/shared/ui/Button';
import { EmptyState } from '@/shared/ui/EmptyState';
import { ErrorState } from '@/shared/ui/ErrorState';
import { PageTitle } from '@/shared/ui/PageTitle';
import { LoadingRegion, Skeleton } from '@/shared/ui/Skeleton';
import type { ApprovalHandlers } from './components/AssistantMessage';
import { AssistantFailureAlert } from './components/AssistantFailureAlert';
import { CapabilitiesPanel } from './components/CapabilitiesPanel';
import { Composer } from './components/Composer';
import { ConversationView } from './components/ConversationView';
import { NewConversationDialog } from './components/NewConversationDialog';
import { Starters } from './components/Starters';
import { useAssistantChat, type AssistantChat } from './hooks/useAssistantChat';
import {
  CONVERSATION_HEADING,
  EMPTY_INTRO,
  LOADING_CONVERSATION,
  NEW_CONVERSATION,
  NOT_FOUND_BODY,
  NOT_FOUND_TITLE,
  PAGE_TITLE,
  READ_ERROR,
  READ_ERROR_BODY,
  START_NEW_CONVERSATION,
  TRY_AGAIN,
} from './lib/copy';

/**
 * `/assistant` (contracts/ui.md): the order assistant. A conversation column capped at 780 px and
 * the "What it can do" column beside it from `md`, below it on narrow screens. Four states: the
 * conversation read back (skeleton after 300 ms), empty (intro and starters), error (not found,
 * read error, a refusal above the composer) and the conversation. One visually hidden polite
 * status region announces each finished answer once (research R7). "New conversation" asks first
 * while an answer is being written.
 */
export function AssistantPage() {
  const chat = useAssistantChat();
  const [confirming, setConfirming] = useState(false);
  const { decide, retryDecision, expire } = chat;
  const approvalHandlers = useMemo<ApprovalHandlers>(
    () => ({ onDecide: decide, onRetryDecision: retryDecision, onExpire: expire }),
    [decide, retryDecision, expire],
  );

  return (
    <section className="flex min-w-0 flex-col gap-6">
      <PageTitle page={PAGE_TITLE} />
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 tabIndex={-1} className="text-2xl font-semibold text-ink">
          {PAGE_TITLE}
        </h1>
        <Button
          variant="outline"
          onClick={() => {
            if (chat.streaming) setConfirming(true);
            else chat.newConversation();
          }}
        >
          {NEW_CONVERSATION}
        </Button>
      </div>
      <div className="flex min-w-0 flex-col gap-8 md:flex-row md:items-start">
        <div className="flex w-full max-w-conversation min-w-0 flex-col gap-6">
          <h2 className="sr-only">{CONVERSATION_HEADING}</h2>
          <Conversation chat={chat} approvalHandlers={approvalHandlers} />
        </div>
        <CapabilitiesPanel className="md:w-72 md:shrink-0" />
      </div>
      <p role="status" data-live="assistant" className="sr-only">
        {chat.announcement}
      </p>
      <NewConversationDialog
        open={confirming}
        onConfirm={() => {
          setConfirming(false);
          chat.newConversation();
        }}
        onCancel={() => {
          setConfirming(false);
        }}
      />
    </section>
  );
}

function Conversation({
  chat,
  approvalHandlers,
}: {
  readonly chat: AssistantChat;
  readonly approvalHandlers: ApprovalHandlers;
}) {
  switch (chat.view) {
    case 'loading':
      return (
        <LoadingRegion label={LOADING_CONVERSATION}>
          <Skeleton className="ml-auto h-12 w-3/5 rounded-panel" />
          <Skeleton className="h-24 w-4/5 rounded-panel" />
        </LoadingRegion>
      );
    case 'notFound':
      return (
        <EmptyState
          title={NOT_FOUND_TITLE}
          description={NOT_FOUND_BODY}
          action={<Button onClick={chat.newConversation}>{START_NEW_CONVERSATION}</Button>}
        />
      );
    case 'readError':
      return (
        <ErrorState
          title={READ_ERROR}
          description={READ_ERROR_BODY}
          onRetry={chat.reloadConversation}
          requestId={chat.readErrorRequestId}
          retryLabel={TRY_AGAIN}
        />
      );
    case 'empty':
    case 'conversation':
      return (
        <>
          {chat.view === 'empty' ? (
            <div className="flex flex-col gap-4">
              <p className="text-base text-ink">{EMPTY_INTRO}</p>
              <Starters
                onPick={(text) => {
                  void chat.send(text);
                }}
              />
            </div>
          ) : (
            <ConversationView
              turns={chat.turns}
              showTyping={chat.showTyping}
              cards={chat.cards}
              approvalHandlers={approvalHandlers}
              outcomeApprovalId={chat.outcomeApprovalId}
              outcomeRef={chat.outcomeRef}
              onTryAgain={chat.tryAgain}
              onNewConversation={chat.newConversation}
            />
          )}
          {chat.pendingFailure ? (
            <AssistantFailureAlert
              failure={chat.pendingFailure}
              onTryAgain={chat.tryAgain}
              onNewConversation={chat.newConversation}
            />
          ) : null}
          <Composer
            key={chat.composerSeed?.key ?? 0}
            initialText={chat.composerSeed?.text ?? ''}
            composerRef={chat.composerRef}
            streaming={chat.streaming}
            note={chat.composerNote}
            onSend={chat.send}
            onStop={chat.stop}
          />
        </>
      );
  }
}
