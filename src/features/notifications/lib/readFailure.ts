import { ApiError } from '@/shared/api/errors';
import { logger } from '@/shared/lib/logger';

/** Any failure as an `ApiError`, so screens can choose their state from `messageKey`. */
export function asApiError(error: unknown): ApiError {
  return error instanceof ApiError
    ? error
    : new ApiError({ status: 0, code: 'UNKNOWN', messageKey: 'server' });
}

/** Logs a failed notifications read: status and code only, never ids or text (FR-028). */
export function logReadFailure(read: 'head' | 'feed' | 'detail', error: unknown): void {
  const { status, code } = asApiError(error);
  logger.warn('notifications read failed', { read, status, code });
}
