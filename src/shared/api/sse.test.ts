import { http, HttpResponse } from 'msw';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { getAccessToken } from '@/shared/store/session';
import { server } from '@/shared/test/server';
import { resetSession, startTestSession } from '@/shared/test/session';
import { createSseParser, streamSse, type SseMessage } from './sse';
import { setSessionNavigator } from './unauthorized';

afterEach(() => {
  resetSession();
  vi.unstubAllGlobals();
});

function collect() {
  const messages: SseMessage[] = [];
  const parser = createSseParser((m) => messages.push(m));
  return { messages, parser };
}

function sseResponse(chunks: readonly string[]) {
  return new HttpResponse(chunks.join(''), { headers: { 'Content-Type': 'text/event-stream' } });
}

/**
 * Replaces fetch with a stream that sends `text` and then stays open until the request is
 * aborted, like a stalled server. (A socket-level mock cannot model an open stream cleanly.)
 */
function stubOpenStream(text: string) {
  vi.stubGlobal('fetch', (_url: string, init: RequestInit) => {
    const body = new ReadableStream<Uint8Array>({
      start(controller) {
        controller.enqueue(new TextEncoder().encode(text));
        init.signal?.addEventListener('abort', () => {
          controller.error(new DOMException('Aborted', 'AbortError'));
        });
      },
    });
    return Promise.resolve(
      new Response(body, { headers: { 'Content-Type': 'text/event-stream' } }),
    );
  });
}

describe('createSseParser', () => {
  it('should_dispatch_an_event_on_a_blank_line', () => {
    const { messages, parser } = collect();
    parser.push('id: 1\nevent: token\ndata: {"text":"Hi"}\n\n');
    expect(messages).toEqual([{ id: '1', event: 'token', data: '{"text":"Hi"}' }]);
  });

  it('should_join_events_split_across_chunks_and_crlf_lines', () => {
    const { messages, parser } = collect();
    parser.push('event: tok');
    parser.push('en\r\ndata: a\r\n');
    parser.push('data: b\r\n\r\n');
    expect(messages).toEqual([{ id: undefined, event: 'token', data: 'a\nb' }]);
  });

  it('should_ignore_keep_alive_comments_and_unknown_fields', () => {
    const { messages, parser } = collect();
    parser.push(': keep-alive\n\nretry: 1000\nfoo\n\n');
    expect(messages).toEqual([]);
  });

  it('should_default_the_event_name_and_flush_on_end', () => {
    const { messages, parser } = collect();
    parser.push('data:no-space');
    parser.end();
    expect(messages).toEqual([{ id: undefined, event: 'message', data: 'no-space' }]);
  });
});

