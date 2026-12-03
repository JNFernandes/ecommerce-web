import { logger } from '@/shared/lib/logger';
import { Alert } from '@/shared/ui/Alert';
import { Button } from '@/shared/ui/Button';
import { COPY_REFERENCE, START_NEW_CONVERSATION, TRY_AGAIN, reference } from '../lib/copy';
import { failureCopy, type AssistantFailure } from '../lib/failure';

export interface AssistantFailureAlertProps {
  readonly failure: AssistantFailure;
  /** Shown for failures whose next step is "Try again"; omit to hide the button. */
  readonly onTryAgain?: (() => void) | undefined;
  /** Shown for a full conversation; omit to hide the button. */
  readonly onNewConversation?: (() => void) | undefined;
  readonly className?: string;
}

/**
 * A failure in plain words with its next step and the reference to quote (research R11). Never a
 * code or the service's message. Blocking failures (`unavailable`, `usageLimit`) are announced
 * assertively; the others politely. Renders nothing for the failures the page handles elsewhere.
 */
export function AssistantFailureAlert({
  failure,
  onTryAgain,
  onNewConversation,
  className,
}: AssistantFailureAlertProps) {
  const copy = failureCopy(failure);
  if (copy === null) return null;
  const ref = failure.reference;
  const action =
    copy.nextStep === 'tryAgain' && onTryAgain ? (
      <Button variant="outline" onClick={onTryAgain}>
        {TRY_AGAIN}
      </Button>
    ) : copy.nextStep === 'newConversation' && onNewConversation ? (
      <Button variant="outline" onClick={onNewConversation}>
        {START_NEW_CONVERSATION}
      </Button>
    ) : null;

  return (
    <Alert tone={copy.blocking ? 'danger' : 'info'} title={copy.text} className={className}>
      {action || ref ? (
        <div className="mt-2 flex flex-wrap items-center gap-3">
          {action}
          {ref ? (
            <>
              <span>
                {reference('')}
                <code className="font-sans select-all">{ref}</code>
              </span>
              <Button
                variant="neutral"
                onClick={() => {
                  navigator.clipboard.writeText(ref).catch(() => {
                    logger.warn('assistant reference not copied', { kind: failure.kind });
                  });
                }}
              >
                {COPY_REFERENCE}
              </Button>
            </>
          ) : null}
        </div>
      ) : null}
    </Alert>
  );
}
