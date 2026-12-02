import { act, renderHook } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  beginEnd,
  finishEnd,
  getAccessToken,
  getCredentialsClock,
  getEpoch,
  getRefreshToken,
  getSessionSignal,
  hasRole,
  onSessionEnd,
  onSessionStart,
  replaceCredentials,
  startSession,
  useSession,
  type Credentials,
  type SessionProfile,
} from './session';

const profile: SessionProfile = {
  userId: 'user-fake-1',
  name: 'Ada Lovelace',
  email: 'customer@example.test',
  roles: ['CUSTOMER'],
  customerId: 'customer-fake-1',
};

const credentials: Credentials = {
  accessToken: 'fake-access-token-1',
  refreshToken: 'fake-refresh-token-1',
  expiresAt: 1_000_000,
  renewAt: 940_000,
};

function endFully(): void {
  const ended = beginEnd();
  if (ended) finishEnd(ended.epoch, 'signedOut');
}

afterEach(() => {
  endFully();
});

describe('session store', () => {
  it('should_start_an_active_session_with_a_new_epoch', () => {
    const before = getEpoch();
    const epoch = startSession(credentials, profile);
    expect(epoch).toBeGreaterThan(before);
    expect(getEpoch()).toBe(epoch);
    expect(getAccessToken()).toBe('fake-access-token-1');
    expect(getRefreshToken()).toBe('fake-refresh-token-1');
    expect(getSessionSignal()?.aborted).toBe(false);
  });

  it('should_drop_credentials_and_abort_requests_when_the_end_begins', () => {
    const epoch = startSession(credentials, profile);
    const signal = getSessionSignal();
    const ended = beginEnd();
    expect(ended).toEqual({ epoch: epoch + 1, refreshToken: 'fake-refresh-token-1' });
    expect(getEpoch()).toBe(epoch + 1);
    expect(getAccessToken()).toBeNull();
    expect(getRefreshToken()).toBeNull();
    expect(getCredentialsClock()).toBeNull();
    expect(signal?.aborted).toBe(true);
    expect(getSessionSignal()).toBeUndefined();
  });

  it('should_begin_the_end_only_once_and_only_from_active', () => {
    expect(beginEnd()).toBeNull();
    startSession(credentials, profile);
    expect(beginEnd()).not.toBeNull();
    expect(beginEnd()).toBeNull();
  });

  it('should_keep_the_profile_while_ending_and_clear_it_when_finished', () => {
    startSession(credentials, profile);
    const { result } = renderHook(() => useSession());
    let ended: ReturnType<typeof beginEnd> = null;
    act(() => {
      ended = beginEnd();
    });
    expect(result.current).toEqual({ isAuthenticated: false, status: 'ending', profile });
    act(() => {
      if (ended) finishEnd(ended.epoch, 'signedOut');
    });
    expect(result.current).toEqual({ isAuthenticated: false, status: 'signedOut', profile: null });
  });

  it('should_run_session_end_listeners_once_when_finished', () => {
    const listener = vi.fn();
    const unsubscribe = onSessionEnd(listener);
    startSession(credentials, profile);
    const ended = beginEnd();
    expect(listener).not.toHaveBeenCalled();
    if (ended) {
      finishEnd(ended.epoch, 'signedOut');
      finishEnd(ended.epoch, 'signedOut');
    }
    expect(listener).toHaveBeenCalledTimes(1);
    unsubscribe();
    startSession(credentials, profile);
    endFully();
    expect(listener).toHaveBeenCalledTimes(1);
  });

  it.each(['signedOut', 'unauthorized', 'expired'] as const)(
    'should_pass_the_%s_reason_to_session_end_listeners',
    (reason) => {
      const listener = vi.fn();
      const unsubscribe = onSessionEnd(listener);
      startSession(credentials, profile);
      const ended = beginEnd();
      if (ended) finishEnd(ended.epoch, reason);
      expect(listener).toHaveBeenCalledExactlyOnceWith(reason);
      unsubscribe();
    },
  );

  it('should_run_no_end_listener_for_a_stale_epoch', () => {
    const listener = vi.fn();
    const unsubscribe = onSessionEnd(listener);
    startSession(credentials, profile);
    const ended = beginEnd();
    if (ended) finishEnd(ended.epoch - 1, 'expired');
    expect(listener).not.toHaveBeenCalled();
    unsubscribe();
  });

  it('should_run_session_start_listeners_with_the_stored_profile', () => {
    let tokenWhenCalled: string | null = null;
    const listener = vi.fn(() => {
      tokenWhenCalled = getAccessToken();
    });
    const unsubscribe = onSessionStart(listener);
    startSession(credentials, profile);
    expect(listener).toHaveBeenCalledExactlyOnceWith(profile);
    // The session is already stored when listeners run.
    expect(tokenWhenCalled).toBe('fake-access-token-1');
    unsubscribe();
    endFully();
    startSession(credentials, profile);
    expect(listener).toHaveBeenCalledTimes(1);
  });

  it('should_keep_running_start_listeners_when_one_throws', () => {
    const second = vi.fn();
    const unsubscribeFirst = onSessionStart(() => {
      throw new Error('listener failed');
    });
    const unsubscribeSecond = onSessionStart(second);
    expect(() => startSession(credentials, profile)).not.toThrow();
    expect(second).toHaveBeenCalledTimes(1);
    unsubscribeFirst();
    unsubscribeSecond();
  });

  it('should_keep_running_listeners_when_one_throws', () => {
    const second = vi.fn();
    const unsubscribeFirst = onSessionEnd(() => {
      throw new Error('listener failed');
    });
    const unsubscribeSecond = onSessionEnd(second);
    startSession(credentials, profile);
    endFully();
    expect(second).toHaveBeenCalledTimes(1);
    unsubscribeFirst();
    unsubscribeSecond();
  });

  it('should_ignore_finishing_a_stale_epoch', () => {
    startSession(credentials, profile);
    const ended = beginEnd();
    if (!ended) throw new Error('expected the end to begin');
    finishEnd(ended.epoch - 1, 'signedOut');
    const { result } = renderHook(() => useSession());
    expect(result.current.status).toBe('ending');
    act(() => {
      finishEnd(ended.epoch, 'signedOut');
    });
    expect(result.current.status).toBe('signedOut');
  });

  it('should_replace_credentials_only_for_the_current_epoch', () => {
    const epoch = startSession(credentials, profile);
    const rotated: Credentials = {
      accessToken: 'fake-access-token-2',
      refreshToken: 'fake-refresh-token-2',
      expiresAt: 2_000_000,
      renewAt: 1_940_000,
    };
    expect(replaceCredentials(epoch - 1, rotated)).toBe(false);
    expect(getAccessToken()).toBe('fake-access-token-1');
    expect(replaceCredentials(epoch, rotated)).toBe(true);
    expect(getAccessToken()).toBe('fake-access-token-2');
    expect(getEpoch()).toBe(epoch);
    beginEnd();
    expect(replaceCredentials(epoch, credentials)).toBe(false);
    expect(getAccessToken()).toBeNull();
  });

  it('should_expose_the_credentials_clock', () => {
    expect(getCredentialsClock()).toBeNull();
    startSession(credentials, profile);
    expect(getCredentialsClock()).toEqual({ expiresAt: 1_000_000, renewAt: 940_000 });
  });

  it('should_expose_the_profile_but_never_a_token_to_components', () => {
    const { result } = renderHook(() => useSession());
    expect(result.current).toEqual({ isAuthenticated: false, status: 'signedOut', profile: null });
    act(() => {
      startSession(credentials, profile);
    });
    expect(result.current).toEqual({ isAuthenticated: true, status: 'active', profile });
    expect(JSON.stringify(result.current)).not.toContain('fake-access-token');
    expect(JSON.stringify(result.current)).not.toContain('fake-refresh-token');
  });

  it('should_never_write_the_session_to_browser_storage', () => {
    startSession(credentials, profile);
    expect(window.localStorage.length).toBe(0);
    expect(window.sessionStorage.length).toBe(0);
  });
});

describe('hasRole', () => {
  it('should_be_false_without_a_profile', () => {
    expect(hasRole(null, 'CUSTOMER')).toBe(false);
    expect(hasRole(null, 'ADMIN')).toBe(false);
  });

  it('should_check_each_verified_role', () => {
    expect(hasRole(profile, 'CUSTOMER')).toBe(true);
    expect(hasRole(profile, 'ADMIN')).toBe(false);
    const admin: SessionProfile = { ...profile, roles: ['ADMIN'], customerId: undefined };
    expect(hasRole(admin, 'ADMIN')).toBe(true);
    expect(hasRole(admin, 'CUSTOMER')).toBe(false);
  });
});
