import { useId, useState, type KeyboardEvent, type RefObject, type SyntheticEvent } from 'react';
import { Button } from '@/shared/ui/Button';
import { SendIcon, StopIcon } from '@/shared/ui/icons';
import type { SendResult } from '../hooks/useAssistantChat';
import {
  APPROVAL_PENDING_NOTE,
  COMPOSER_LABEL,
  COMPOSER_MAX_LENGTH,
  COMPOSER_NOTE,
  SEND,
  STOP,
  composerCounter,
} from '../lib/copy';

export interface ComposerProps {
  readonly composerRef: RefObject<HTMLTextAreaElement | null>;
  /** An answer is being written: the button becomes "Stop". */
  readonly streaming: boolean;
  readonly onSend: (text: string) => Promise<SendResult>;
  readonly onStop: () => void;
  /** `useCard`: a card waits for a decision, so typed text is not sent (R10). */
  readonly note?: 'useCard' | null;
  /** The text the field starts with (put back after a connection loss). */
  readonly initialText?: string;
}

/**
 * The message field (contracts/ui.md "Keyboard order"). Enter sends, Shift+Enter adds a line, and
 * Enter while an input method is composing never sends. Over 2000 characters the counter shows in
 * danger and Send is blocked. The text is cleared only once the message was sent; a refusal or a
 * block keeps it. While a send is in flight the field is read-only (it keeps focus, so Stop stays
 * one Tab away).
 */
export function Composer({
  composerRef,
  streaming,
  onSend,
  onStop,
  note = null,
  initialText = '',
}: ComposerProps) {
  const [text, setText] = useState(initialText);
  const [pending, setPending] = useState(false);
  const counterId = useId();
  const noteId = useId();
  const length = text.trim().length;
  const tooLong = length > COMPOSER_MAX_LENGTH;

  const submit = async () => {
    if (pending || tooLong || length === 0) return;
    setPending(true);
    const result = await onSend(text);
    setPending(false);
    if (result === 'sent') setText('');
  };

  const onSubmit = (event: SyntheticEvent<HTMLFormElement>) => {
    event.preventDefault();
    void submit();
  };

  const onKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    if (event.key !== 'Enter' || event.shiftKey || event.nativeEvent.isComposing) return;
    event.preventDefault();
    if (!streaming) void submit();
  };

  return (
    <form onSubmit={onSubmit} className="flex flex-col gap-2">
      <label htmlFor={`${counterId}-field`} className="text-sm font-semibold text-ink">
        {COMPOSER_LABEL}
      </label>
      <div className="flex items-end gap-2">
        <textarea
          id={`${counterId}-field`}
          ref={composerRef}
          value={text}
          rows={2}
          readOnly={pending}
          aria-invalid={tooLong}
          aria-describedby={tooLong ? `${counterId} ${noteId}` : noteId}
          onChange={(event) => {
            setText(event.target.value);
          }}
          onKeyDown={onKeyDown}
          className="min-h-11 w-full min-w-0 flex-1 resize-y rounded-control border border-ink-soft bg-paper px-3 py-2 text-base text-ink aria-invalid:border-brick"
        />
        {/* Distinct keys: reusing one element would turn Stop into a submit mid-keypress. */}
        {streaming ? (
          <Button
            key="stop"
            variant="neutral"
            onClick={() => {
              onStop();
              composerRef.current?.focus();
            }}
          >
            <StopIcon className="size-5" />
            {STOP}
          </Button>
        ) : (
          <Button key="send" type="submit" disabled={tooLong || pending}>
            <SendIcon className="size-5" />
            {SEND}
          </Button>
        )}
      </div>
      {tooLong ? (
        <p id={counterId} className="text-sm font-medium text-brick-text">
          {composerCounter(length)}
        </p>
      ) : null}
      <p role="status" className="text-sm font-medium text-ink">
        {note === 'useCard' ? APPROVAL_PENDING_NOTE : ''}
      </p>
      <p id={noteId} className="text-sm text-ink-soft">
        {COMPOSER_NOTE}
      </p>
    </form>
  );
}