describe('streamSse', () => {
  it('should_post_with_the_event_stream_accept_header_and_deliver_every_event', async () => {
    let accept: string | null = null;
    let requestId: string | null = null;
    server.use(
      http.post('/api/stream', ({ request }) => {
        accept = request.headers.get('Accept');
        requestId = request.headers.get('X-Request-Id');
        return sseResponse(['event: a\ndata: 1\n\n: keep-alive\n\n', 'event: b\ndata: 2\n\n']);
      }),
    );
    const onMessage = vi.fn();
    await streamSse('/stream', { body: { content: 'hi' }, onMessage });
    expect(accept).toBe('text/event-stream');
    expect(requestId).toMatch(/^[0-9a-f-]{36}$/);
    expect(onMessage.mock.calls.map(([m]) => (m as SseMessage).event)).toEqual(['a', 'b']);
  });

  it('should_reject_with_the_normalised_error_before_the_stream_opens', async () => {
    server.use(
      http.post('/api/stream', () =>
        HttpResponse.json({ code: 'STREAM_ACTIVE', message: 'busy' }, { status: 409 }),
      ),
    );
    await expect(streamSse('/stream', { body: {}, onMessage: vi.fn() })).rejects.toMatchObject({
      code: 'STREAM_ACTIVE',
      messageKey: 'conflict',
    });
  });

  it('should_time_out_when_the_stream_goes_silent', async () => {
    stubOpenStream('event: a\ndata: 1\n\n');
    const onMessage = vi.fn();
    await expect(
      streamSse('/stream', { body: {}, onMessage, idleTimeoutMs: 20 }),
    ).rejects.toMatchObject({ code: 'TIMEOUT' });
    expect(onMessage).toHaveBeenCalledTimes(1);
  });

  it('should_stop_when_the_caller_aborts_mid_stream', async () => {
    stubOpenStream('event: a\ndata: 1\n\n');
    const controller = new AbortController();
    const done = streamSse('/stream', {
      body: {},
      signal: controller.signal,
      onMessage: () => {
        controller.abort();
      },
    });
    await expect(done).rejects.toMatchObject({ code: 'ABORTED' });
  });

  it('should_reject_a_success_response_that_is_not_an_event_stream', async () => {
    server.use(http.post('/api/stream', () => HttpResponse.json({ ok: true })));
    await expect(streamSse('/stream', { body: {}, onMessage: vi.fn() })).rejects.toMatchObject({
      code: 'INVALID_RESPONSE',
    });
  });

  it('should_send_the_session_bearer_token', async () => {
    startTestSession();
    let authorization: string | null = null;
    server.use(
      http.post('/api/stream', ({ request }) => {
        authorization = request.headers.get('Authorization');
        return sseResponse(['event: a\ndata: 1\n\n']);
      }),
    );
    await streamSse('/stream', { body: {}, onMessage: vi.fn() });
    expect(authorization).toBe('Bearer fake-access-token-1');
  });

  it('should_stop_the_stream_when_the_session_ends', async () => {
    startTestSession();
    stubOpenStream('event: a\ndata: 1\n\n');
    const done = streamSse('/stream', {
      body: {},
      onMessage: () => {
        resetSession();
      },
    });
    await expect(done).rejects.toMatchObject({ code: 'ABORTED' });
  });

  it('should_call_on_open_once_with_the_request_id_before_the_first_message', async () => {
    server.use(
      http.post(
        '/api/stream',
        () =>
          new HttpResponse('event: a\ndata: 1\n\nevent: b\ndata: 2\n\n', {
            headers: { 'Content-Type': 'text/event-stream', 'X-Request-Id': 'req-fake-sse-1' },
          }),
      ),
    );
    const calls: string[] = [];
    const onOpen = vi.fn((info: { requestId: string | undefined }) => {
      calls.push(`open:${String(info.requestId)}`);
    });
    await streamSse('/stream', {
      body: {},
      onOpen,
      onMessage: (m) => calls.push(`message:${m.event}`),
    });
    expect(onOpen).toHaveBeenCalledTimes(1);
    expect(onOpen).toHaveBeenCalledWith({ requestId: 'req-fake-sse-1' });
    expect(calls).toEqual(['open:req-fake-sse-1', 'message:a', 'message:b']);
  });

  it('should_call_on_open_without_a_request_id_when_the_header_is_absent', async () => {
    server.use(http.post('/api/stream', () => sseResponse(['event: a\ndata: 1\n\n'])));
    const onOpen = vi.fn();
    await streamSse('/stream', { body: {}, onOpen, onMessage: vi.fn() });
    expect(onOpen).toHaveBeenCalledExactlyOnceWith({ requestId: undefined });
  });

  it.each([429, 401])('should_not_call_on_open_when_refused_with_%i', async (status) => {
    setSessionNavigator(() => Promise.resolve());
    server.use(
      http.post('/api/stream', () =>
        HttpResponse.json({ code: 'RATE_LIMITED', message: 'fake' }, { status }),
      ),
    );
    const onOpen = vi.fn();
    await expect(streamSse('/stream', { body: {}, onOpen, onMessage: vi.fn() })).rejects.toThrow();
    expect(onOpen).not.toHaveBeenCalled();
  });

  it('should_not_call_on_open_for_a_response_that_is_not_an_event_stream', async () => {
    server.use(http.post('/api/stream', () => HttpResponse.json({ ok: true })));
    const onOpen = vi.fn();
    await expect(
      streamSse('/stream', { body: {}, onOpen, onMessage: vi.fn() }),
    ).rejects.toMatchObject({ code: 'INVALID_RESPONSE' });
    expect(onOpen).not.toHaveBeenCalled();
  });

  it('should_end_the_session_once_on_a_401_before_the_stream_opens', async () => {
    const navigate = vi.fn(() => Promise.resolve());
    setSessionNavigator(navigate);
    startTestSession();
    server.use(
      http.post('/api/stream', () => HttpResponse.json({ message: 'fake error' }, { status: 401 })),
    );
    await expect(streamSse('/stream', { body: {}, onMessage: vi.fn() })).rejects.toMatchObject({
      messageKey: 'unauthorized',
    });
    expect(getAccessToken()).toBeNull();
    expect(navigate).toHaveBeenCalledTimes(1);
  });
});
