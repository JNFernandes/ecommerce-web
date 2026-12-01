import { http, HttpResponse } from 'msw';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { logger } from '@/shared/lib/logger';
import { getAccessToken, getRefreshToken, onSessionEnd } from '@/shared/store/session';
import { useUiStore } from '@/shared/store/ui';
import { identityError, identityUrls } from '@/shared/test/handlers/identity';
import { server } from '@/shared/test/server';
import { resetSession, startTestSession } from '@/shared/test/session';
import { apiRequest } from '../client';
import { ApiError } from '../errors';
import { setSessionNavigator } from '../unauthorized';
import { signOut } from './signOut';

let navigate: ReturnType<typeof vi.fn<(to: string) => Promise<void>>>;
let warn: ReturnType<typeof vi.fn<typeof logger.warn>>;
let ended: number;
let stopListening: () => void;

beforeEach(() => {
  navigate = vi.fn<(to: string) => Promise<void>>(() => Promise.resolve());
  setSessionNavigator(navigate);
  warn = vi.spyOn(logger, 'warn');
  ended = 0;
  stopListening = onSessionEnd(() => {
    ended += 1;
  });
  window.history.replaceState(null, '', '/orders?page=2');
});

afterEach(() => {
  stopListening();
  resetSession();
  vi.restoreAllMocks();
  useUiStore.getState().clearSignInNotice();
});

/** Records every logout request and holds its response until `release()`. */
function holdLogout() {
  const requests: { body: unknown; authorization: string | null }[] = [];
  let release: () => void = () => undefined;
  const released = new Promise<void>((resolve) => {
    release = resolve;
  });
  server.use(
    http.post(identityUrls.logout, async ({ request }) => {
      requests.push({
        body: await request.json(),
        authorization: request.headers.get('Authorization'),
      });
      await released;
      return new HttpResponse(null, { status: 204 });
    }),
  );
  return { requests, release };
}

describe('signOut', () => {
  it('should_end_the_session_locally_before_the_logout_request_resolves', async () => {
    startTestSession();
    const logout = holdLogout();
    await signOut();
    expect(getAccessToken()).toBeNull();
    expect(getRefreshToken()).toBeNull();
    expect(ended).toBe(1);
    expect(navigate).toHaveBeenCalledWith('/');
    await vi.waitFor(() => {
      expect(logout.requests).toHaveLength(1);
    });
    logout.release();
  });

  it('should_send_the_refresh_token_once_without_an_authorization_header', async () => {
    startTestSession();
    const logout = holdLogout();
    logout.release();
    await signOut();
    await vi.waitFor(() => {
      expect(logout.requests).toHaveLength(1);
    });
    expect(logout.requests[0]).toEqual({
      body: { refreshToken: 'fake-refresh-token-1' },
      authorization: null,
    });
  });

  it.each([500, 429, 'network'] as const)(
    'should_log_a_warning_with_the_status_only_and_never_retry_when_logout_fails_with_%s',
    async (failure) => {
      startTestSession();
      let calls = 0;
      server.use(
        http.post(identityUrls.logout, () => {
          calls += 1;
          return failure === 'network'
            ? HttpResponse.error()
            : HttpResponse.json({ message: 'fake error' }, { status: failure });
        }),
      );
      await expect(signOut()).resolves.toBeUndefined();
      await vi.waitFor(() => {
        expect(warn).toHaveBeenCalledWith('sign-out revocation failed', {
          status: failure === 'network' ? 0 : failure,
        });
      });
      // The client retries inside the call, before it rejects: one call at warn time means none.
      expect(calls).toBe(1);
      expect(JSON.stringify(warn.mock.calls)).not.toMatch(/fake-refresh-token|example\.test/);
    },
  );

  it('should_resolve_only_after_the_navigation_home_has_finished', async () => {
    startTestSession();
    server.use(identityError('logout', 500));
    let finishNavigation: () => void = () => undefined;
    navigate.mockImplementation(
      () =>
        new Promise<void>((resolve) => {
          finishNavigation = resolve;
        }),
    );
    let settled = false;
    const done = signOut().then(() => {
      settled = true;
    });
    await vi.waitFor(() => {
      expect(navigate).toHaveBeenCalledWith('/');
    });
    expect(settled).toBe(false);
    expect(getAccessToken()).toBeNull();
    expect(ended).toBe(0);
    finishNavigation();
    await done;
    expect(ended).toBe(1);
  });

  it('should_never_reject_when_navigation_fails', async () => {
    startTestSession();
    server.use(http.post(identityUrls.logout, () => new HttpResponse(null, { status: 204 })));
    navigate.mockRejectedValue(new Error('navigation failed'));
    await expect(signOut()).resolves.toBeUndefined();
    expect(ended).toBe(1);
  });

  it('should_do_nothing_when_no_session_is_active', async () => {
    let calls = 0;
    server.use(
      http.post(identityUrls.logout, () => {
        calls += 1;
        return new HttpResponse(null, { status: 204 });
      }),
    );
    await expect(signOut()).resolves.toBeUndefined();
    expect(calls).toBe(0);
    expect(navigate).not.toHaveBeenCalled();
  });

  it('should_not_set_the_session_ended_notice', async () => {
    startTestSession();
    server.use(http.post(identityUrls.logout, () => new HttpResponse(null, { status: 204 })));
    await signOut();
    expect(useUiStore.getState().signInNotice).toBeNull();
  });

  it('should_abort_in_flight_session_requests', async () => {
    startTestSession();
    server.use(
      http.post(identityUrls.logout, () => new HttpResponse(null, { status: 204 })),
      http.get('/api/orders', () => new Promise<never>(() => undefined)),
    );
    const pending = apiRequest('/orders').catch((error: unknown) => error);
    await Promise.resolve();
    await signOut();
    const error = await pending;
    expect(error).toBeInstanceOf(ApiError);
    expect((error as ApiError).code).toBe('ABORTED');
  });
});
