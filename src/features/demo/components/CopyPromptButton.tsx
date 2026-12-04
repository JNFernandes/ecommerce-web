import { cn } from '@/shared/lib/cn';
import { useCopyToClipboard } from '@/shared/lib/useCopyToClipboard';
import { Button } from '@/shared/ui/Button';
import { CheckIcon } from '@/shared/ui/icons';
import { COPIED, COPIED_STATUS, COPY_FAILED, COPY_PROMPT } from '../copy';

export interface CopyPromptButtonProps {
  /** The exact prompt to copy. */
  readonly text: string;
  /** The id of the element that shows the prompt, so each button names its own prompt. */
  readonly describedBy: string;
}

/**
 * "Copy prompt" → "Copied" (check icon) for 2 s. The polite status region says "Prompt copied.";
 * on failure the button returns to "Copy prompt" and the same region shows, visibly, how to copy
 * the prompt by hand (research R10).
 */
export function CopyPromptButton({ text, describedBy }: CopyPromptButtonProps) {
  const { state, copy } = useCopyToClipboard();
  const copied = state === 'copied';
  return (
    <div className="flex flex-col items-start gap-2">
      <Button
        variant="outline"
        aria-describedby={describedBy}
        onClick={() => {
          void copy(text);
        }}
      >
        {copied ? <CheckIcon className="size-4" /> : null}
        {copied ? COPIED : COPY_PROMPT}
      </Button>
      <p
        role="status"
        className={cn('text-sm text-ink-soft', state === 'failed' ? undefined : 'sr-only')}
      >
        {state === 'copied' ? COPIED_STATUS : state === 'failed' ? COPY_FAILED : ''}
      </p>
    </div>
  );
}
