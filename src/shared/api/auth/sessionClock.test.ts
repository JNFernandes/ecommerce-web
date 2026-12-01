import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { logger } from '@/shared/lib/logger';
import { getCredentialsClock, getRefreshToken } from '@/shared/store/session';
import { rotatedTokenFixture } from '@/shared/test/handlers/identity';
import { resetSession, startTestSession, testCredentials } from '@/shared/test/session';
import { ApiError, type ApiMessageKey } from '../errors';
import { refresh, type TokenResponse } from '../services/identity';
import { endSession, handleUnauthorized, setSessionNavigator } from '../unauthorized';
import { checkClock, credentialsFrom, renew, startClock, stopClock } from './sessionClock';

vi.mock('../services/identity', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../services/identity')>();
  return { ...actual, refresh: vi.fn<typeof actual.refresh>() };
});

vi.mock('../unauthorized', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../unauthorized')>();
  return {
    ...actual,
    endSession: vi.fn(actual.endSession),
    handleUnauthorized: vi.fn(actual.handleUnauthorized),
  };
});

const NOW = new Date('2026-11-30T10:00:00Z').getTime();
const MINUTE = 60_000;
const refreshMock = vi.mocked(refresh);
const endSessionMock = vi.mocked(endSession);
const handleUnauthorizedMock = vi.mocked(handleUnauthorized);

/** A session of 15 minutes from now, renewing at 14 minutes, with its clock running. */
function startClockedSession(): number {
  const epoch = startTestSession(undefined, credentialsFrom({ ...rotatedTokenFixture }, NOW));
  startClock(epoch);
  return epoch;
}

function deferred<T>() {
  let resolve: (value: T) => void = () => undefined;
  let reject: (error: unknown) => void = () => undefined;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

function apiError(status: number, code: string, messageKey: ApiMessageKey): ApiError {
  return new ApiError({ status, code, messageKey });
}

const tokens3: TokenResponse = {
  accessToken: 'fake-access-token-3',
  refreshToken: 'fake-refresh-token-3',
  tokenType: 'Bearer',
  expiresIn: 900,
};

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'Date'] });
  vi.setSystemTime(NOW);
  setSessionNavigator(() => Promise.resolve());
  refreshMock.mockReset();
  endSessionMock.mockClear();
  handleUnauthorizedMock.mockClear();
});

