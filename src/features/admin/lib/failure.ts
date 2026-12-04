import { ApiError } from '@/shared/api/errors';

/** What an admin read's failure means for the page (research R7). Never a status or a code. */
export type AdminFailureKind = 'forbidden' | 'rangeRefused' | 'unavailable' | 'offline' | 'failed';

export interface AdminFailure {
  readonly kind: AdminFailureKind;
  /** The failed response's `X-Request-Id`, shown as "Reference: …" (not for `forbidden`). */
  readonly requestId?: string | undefined;
}

function withReference(kind: AdminFailureKind, requestId: string | undefined): AdminFailure {
  return requestId === undefined ? { kind } : { kind, requestId };
}

/**
 * Maps an admin read's error to the page's failure (research R7). It goes by `messageKey`, so a
 * GraphQL `FORBIDDEN` and a REST `403` (code `HTTP_403`) are the same. `unauthorized` is `null`:
 * the central `handleUnauthorized` already ended the session, so it is never a view state.
 */
export function adminFailure(error: unknown): AdminFailure | null {
  if (!(error instanceof ApiError)) return { kind: 'failed' };
  switch (error.messageKey) {
    case 'unauthorized':
      return null;
    case 'forbidden':
      return { kind: 'forbidden' };
    case 'badRequest':
      return { kind: 'rangeRefused' };
    case 'unavailable':
      return withReference('unavailable', error.requestId);
    case 'network':
    case 'timeout':
      return { kind: 'offline' };
    default:
      return withReference('failed', error.requestId);
  }
}

/** What an admin page or card shows, before choosing any data (research R8). */
export type AdminView = 'loading' | 'error' | 'forbidden' | 'success';

/**
 * Chooses the view from a query's latest attempt before any data is chosen (research R8). A
 * `forbidden` answer wins even over earlier data (TanStack Query keeps it after an error), so the
 * hook passes no rows, tiles or groups on. `unauthorized` stays `loading`: the central handler
 * already ended the session and is navigating away. Any other failure is `error`. Every admin
 * hook derives its `state` from this and returns no data for `forbidden`.
 */
export function resolveView(query: {
  readonly isPending: boolean;
  readonly error: unknown;
  readonly hasData: boolean;
}): AdminView {
  if (query.error !== null && query.error !== undefined) {
    const failure = adminFailure(query.error);
    if (failure === null) return 'loading';
    return failure.kind === 'forbidden' ? 'forbidden' : 'error';
  }
  return query.hasData ? 'success' : 'loading';
}
