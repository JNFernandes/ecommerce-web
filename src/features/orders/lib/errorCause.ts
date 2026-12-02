import type { ApiError } from '@/shared/api/errors';

/** A short cause for an orders error state, in plain words (never a raw code). */
export function errorCause(error: ApiError | null): string {
  switch (error?.messageKey) {
    case 'network':
    case 'timeout':
      return 'Check your connection and try again.';
    default:
      return 'Try again in a moment.';
  }
}
