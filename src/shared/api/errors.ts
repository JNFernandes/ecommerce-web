/** User-facing message keys; screens map them to copy and never show raw platform errors. */
export type ApiMessageKey =
  | 'badRequest'
  | 'unauthorized'
  | 'forbidden'
  | 'notFound'
  | 'conflict'
  | 'gone'
  | 'tooLarge'
  | 'rateLimited'
  | 'unavailable'
  | 'server'
  | 'network'
  | 'timeout'
  | 'aborted'
  | 'invalidResponse';

export interface ApiErrorInit {
  readonly status: number;
  readonly code: string;
  readonly messageKey: ApiMessageKey;
  readonly requestId?: string | undefined;
  readonly retryAfterSeconds?: number | undefined;
}

/**
 * The single normalised error of the platform (principle V): HTTP status (0 when no response),
 * a machine code (the service's documented `code` when it sends one), a user-facing message key
 * and the request id when the response carried one.
 */
export class ApiError extends Error {
  override readonly name = 'ApiError';
  readonly status: number;
  readonly code: string;
  readonly messageKey: ApiMessageKey;
  readonly requestId: string | undefined;
  readonly retryAfterSeconds: number | undefined;

  constructor(init: ApiErrorInit) {
    super(`API error ${init.code} (status ${init.status})`);
    this.status = init.status;
    this.code = init.code;
    this.messageKey = init.messageKey;
    this.requestId = init.requestId;
    this.retryAfterSeconds = init.retryAfterSeconds;
  }
}

export const REQUEST_ID_HEADER = 'X-Request-Id';

/** Maps an HTTP status to its message key. */
export function messageKeyForStatus(status: number): ApiMessageKey {
  switch (status) {
    case 400:
    case 422:
      return 'badRequest';
    case 401:
      return 'unauthorized';
    case 403:
      return 'forbidden';
    case 404:
      return 'notFound';
    case 409:
      return 'conflict';
    case 410:
      return 'gone';
    case 413:
      return 'tooLarge';
    case 429:
      return 'rateLimited';
    case 502:
    case 503:
    case 504:
      return 'unavailable';
    default:
      return 'server';
  }
}

function readCode(body: unknown): string | undefined {
  if (typeof body !== 'object' || body === null || !('code' in body)) return undefined;
  const { code } = body;
  return typeof code === 'string' && /^[A-Z][A-Z0-9_]{0,63}$/.test(code) ? code : undefined;
}

function readRetryAfter(headers: Headers): number | undefined {
  const raw = headers.get('Retry-After');
  if (raw === null || !/^\d+$/.test(raw.trim())) return undefined;
  return Number(raw.trim());
}

/**
 * Normalises a non-2xx response. The body is read only to pick a documented machine `code`
 * (ecommerce-ai's `{ code, message }`); every other body shape is ignored, never shown.
 */
export async function errorFromResponse(response: Response): Promise<ApiError> {
  let body: unknown;
  try {
    body = await response.json();
  } catch {
    body = undefined; // Empty or non-JSON error bodies carry no extra information.
  }
  return new ApiError({
    status: response.status,
    code: readCode(body) ?? `HTTP_${response.status}`,
    messageKey: messageKeyForStatus(response.status),
    requestId: response.headers.get(REQUEST_ID_HEADER) ?? undefined,
    retryAfterSeconds: readRetryAfter(response.headers),
  });
}
