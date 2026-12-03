import { ApiError } from '@/shared/api/errors';
import {
  FAILURE_BUSY,
  FAILURE_CONNECTION_LOST,
  FAILURE_FULL,
  FAILURE_INVALID_MESSAGE,
  FAILURE_UNAVAILABLE,
  FAILURE_USAGE_LIMIT,
  failureRateLimited,
} from './copy';

/** A failure category: the page maps it to plain words, never to a code (research R11). */
export type FailureKind =
  | 'rateLimited'
  | 'usageLimit'
  | 'unavailable'
  | 'connectionLost'
  | 'sessionExpired'
  | 'busy'
  | 'full'
  | 'invalidMessage'
  | 'notFound'
  | 'approvalPending';

export interface AssistantFailure {
  readonly kind: FailureKind;
  /** Rate limit only: the service's `Retry-After` hint. */
  readonly retryAfterSeconds?: number | undefined;
  /** The request id to quote ("Reference …"). */
  readonly reference?: string | undefined;
}

function failure(
  kind: FailureKind,
  reference: string | undefined,
  retryAfterSeconds?: number,
): AssistantFailure {
  return {
    kind,
    ...(reference === undefined ? {} : { reference }),
    ...(retryAfterSeconds === undefined ? {} : { retryAfterSeconds }),
  };
}

const CONFLICTS: Readonly<Record<string, FailureKind>> = {
  STREAM_ACTIVE: 'busy',
  CONVERSATION_FULL: 'full',
  APPROVAL_PENDING: 'approvalPending',
};

/** A refusal or transport failure before the stream opened (or a broken read). */
export function failureFromError(error: unknown): AssistantFailure {
  if (!(error instanceof ApiError)) return failure('unavailable', undefined);
  const reference = error.requestId;
  switch (error.messageKey) {
    case 'network':
    case 'timeout':
    case 'aborted':
      return failure('connectionLost', reference);
    case 'invalidResponse':
      return failure('unavailable', reference);
    default:
      break;
  }
  switch (error.status) {
    case 401:
      return failure('sessionExpired', reference);
    case 404:
      return failure('notFound', reference);
    case 409:
      return failure(
        Object.hasOwn(CONFLICTS, error.code)
          ? (CONFLICTS[error.code] ?? 'unavailable')
          : 'unavailable',
        reference,
      );
    case 413:
    case 422:
      return failure('invalidMessage', reference);
    case 429:
      return failure('rateLimited', reference, error.retryAfterSeconds);
    default:
      return failure('unavailable', reference);
  }
}

const EVENT_CODES: Readonly<Record<string, FailureKind>> = {
  RATE_LIMITED: 'rateLimited',
  BUDGET_EXCEEDED: 'usageLimit',
  LLM_UNAVAILABLE: 'unavailable',
  INTERNAL: 'unavailable',
  TOOL_FAILED: 'sessionExpired',
};

/** The terminal `error` event of a stream; `reference` is the stream's `X-Request-Id`. */
export function failureFromEvent(
  data: { readonly code: string },
  reference: string | undefined,
): AssistantFailure {
  const kind = Object.hasOwn(EVENT_CODES, data.code)
    ? (EVENT_CODES[data.code] ?? 'unavailable')
    : 'unavailable';
  return failure(kind, reference);
}

/** "45 seconds", "2 minutes" (rounded up) or "about 3 hours" (the daily cap). */
export function formatRetryAfter(seconds: number): string {
  const whole = Math.max(1, Math.ceil(seconds));
  if (whole < 60) return whole === 1 ? '1 second' : `${String(whole)} seconds`;
  if (whole < 3600) {
    const minutes = Math.ceil(whole / 60);
    return minutes === 1 ? '1 minute' : `${String(minutes)} minutes`;
  }
  const hours = Math.round(whole / 3600);
  return hours === 1 ? 'about 1 hour' : `about ${String(hours)} hours`;
}

/** What the customer can do next about a failure. */
export type NextStep = 'tryAgain' | 'newConversation' | null;

export interface FailureCopy {
  readonly text: string;
  readonly nextStep: NextStep;
  /** Blocking failures are announced assertively (`role="alert"`). */
  readonly blocking: boolean;
}

/**
 * The words and next step for `failure`, or `null` when the page shows nothing itself: an expired
 * session (the central handler signs out), a missing conversation (a page state) and a pending
 * approval (the composer note).
 */
export function failureCopy(failure: AssistantFailure): FailureCopy | null {
  switch (failure.kind) {
    case 'rateLimited':
      return {
        text: failureRateLimited(
          failure.retryAfterSeconds === undefined
            ? 'in a little while'
            : `in ${formatRetryAfter(failure.retryAfterSeconds)}`,
        ),
        nextStep: null,
        blocking: false,
      };
    case 'usageLimit':
      return { text: FAILURE_USAGE_LIMIT, nextStep: null, blocking: true };
    case 'unavailable':
      return { text: FAILURE_UNAVAILABLE, nextStep: 'tryAgain', blocking: true };
    case 'connectionLost':
      return { text: FAILURE_CONNECTION_LOST, nextStep: 'tryAgain', blocking: false };
    case 'busy':
      return { text: FAILURE_BUSY, nextStep: 'tryAgain', blocking: false };
    case 'full':
      return { text: FAILURE_FULL, nextStep: 'newConversation', blocking: false };
    case 'invalidMessage':
      return { text: FAILURE_INVALID_MESSAGE, nextStep: null, blocking: false };
    case 'sessionExpired':
    case 'notFound':
    case 'approvalPending':
      return null;
  }
}
