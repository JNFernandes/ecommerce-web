import { ApiError } from '@/shared/api/errors';

const CREDENTIALS = "That email and password don't match. Check them and try again.";
const UNREACHABLE = "We couldn't reach the service. Check your connection and try again.";
const OUR_SIDE = 'Something went wrong on our side. Try again in a moment.';
const RATE_LIMITED = 'Too many attempts. Wait a minute and try again.';
const CHECK_DETAILS = 'Check the details and try again.';
const MAY_EXIST = 'An account may already exist for this email.';

/**
 * The form-level message for a failed sign-in (research R12), or `null` when nothing should be
 * shown (no error, or the request was cancelled). A `400` reads like wrong credentials, so the
 * message never reveals whether an account exists; a failed profile check maps the same way.
 */
export function signInErrorCopy(error: unknown): string | null {
  if (error === null || error === undefined) return null;
  if (!(error instanceof ApiError)) return OUR_SIDE;
  switch (error.messageKey) {
    case 'aborted':
      return null;
    case 'unauthorized':
    case 'badRequest':
      return CREDENTIALS;
    case 'network':
    case 'timeout':
    case 'unavailable':
      return UNREACHABLE;
    case 'rateLimited':
      return RATE_LIMITED;
    default:
      return OUR_SIDE;
  }
}

/**
 * The form-level message for a failed registration (research R12), or `null` when nothing should
 * be shown. A `409` says an account *may* exist; the form adds the "Sign in" link.
 */
export function registerErrorCopy(error: unknown): string | null {
  if (error === null || error === undefined) return null;
  if (!(error instanceof ApiError)) return OUR_SIDE;
  switch (error.messageKey) {
    case 'aborted':
      return null;
    case 'badRequest':
      return CHECK_DETAILS;
    case 'conflict':
      return MAY_EXIST;
    case 'network':
    case 'timeout':
    case 'unavailable':
      return UNREACHABLE;
    case 'rateLimited':
      return RATE_LIMITED;
    default:
      return OUR_SIDE;
  }
}

/**
 * The platform's request id to quote with a failure the person cannot fix themselves (the service
 * failed or answered unexpectedly), or `undefined`. Wrong details, an existing account, a rate
 * limit and a cancelled request show no reference: the message already says what to do (FR-020).
 */
export function authErrorReference(error: unknown): string | undefined {
  if (!(error instanceof ApiError)) return undefined;
  switch (error.messageKey) {
    case 'aborted':
    case 'unauthorized':
    case 'badRequest':
    case 'conflict':
    case 'rateLimited':
      return undefined;
    default:
      return error.requestId;
  }
}
