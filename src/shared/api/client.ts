import type { z } from 'zod';
import { logger } from '@/shared/lib/logger';
import { reportError } from '@/shared/lib/errorReport';
import { getAccessToken } from '@/shared/store/session';
import { API_BASE_URL, DEFAULT_TIMEOUT_MS, READ_RETRY } from './config';
import { ApiError, errorFromResponse, REQUEST_ID_HEADER } from './errors';
import { handleUnauthorized } from './unauthorized';

export type HttpMethod = 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';

export interface RequestOptions<S extends z.ZodType> {
  readonly method?: HttpMethod;
  /** JSON body; serialised by the client. */
  readonly body?: unknown;
  /** Response schema; the parsed value is returned. Omit for responses without a body (204). */
  readonly schema?: S;
  readonly signal?: AbortSignal | undefined;
  readonly timeoutMs?: number;
  /**
   * Marks a POST that only reads (a GraphQL query) as safe to retry. GET is always safe; any
   * other mutation is never retried automatically (principle IV).
   */
  readonly safeRead?: boolean;
  /** Sends a fresh `X-Request-Id` (for services that document it, e.g. ecommerce-ai). */
  readonly sendRequestId?: boolean;
  readonly accept?: string;
}

/** Waits `ms`, or rejects as soon as `signal` aborts. */
export function wait(ms: number, signal?: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) {
      reject(abortedError());
      return;
    }
    const onAbort = () => {
      clearTimeout(timer);
      reject(abortedError());
    };
    const timer = setTimeout(() => {
      signal?.removeEventListener('abort', onAbort);
      resolve();
    }, ms);
    signal?.addEventListener('abort', onAbort, { once: true });
  });
}

const TIMEOUT_REASON = 'api-timeout';

function abortedError(): ApiError {
  return new ApiError({ status: 0, code: 'ABORTED', messageKey: 'aborted' });
}

function isRetryable(error: ApiError): boolean {
  return (
    error.code === 'NETWORK' ||
    error.code === 'TIMEOUT' ||
    error.status === 502 ||
    error.status === 503 ||
    error.status === 504
  );
}

/**
 * Builds the headers of every API call: JSON, the bearer token from the in-memory session and,
 * when asked, a request id.
 */
export function buildHeaders(options: {
  hasBody: boolean;
  accept: string;
  sendRequestId: boolean;
}): Headers {
  const headers = new Headers({ Accept: options.accept });
  if (options.hasBody) headers.set('Content-Type', 'application/json');
  const token = getAccessToken();
  if (token !== null) headers.set('Authorization', `Bearer ${token}`);
  if (options.sendRequestId) headers.set(REQUEST_ID_HEADER, crypto.randomUUID());
  return headers;
}

/**
 * Sends one request with a timeout (until the response headers arrive) and an abort signal, and
 * returns the raw response when it is 2xx. `signal` stays linked to the request while the body is
 * read, so aborting it also stops a stream. Any failure becomes an `ApiError`; a 401 also runs
 * the central handler.
 */
export async function send(
  path: string,
  init: { method: HttpMethod; headers: Headers; body?: string | undefined },
  signal: AbortSignal | undefined,
  timeoutMs: number,
): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => {
    controller.abort(TIMEOUT_REASON);
  }, timeoutMs);
  const onAbort = () => {
    controller.abort();
  };
  if (signal?.aborted) controller.abort();
  signal?.addEventListener('abort', onAbort, { once: true });

  let response: Response;
  try {
    response = await fetch(`${API_BASE_URL}${path}`, { ...init, signal: controller.signal });
  } catch {
    signal?.removeEventListener('abort', onAbort);
    if (controller.signal.reason === TIMEOUT_REASON) {
      throw new ApiError({ status: 0, code: 'TIMEOUT', messageKey: 'timeout' });
    }
    if (controller.signal.aborted) throw abortedError();
    throw new ApiError({ status: 0, code: 'NETWORK', messageKey: 'network' });
  } finally {
    clearTimeout(timer);
  }

  if (response.ok) return response;
  signal?.removeEventListener('abort', onAbort);
  const error = await errorFromResponse(response);
  if (error.status === 401) handleUnauthorized();
  return Promise.reject(error);
}

/** Validates `data` against `schema`; an invalid response is an error, never partially used. */
export function parseResponse<S extends z.ZodType>(
  schema: S,
  data: unknown,
  context: { path: string; requestId?: string | undefined },
): z.infer<S> {
  const result = schema.safeParse(data);
  if (result.success) return result.data;
  const error = new ApiError({
    status: 200,
    code: 'INVALID_RESPONSE',
    messageKey: 'invalidResponse',
    requestId: context.requestId,
  });
  logger.error('response failed validation', {
    path: context.path,
    issues: result.error.issues.length,
  });
  reportError('api.validation', error, context.requestId);
  throw error;
}

async function attempt<S extends z.ZodType>(
  path: string,
  options: RequestOptions<S>,
): Promise<z.infer<S>> {
  const method = options.method ?? 'GET';
  const hasBody = options.body !== undefined;
  const headers = buildHeaders({
    hasBody,
    accept: options.accept ?? 'application/json',
    sendRequestId: options.sendRequestId ?? false,
  });
  const response = await send(
    path,
    { method, headers, body: hasBody ? JSON.stringify(options.body) : undefined },
    options.signal,
    options.timeoutMs ?? DEFAULT_TIMEOUT_MS,
  );
  const requestId = response.headers.get(REQUEST_ID_HEADER) ?? undefined;
  if (!options.schema) return undefined as z.infer<S>;
  let data: unknown;
  try {
    data = await response.json();
  } catch {
    data = undefined; // A missing or non-JSON body fails the schema check below.
  }
  return parseResponse(options.schema, data, { path, requestId });
}

/**
 * The typed HTTP client every service module uses (principles II, IV, V). Adds the bearer
 * token, a timeout and abort support, validates the response with zod, normalises failures into
 * `ApiError`, and retries safe reads on network errors, timeouts and 502/503/504 with
 * exponential backoff. Mutations are never retried.
 */
export async function apiRequest<S extends z.ZodType>(
  path: string,
  options: RequestOptions<S> = {},
): Promise<z.infer<S>> {
  const safe = (options.method ?? 'GET') === 'GET' || options.safeRead === true;
  const maxAttempts = safe ? READ_RETRY.attempts + 1 : 1;
  for (let n = 1; ; n++) {
    try {
      return await attempt(path, options);
    } catch (error) {
      if (!(error instanceof ApiError) || !isRetryable(error) || n >= maxAttempts) throw error;
      await wait(READ_RETRY.baseDelayMs * 2 ** (n - 1), options.signal);
    }
  }
}
