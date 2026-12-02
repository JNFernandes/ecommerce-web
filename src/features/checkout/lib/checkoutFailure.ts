import { ApiError } from '@/shared/api/errors';

/** Why a placement failed, as the customer is told (research R8, contracts/ui.md "Failures"). */
export type CheckoutFailureKind =
  'rejected' | 'notAllowed' | 'accountNotReady' | 'busy' | 'unavailable' | 'server' | 'unconfirmed';

export interface CheckoutFailure {
  readonly kind: CheckoutFailureKind;
  /** The response's request id, shown as "Reference: {id}" when present. */
  readonly requestId?: string | undefined;
}

/** Failures after which nobody knows whether the order exists. */
const UNCONFIRMED_KEYS = new Set(['timeout', 'network', 'aborted', 'invalidResponse']);

function kindOfStatus(status: number): CheckoutFailureKind {
  switch (status) {
    case 400:
    case 413:
      return 'rejected';
    case 403:
      return 'notAllowed';
    case 404:
      return 'accountNotReady';
    case 429:
      return 'busy';
    case 502:
    case 503:
    case 504:
      return 'unavailable';
    default:
      return 'server';
  }
}

/**
 * Maps a failed `POST /api/orders` to what the customer is told (research R8). A `401` is
 * `'unauthorized'`: the central handler already ended the session, so the checkout shows nothing.
 * A timeout, a network failure, an abort or a `2xx` with an invalid body is `unconfirmed`, because
 * the order may exist; so is anything that is not an `ApiError`.
 */
export function checkoutFailureOf(error: unknown): CheckoutFailure | 'unauthorized' {
  if (!(error instanceof ApiError)) return { kind: 'unconfirmed' };
  if (error.status === 401) return 'unauthorized';
  const kind = UNCONFIRMED_KEYS.has(error.messageKey) ? 'unconfirmed' : kindOfStatus(error.status);
  return error.requestId === undefined ? { kind } : { kind, requestId: error.requestId };
}
