import { act, renderHook } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { clearSession, getAccessToken, hasRole, startSession, useSession } from './session';

const profile = { userId: 'user-fake-1', roles: ['CUSTOMER'] as const, customerId: 'cust-fake-1' };

afterEach(() => {
  clearSession();
});

describe('session store', () => {
  it('should_hold_the_token_in_memory_after_sign_in', () => {
    startSession('fake-token', profile);
    expect(getAccessToken()).toBe('fake-token');
  });

  it('should_expose_the_profile_but_not_the_token_to_components', () => {
    const { result } = renderHook(() => useSession());
    expect(result.current).toEqual({ isAuthenticated: false, profile: null });
    act(() => {
      startSession('fake-token', profile);
    });
    expect(result.current).toEqual({ isAuthenticated: true, profile });
    expect(JSON.stringify(result.current)).not.toContain('fake-token');
  });

  it('should_report_clearing_only_once', () => {
    startSession('fake-token', profile);
    expect(clearSession()).toBe(true);
    expect(clearSession()).toBe(false);
    expect(getAccessToken()).toBeNull();
  });

  it('should_never_write_the_session_to_browser_storage', () => {
    startSession('fake-token', profile);
    expect(window.localStorage.length).toBe(0);
    expect(window.sessionStorage.length).toBe(0);
  });
});

describe('hasRole', () => {
  it('should_check_the_verified_roles', () => {
    expect(hasRole(profile, 'CUSTOMER')).toBe(true);
    expect(hasRole(profile, 'ADMIN')).toBe(false);
    expect(hasRole(null, 'CUSTOMER')).toBe(false);
  });
});
