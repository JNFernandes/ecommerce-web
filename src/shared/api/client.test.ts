import { delay, http, HttpResponse } from 'msw';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { z } from 'zod';
import { setErrorReporter } from '@/shared/lib/errorReport';
import { getAccessToken } from '@/shared/store/session';
import { server } from '@/shared/test/server';
import { resetSession, startTestSession, testCredentials } from '@/shared/test/session';
import { apiRequest, wait } from './client';
import { ApiError } from './errors';
import { setSessionNavigator } from './unauthorized';

vi.mock('./config', () => ({
  API_BASE_URL: '/api',
  DEFAULT_TIMEOUT_MS: 1_000,
  READ_RETRY: { attempts: 2, baseDelayMs: 1 },
}));

const itemSchema = z.object({ id: z.string() });

async function failure(promise: Promise<unknown>): Promise<ApiError> {
  try {
    await promise;
  } catch (error) {
    if (error instanceof ApiError) return error;
    throw error;
  }
  throw new Error('expected the request to fail');
}

let navigate: ReturnType<typeof vi.fn<(url: string) => Promise<void>>>;

beforeEach(() => {
  navigate = vi.fn<(url: string) => Promise<void>>(() => Promise.resolve());
  setSessionNavigator(navigate);
  window.history.replaceState(null, '', '/orders/abc?tab=items');
});

afterEach(() => {
  resetSession();
  setErrorReporter(undefined);
});

describe('apiRequest', () => {
  it('should_send_the_bearer_token_and_return_the_validated_body', async () => {
    startTestSession();
    let authorization: string | null = null;
    server.use(
      http.get('/api/items/1', ({ request }) => {
        authorization = request.headers.get('Authorization');
        return HttpResponse.json({ id: '1', extra: 'ignored' });
      }),
    );
    await expect(apiRequest('/items/1', { schema: itemSchema })).resolves.toEqual({ id: '1' });
    expect(authorization).toBe('Bearer fake-access-token-1');
  });

  it('should_send_no_authorization_header_without_a_session', async () => {
    let authorization: string | null = 'unset';
    server.use(
      http.get('/api/public', ({ request }) => {
        authorization = request.headers.get('Authorization');
        return HttpResponse.json({ id: 'p' });
      }),
    );
    await apiRequest('/public', { schema: itemSchema });
    expect(authorization).toBeNull();
  });

  it('should_post_json_and_return_undefined_without_a_schema', async () => {
    let body: unknown;
    server.use(
      http.post('/api/things', async ({ request }) => {
        body = await request.json();
        return new HttpResponse(null, { status: 204 });
      }),
    );
    await expect(
      apiRequest('/things', { method: 'POST', body: { name: 'x' } }),
    ).resolves.toBeUndefined();
    expect(body).toEqual({ name: 'x' });
  });

  it('should_reject_and_report_an_invalid_response', async () => {
    const reporter = vi.fn();
    setErrorReporter(reporter);
    server.use(
      http.get('/api/items/2', () =>
        HttpResponse.json({ nope: true }, { headers: { 'X-Request-Id': 'req-9' } }),
      ),
    );
    const error = await failure(apiRequest('/items/2', { schema: itemSchema }));
    expect(error).toMatchObject({ code: 'INVALID_RESPONSE', messageKey: 'invalidResponse' });
    expect(error.requestId).toBe('req-9');
    expect(reporter).toHaveBeenCalledWith(
      expect.objectContaining({ source: 'api.validation', requestId: 'req-9' }),
    );
  });

  it('should_reject_a_body_that_is_not_json', async () => {
    server.use(http.get('/api/items/3', () => HttpResponse.text('not json')));
    const error = await failure(apiRequest('/items/3', { schema: itemSchema }));
    expect(error.code).toBe('INVALID_RESPONSE');
  });

  it('should_normalise_an_error_with_its_documented_code_and_request_id', async () => {
    server.use(
      http.get('/api/items/4', () =>
        HttpResponse.json(
          { code: 'NOT_FOUND', message: 'Conversation not found.' },
          { status: 404, headers: { 'X-Request-Id': 'req-1' } },
        ),
      ),
    );
    const error = await failure(apiRequest('/items/4', { schema: itemSchema }));
    expect(error).toMatchObject({
      status: 404,
      code: 'NOT_FOUND',
      messageKey: 'notFound',
      requestId: 'req-1',
    });
  });

  it('should_read_retry_after_on_rate_limits_without_retrying', async () => {
    let calls = 0;
    server.use(
      http.get('/api/limited', () => {
        calls++;
        return HttpResponse.json(
          { detail: 'slow down' },
          { status: 429, headers: { 'Retry-After': '12' } },
        );
      }),
    );
    const error = await failure(apiRequest('/limited', { schema: itemSchema }));
    expect(error).toMatchObject({ code: 'HTTP_429', messageKey: 'rateLimited' });
    expect(error.retryAfterSeconds).toBe(12);
    expect(calls).toBe(1);
  });

  it('should_retry_a_safe_read_with_backoff_until_it_succeeds', async () => {
    let calls = 0;
    server.use(
      http.get('/api/flaky', () => {
        calls++;
        return calls < 3
          ? new HttpResponse(null, { status: 503 })
          : HttpResponse.json({ id: 'ok' });
      }),
    );
    await expect(apiRequest('/flaky', { schema: itemSchema })).resolves.toEqual({ id: 'ok' });
    expect(calls).toBe(3);
  });

  it('should_give_up_after_the_bounded_retries', async () => {
    let calls = 0;
    server.use(
      http.get('/api/down', () => {
        calls++;
        return new HttpResponse(null, { status: 502 });
      }),
    );
    const error = await failure(apiRequest('/down', { schema: itemSchema }));
    expect(error.messageKey).toBe('unavailable');
    expect(calls).toBe(3);
  });

  it('should_never_retry_a_mutation', async () => {
    let calls = 0;
    server.use(
      http.post('/api/orders', () => {
        calls++;
        return new HttpResponse(null, { status: 503 });
      }),
    );
    await failure(apiRequest('/orders', { method: 'POST', body: {} }));
    expect(calls).toBe(1);
  });

  it('should_turn_a_network_failure_into_a_network_error', async () => {
    server.use(http.post('/api/offline', () => HttpResponse.error()));
    const error = await failure(apiRequest('/offline', { method: 'POST', body: {} }));
    expect(error).toMatchObject({ status: 0, code: 'NETWORK', messageKey: 'network' });
  });

  it('should_time_out_a_request_that_never_answers', async () => {
    server.use(
      http.post('/api/slow', async () => {
        await delay('infinite');
        return HttpResponse.json({});
      }),
    );
    const error = await failure(apiRequest('/slow', { method: 'POST', body: {}, timeoutMs: 5 }));
    expect(error).toMatchObject({ code: 'TIMEOUT', messageKey: 'timeout' });
  });

  it('should_stop_when_the_caller_aborts', async () => {
    server.use(
      http.get('/api/pending', async () => {
        await delay('infinite');
        return HttpResponse.json({});
      }),
    );
    const controller = new AbortController();
    const request = apiRequest('/pending', { schema: itemSchema, signal: controller.signal });
    controller.abort();
    const error = await failure(request);
    expect(error.code).toBe('ABORTED');
  });

  it('should_not_start_when_the_signal_is_already_aborted', async () => {
    const controller = new AbortController();
    controller.abort();
    server.use(http.get('/api/never', () => HttpResponse.json({ id: 'x' })));
    const error = await failure(
      apiRequest('/never', { schema: itemSchema, signal: controller.signal }),
    );
    expect(error.code).toBe('ABORTED');
  });
});

