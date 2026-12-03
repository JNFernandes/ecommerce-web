import { getSessionSignal } from '@/shared/store/session';
import { buildHeaders, send } from './client';
import { ApiError, REQUEST_ID_HEADER } from './errors';

/** One server-sent event as framed on the wire. */
export interface SseMessage {
  readonly event: string;
  readonly data: string;
  readonly id?: string | undefined;
}

/**
 * Incremental parser for the `text/event-stream` format: `event:`, `data:` (multi-line joined
 * with `\n`) and `id:` fields, `:` comment lines (keep-alives) ignored, a blank line dispatches.
 */
export function createSseParser(onMessage: (message: SseMessage) => void): {
  push(chunk: string): void;
  end(): void;
} {
  let buffer = '';
  let event = '';
  let data: string[] = [];
  let id: string | undefined;

  const dispatch = () => {
    if (data.length > 0) onMessage({ event: event || 'message', data: data.join('\n'), id });
    event = '';
    data = [];
    id = undefined;
  };

  const processLine = (line: string) => {
    if (line === '') {
      dispatch();
      return;
    }
    if (line.startsWith(':')) return;
    const colon = line.indexOf(':');
    const field = colon === -1 ? line : line.slice(0, colon);
    let value = colon === -1 ? '' : line.slice(colon + 1);
    if (value.startsWith(' ')) value = value.slice(1);
    if (field === 'event') event = value;
    else if (field === 'data') data.push(value);
    else if (field === 'id') id = value;
  };

  return {
    push(chunk) {
      buffer += chunk;
      const lines = buffer.split(/\r\n|\r|\n/);
      buffer = lines.pop() ?? '';
      for (const line of lines) processLine(line);
    },
    end() {
      if (buffer !== '') processLine(buffer);
      buffer = '';
      dispatch();
    },
  };
}

export interface SseRequest {
  readonly body: unknown;
  readonly onMessage: (message: SseMessage) => void;
  readonly signal?: AbortSignal | undefined;
  /** Time allowed until the response headers arrive. */
  readonly timeoutMs?: number;
  /** Longest silence allowed while streaming; the server sends keep-alives every 15 s. */
  readonly idleTimeoutMs?: number;
  /**
   * Called once when the response is a valid event stream, before the first message, with the
   * response's `X-Request-Id` (a reference for failures reported later in the stream).
   */
  readonly onOpen?: (info: { requestId: string | undefined }) => void;
}

/**
 * Fetch-based SSE over POST (principle III): the token travels in the `Authorization` header,
 * never in the URL, so `EventSource` is not used. Runs in the client's `'session'` auth mode:
 * ending the session aborts the stream (`ABORTED`) and a 401 before the stream opens runs the
 * central handler. Never retried: posting a message is a mutation.
 */
export async function streamSse(path: string, request: SseRequest): Promise<void> {
  const headers = buildHeaders({
    hasBody: true,
    accept: 'text/event-stream',
    sendRequestId: true,
    auth: 'session',
  });
  const sessionSignal = getSessionSignal();
  // Aborting this controller stops the fetch and its body: on caller abort, idle timeout or error.
  const stream = new AbortController();
  const failure: { error?: ApiError } = {};
  const stop = (error: ApiError) => {
    failure.error ??= error;
    stream.abort();
  };
  const onAbort = () => {
    stop(new ApiError({ status: 0, code: 'ABORTED', messageKey: 'aborted' }));
  };
  const linked = [request.signal, sessionSignal].filter((s): s is AbortSignal => s !== undefined);
  for (const signal of linked) {
    if (signal.aborted) onAbort();
    signal.addEventListener('abort', onAbort, { once: true });
  }

  let idleTimer: ReturnType<typeof setTimeout> | undefined;
  // Before the stream opens, the client's error is the outcome: a 401 ends the session, which
  // also aborts this stream, but the caller must still see `unauthorized`.
  let opened = false;
  try {
    const response = await send(
      path,
      { method: 'POST', headers, body: JSON.stringify(request.body) },
      stream.signal,
      request.timeoutMs ?? 30_000,
      'session',
      sessionSignal,
    );
    opened = true;
    const reader = response.body?.getReader();
    if (!reader || !response.headers.get('Content-Type')?.startsWith('text/event-stream')) {
      throw new ApiError({
        status: response.status,
        code: 'INVALID_RESPONSE',
        messageKey: 'invalidResponse',
      });
    }
    request.onOpen?.({ requestId: response.headers.get(REQUEST_ID_HEADER) ?? undefined });

    const idleMs = request.idleTimeoutMs ?? 45_000;
    const armIdle = () => {
      clearTimeout(idleTimer);
      idleTimer = setTimeout(() => {
        stop(new ApiError({ status: 0, code: 'TIMEOUT', messageKey: 'timeout' }));
      }, idleMs);
    };
    const decoder = new TextDecoder();
    const parser = createSseParser(request.onMessage);
    armIdle();
    for (;;) {
      let chunk: ReadableStreamReadResult<Uint8Array>;
      try {
        chunk = await reader.read();
      } catch {
        throw failure.error ?? new ApiError({ status: 0, code: 'NETWORK', messageKey: 'network' });
      }
      if (failure.error) throw failure.error;
      if (chunk.done) break;
      armIdle();
      parser.push(decoder.decode(chunk.value, { stream: true }));
    }
    parser.push(decoder.decode());
    parser.end();
  } catch (error) {
    throw opened ? (failure.error ?? error) : error;
  } finally {
    clearTimeout(idleTimer);
    for (const signal of linked) signal.removeEventListener('abort', onAbort);
    stream.abort();
  }
}
