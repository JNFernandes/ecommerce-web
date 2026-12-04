import type { ApiError } from '@/shared/api/errors';
import { Alert } from '@/shared/ui/Alert';
import { Button } from '@/shared/ui/Button';

export interface CheckFailedAlertProps {
  /** Why the last check for changes failed. */
  readonly error: ApiError;
  /** Checks again and restarts checking. */
  readonly onRetry: () => void;
}

/**
 * A background check for changes failed and checking has stopped (research R12): the content
 * shown stays, and this says so with Try again and the request reference when there is one.
 */
export function CheckFailedAlert({ error, onRetry }: CheckFailedAlertProps) {
  return (
    <Alert tone="danger" title="We couldn't check for updates">
      <div className="flex flex-col items-start gap-2">
        {error.requestId ? (
          <p>
            Reference: <code className="font-sans select-all">{error.requestId}</code>
          </p>
        ) : null}
        <Button variant="outline" onClick={onRetry}>
          Try again
        </Button>
      </div>
    </Alert>
  );
}