afterEach(() => {
  stopClock();
  resetSession();
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe('credentialsFrom', () => {
  it('should_renew_a_minute_before_expiry_for_a_long_lifetime', () => {
    expect(credentialsFrom({ ...rotatedTokenFixture, expiresIn: 900 }, NOW)).toEqual({
      accessToken: 'fake-access-token-2',
      refreshToken: 'fake-refresh-token-2',
      expiresAt: NOW + 15 * MINUTE,
      renewAt: NOW + 14 * MINUTE,
    });
  });

  it('should_renew_halfway_through_a_short_lifetime', () => {
    const credentials = credentialsFrom({ ...rotatedTokenFixture, expiresIn: 60 }, NOW);
    expect(credentials.expiresAt).toBe(NOW + MINUTE);
    expect(credentials.renewAt).toBe(NOW + 30_000);
  });
});

describe('session clock', () => {
  it('should_renew_once_at_renew_at', async () => {
    refreshMock.mockResolvedValue(tokens3);
    startClockedSession();
    await vi.advanceTimersByTimeAsync(14 * MINUTE - 1);
    expect(refreshMock).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1);
    expect(refreshMock).toHaveBeenCalledTimes(1);
    expect(refreshMock).toHaveBeenCalledWith('fake-refresh-token-2');
  });

  it('should_share_one_request_between_concurrent_triggers', async () => {
    const pending = deferred<TokenResponse>();
    refreshMock.mockReturnValue(pending.promise);
    startClockedSession();
    vi.setSystemTime(NOW + 14 * MINUTE);
    const first = renew();
    const second = renew();
    checkClock();
    pending.resolve(tokens3);
    await Promise.all([first, second]);
    expect(refreshMock).toHaveBeenCalledTimes(1);
  });

  it('should_replace_both_credentials_and_reschedule_after_a_renewal', async () => {
    refreshMock.mockResolvedValueOnce(tokens3).mockResolvedValueOnce({
      ...tokens3,
      accessToken: 'fake-access-token-4',
      refreshToken: 'fake-refresh-token-4',
    });
    startClockedSession();
    await vi.advanceTimersByTimeAsync(14 * MINUTE);
    expect(getRefreshToken()).toBe('fake-refresh-token-3');
    expect(getCredentialsClock()).toEqual({
      expiresAt: NOW + 29 * MINUTE,
      renewAt: NOW + 28 * MINUTE,
    });
    await vi.advanceTimersByTimeAsync(14 * MINUTE);
    expect(refreshMock).toHaveBeenCalledTimes(2);
    expect(refreshMock.mock.calls.map(([token]) => token)).toEqual([
      'fake-refresh-token-2',
      'fake-refresh-token-3',
    ]);
    expect(endSessionMock).not.toHaveBeenCalled();
  });

  it('should_end_the_session_as_unauthorized_when_the_refresh_is_refused', async () => {
    refreshMock.mockRejectedValue(apiError(401, 'UNAUTHORIZED', 'unauthorized'));
    startClockedSession();
    await vi.advanceTimersByTimeAsync(14 * MINUTE);
    expect(handleUnauthorizedMock).toHaveBeenCalledTimes(1);
    expect(getRefreshToken()).toBeNull();
  });

  it.each([
    ['server', apiError(500, 'INTERNAL', 'server')],
    ['rate limit', apiError(429, 'TOO_MANY_REQUESTS', 'rateLimited')],
    ['network', apiError(0, 'NETWORK', 'network')],
    ['timeout', apiError(0, 'TIMEOUT', 'timeout')],
    ['invalid body', apiError(200, 'INVALID_RESPONSE', 'invalidResponse')],
  ])(
    'should_keep_the_session_without_retrying_then_expire_it_after_a_%s_failure',
    async (_label, error) => {
      const warn = vi.spyOn(logger, 'warn');
      refreshMock.mockRejectedValue(error);
      startClockedSession();
      await vi.advanceTimersByTimeAsync(14 * MINUTE);
      expect(warn).toHaveBeenCalledWith('session renewal failed', { status: error.status });
      expect(getRefreshToken()).toBe('fake-refresh-token-2');
      expect(endSessionMock).not.toHaveBeenCalled();

      window.dispatchEvent(new Event('focus'));
      await vi.advanceTimersByTimeAsync(MINUTE - 1);
      expect(refreshMock).toHaveBeenCalledTimes(1);
      expect(endSessionMock).not.toHaveBeenCalled();

      await vi.advanceTimersByTimeAsync(1);
      expect(endSessionMock).toHaveBeenCalledWith('expired');
      expect(refreshMock).toHaveBeenCalledTimes(1);
      expect(JSON.stringify(warn.mock.calls)).not.toContain('fake-');
    },
  );

  it('should_renew_on_visibility_change_after_the_tab_was_throttled_past_renew_at', async () => {
    refreshMock.mockResolvedValue(tokens3);
    startClockedSession();
    vi.setSystemTime(NOW + 14 * MINUTE + 10_000);
    document.dispatchEvent(new Event('visibilitychange'));
    await vi.advanceTimersByTimeAsync(0);
    expect(refreshMock).toHaveBeenCalledTimes(1);
  });

  it('should_expire_on_focus_after_the_tab_was_throttled_past_expires_at', async () => {
    startClockedSession();
    vi.setSystemTime(NOW + 16 * MINUTE);
    window.dispatchEvent(new Event('focus'));
    await vi.advanceTimersByTimeAsync(0);
    expect(endSessionMock).toHaveBeenCalledWith('expired');
    expect(refreshMock).not.toHaveBeenCalled();
  });

  it('should_do_nothing_on_focus_before_renew_at', async () => {
    startClockedSession();
    vi.setSystemTime(NOW + 5 * MINUTE);
    window.dispatchEvent(new Event('focus'));
    await vi.advanceTimersByTimeAsync(0);
    expect(refreshMock).not.toHaveBeenCalled();
    expect(endSessionMock).not.toHaveBeenCalled();
  });

  it('should_discard_a_renewal_that_returns_after_the_session_ended', async () => {
    const pending = deferred<TokenResponse>();
    refreshMock.mockReturnValue(pending.promise);
    startClockedSession();
    await vi.advanceTimersByTimeAsync(14 * MINUTE);
    expect(refreshMock).toHaveBeenCalledTimes(1);

    await endSession('signedOut');
    pending.resolve(tokens3);
    await vi.advanceTimersByTimeAsync(0);
    expect(getRefreshToken()).toBeNull();
    expect(getCredentialsClock()).toBeNull();
  });

  it('should_discard_a_refusal_that_returns_after_the_session_restarted', async () => {
    const pending = deferred<TokenResponse>();
    refreshMock.mockReturnValue(pending.promise);
    startClockedSession();
    await vi.advanceTimersByTimeAsync(14 * MINUTE);
    await endSession('signedOut');
    startTestSession(undefined, testCredentials());
    pending.reject(apiError(401, 'UNAUTHORIZED', 'unauthorized'));
    await vi.advanceTimersByTimeAsync(0);
    expect(handleUnauthorizedMock).not.toHaveBeenCalled();
    expect(getRefreshToken()).toBe('fake-refresh-token-1');
  });

  it('should_clear_its_timers_and_listeners_when_the_session_ends', async () => {
    startClockedSession();
    expect(vi.getTimerCount()).toBe(2);
    await endSession('signedOut');
    expect(vi.getTimerCount()).toBe(0);
    endSessionMock.mockClear();
    vi.setSystemTime(NOW + 16 * MINUTE);
    window.dispatchEvent(new Event('focus'));
    await vi.advanceTimersByTimeAsync(0);
    expect(endSessionMock).not.toHaveBeenCalled();
    expect(refreshMock).not.toHaveBeenCalled();
  });

  it('should_not_run_for_a_stale_epoch', async () => {
    const epoch = startTestSession();
    resetSession();
    startClock(epoch);
    expect(vi.getTimerCount()).toBe(0);
    await expect(renew()).resolves.toBeUndefined();
    expect(refreshMock).not.toHaveBeenCalled();
  });
});