describe('central 401 handling', () => {
  it('should_clear_the_session_once_and_return_to_the_current_page_after_sign_in', async () => {
    startTestSession();
    server.use(
      http.get('/api/me', () =>
        HttpResponse.json({ detail: 'Not authenticated' }, { status: 401 }),
      ),
    );
    const results = await Promise.allSettled([
      apiRequest('/me', { schema: itemSchema }),
      apiRequest('/me', { schema: itemSchema }),
    ]);
    expect(results.every((r) => r.status === 'rejected')).toBe(true);
    expect(getAccessToken()).toBeNull();
    expect(navigate).toHaveBeenCalledTimes(1);
    expect(navigate).toHaveBeenCalledWith('/sign-in?returnTo=%2Forders%2Fabc%3Ftab%3Ditems');
  });

  it('should_leave_a_401_without_a_session_to_the_caller', async () => {
    server.use(
      http.post('/api/identity/auth/login', () =>
        HttpResponse.json({ message: 'invalid credentials' }, { status: 401 }),
      ),
    );
    const error = await failure(apiRequest('/identity/auth/login', { method: 'POST', body: {} }));
    expect(error.messageKey).toBe('unauthorized');
    expect(navigate).not.toHaveBeenCalled();
  });
});

describe('auth modes', () => {
  /** Records the `Authorization` header of each call to `path` (`undefined` until called). */
  function captureAuthorization(path: string): { value: string | null | undefined; calls: number } {
    const seen: { value: string | null | undefined; calls: number } = {
      value: undefined,
      calls: 0,
    };
    server.use(
      http.get(`/api${path}`, ({ request }) => {
        seen.calls++;
        seen.value = request.headers.get('Authorization');
        return HttpResponse.json({ id: 'x' });
      }),
    );
    return seen;
  }

  function unauthorizedAt(path: string) {
    server.use(
      http.get(`/api${path}`, () => HttpResponse.json({ message: 'fake error' }, { status: 401 })),
    );
  }

  it('should_send_the_session_bearer_token_by_default', async () => {
    startTestSession();
    const seen = captureAuthorization('/mine');
    await apiRequest('/mine', { schema: itemSchema });
    expect(seen.value).toBe('Bearer fake-access-token-1');
  });

  it('should_abort_a_session_request_when_the_session_ends_mid_request', async () => {
    startTestSession();
    server.use(
      http.get('/api/pending', async () => {
        await delay('infinite');
        return HttpResponse.json({ id: 'x' });
      }),
    );
    const request = apiRequest('/pending', { schema: itemSchema });
    resetSession();
    const error = await failure(request);
    expect(error.code).toBe('ABORTED');
  });

  it('should_end_the_session_once_when_a_session_request_gets_401', async () => {
    startTestSession();
    unauthorizedAt('/mine');
    const error = await failure(apiRequest('/mine', { schema: itemSchema }));
    expect(error.messageKey).toBe('unauthorized');
    expect(getAccessToken()).toBeNull();
    expect(navigate).toHaveBeenCalledTimes(1);
  });

  it('should_send_no_authorization_header_in_none_mode_even_with_a_session', async () => {
    startTestSession();
    const seen = captureAuthorization('/public');
    await apiRequest('/public', { schema: itemSchema, auth: 'none' });
    expect(seen.value).toBeNull();
  });

  it('should_return_a_401_in_none_mode_to_the_caller_without_ending_the_session', async () => {
    startTestSession();
    unauthorizedAt('/public');
    const error = await failure(apiRequest('/public', { schema: itemSchema, auth: 'none' }));
    expect(error.messageKey).toBe('unauthorized');
    expect(getAccessToken()).toBe('fake-access-token-1');
    expect(navigate).not.toHaveBeenCalled();
  });

  it('should_keep_a_none_mode_request_alive_when_the_session_ends', async () => {
    startTestSession();
    let release: () => void = () => undefined;
    const released = new Promise<void>((resolve) => {
      release = resolve;
    });
    server.use(
      http.get('/api/public', async () => {
        await released;
        return HttpResponse.json({ id: 'p' });
      }),
    );
    const request = apiRequest('/public', { schema: itemSchema, auth: 'none' });
    resetSession();
    release();
    await expect(request).resolves.toEqual({ id: 'p' });
  });

  it('should_send_an_explicit_bearer_token_instead_of_the_session_one', async () => {
    startTestSession();
    const seen = captureAuthorization('/me');
    await apiRequest('/me', { schema: itemSchema, auth: { bearer: 'fake-pending-token' } });
    expect(seen.value).toBe('Bearer fake-pending-token');
  });

  it('should_return_a_401_with_an_explicit_bearer_to_the_caller_without_ending_the_session', async () => {
    startTestSession();
    unauthorizedAt('/me');
    const error = await failure(
      apiRequest('/me', { schema: itemSchema, auth: { bearer: 'fake-pending-token' } }),
    );
    expect(error.messageKey).toBe('unauthorized');
    expect(getAccessToken()).toBe('fake-access-token-1');
    expect(navigate).not.toHaveBeenCalled();
  });

  it('should_end_an_expired_session_and_send_nothing', async () => {
    const expiresAt = Date.now() - 1;
    startTestSession(undefined, testCredentials({ expiresAt, renewAt: expiresAt - 60_000 }));
    const seen = captureAuthorization('/mine');
    const error = await failure(apiRequest('/mine', { schema: itemSchema }));
    expect(error.code).toBe('ABORTED');
    expect(seen.calls).toBe(0);
    expect(getAccessToken()).toBeNull();
    expect(navigate).toHaveBeenCalledTimes(1);
    expect(navigate).toHaveBeenCalledWith('/sign-in?returnTo=%2Forders%2Fabc%3Ftab%3Ditems');
  });

  it('should_not_check_expiry_in_none_mode', async () => {
    const expiresAt = Date.now() - 1;
    startTestSession(undefined, testCredentials({ expiresAt, renewAt: expiresAt - 60_000 }));
    const seen = captureAuthorization('/public');
    await apiRequest('/public', { schema: itemSchema, auth: 'none' });
    expect(seen.calls).toBe(1);
    expect(navigate).not.toHaveBeenCalled();
  });
});

describe('wait', () => {
  it('should_reject_immediately_when_already_aborted', async () => {
    const controller = new AbortController();
    controller.abort();
    await expect(wait(1_000, controller.signal)).rejects.toMatchObject({ code: 'ABORTED' });
  });

  it('should_reject_when_aborted_while_waiting', async () => {
    const controller = new AbortController();
    const pending = wait(60_000, controller.signal);
    controller.abort();
    await expect(pending).rejects.toMatchObject({ code: 'ABORTED' });
  });

  it('should_resolve_after_the_delay', async () => {
    await expect(wait(1)).resolves.toBeUndefined();
  });
});
