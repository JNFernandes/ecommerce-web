import { logger } from '@/shared/lib/logger';
import { Button } from '@/shared/ui/Button';
import { ErrorState } from '@/shared/ui/ErrorState';
import {
  COPY,
  FAILURE_FAILED,
  FAILURE_OFFLINE,
  FAILURE_TITLE,
  FAILURE_UNAVAILABLE,
  RANGE_REFUSED,
  REFERENCE_LABEL,
  TRY_AGAIN,
} from '../lib/copy';
import type { AdminFailure, AdminFailureKind } from '../lib/failure';

export interface AdminFailureStateProps {
  readonly failure: AdminFailure;
  readonly onRetry: () => void;
  readonly headingLevel?: 2 | 3;
}

const BODY: Readonly<Record<Exclude<AdminFailureKind, 'forbidden'>, string>> = {
  unavailable: FAILURE_UNAVAILABLE,
  offline: FAILURE_OFFLINE,
  failed: FAILURE_FAILED,
  rangeRefused: RANGE_REFUSED,
};

/**
 * The error state of an admin page or card (research R7): plain words for the failure, **Try again**,
 * and "Reference: …" with Copy when the response carried a request id. Never a status, a code or
 * the service's text. Renders nothing for `forbidden`: pages show `NoAccessState` themselves.
 */
export function AdminFailureState({ failure, onRetry, headingLevel = 2 }: AdminFailureStateProps) {
  if (failure.kind === 'forbidden') return null;
  const { requestId } = failure;
  return (
    <ErrorState
      title={FAILURE_TITLE}
      headingLevel={headingLevel}
      onRetry={onRetry}
      retryLabel={TRY_AGAIN}
      description={
        <>
          <p>{BODY[failure.kind]}</p>
          {requestId ? (
            <p className="mt-2 flex flex-wrap items-center gap-3 text-sm text-ink-soft">
              <span>
                {REFERENCE_LABEL} <code className="font-sans select-all">{requestId}</code>
              </span>
              <Button
                variant="neutral"
                aria-label={`${COPY} reference`}
                onClick={() => {
                  navigator.clipboard.writeText(requestId).catch(() => {
                    logger.warn('admin reference not copied', { kind: failure.kind });
                  });
                }}
              >
                {COPY}
              </Button>
            </p>
          ) : null}
        </>
      }
    />
  );
}
