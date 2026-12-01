import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { getAccessToken, getSessionSignal, onSessionEnd } from '@/shared/store/session';
import { useUiStore } from '@/shared/store/ui';
import { resetSession, startTestSession } from '@/shared/test/session';
import {
  endSession,
  handleUnauthorized,
  REGISTER_PATH,
  setSessionNavigator,
  SIGN_IN_PATH,
  signInUrl,
} from './unauthorized';

type Navigator = (to: string) => Promise<void>;

let navigate: ReturnType<typeof vi.fn<Navigator>>;

beforeEach(() => {
  navigate = vi.fn<Navigator>(() => Promise.resolve());
  setSessionNavigator(navigate);
  window.history.replaceState(null, '', '/orders?page=2#top');
});

afterEach(() => {
  resetSession();
  useUiStore.setState({ signInNotice: null });
});

/** A navigator that resolves only when the test says so. */
function deferredNavigator() {
  let finish: () => void = () => undefined;
  const pending = new Promise<void>((resolve) => {
    finish = resolve;
  });
  const fn = vi.fn<Navigator>(() => pending);
  return { fn, finish };
}

describe('endSession', () => {
  it('should_act_once_for_concurrent_unauthorized_responses', async () => {
    startTestSession();
    handleUnauthorized();
    handleUnauthorized();
    handleUnauthorized();
    await vi.waitFor(() => {
      expect(navigate).toHaveBeenCalledTimes(1);
    });
    await endSession('expired');
    expect(navigate).toHaveBeenCalledTimes(1);
  });

  it('should_do_nothing_without_an_active_session', async () => {
    await endSession('unauthorized');
    expect(navigate).not.toHaveBeenCalled();
    expect(useUiStore.getState().signInNotice).toBeNull();
  });

  it('should_drop_credentials_before_awaiting_the_navigator', async () => {
    startTestSession();
    const signal = getSessionSignal();
    let tokenDuringNavigation: string | null = 'unset';
    setSessionNavigator(() => {
      tokenDuringNavigation = getAccessToken();
      return Promise.resolve();
    });
    await endSession('unauthorized');
    expect(tokenDuringNavigation).toBeNull();
    expect(signal?.aborted).toBe(true);
  });

  it.each(['unauthorized', 'expired'] as const)(
    'should_send_%s_sessions_to_sign_in_with_the_return_path_and_a_notice',
    async (reason) => {
      startTestSession();
      await endSession(reason);
      expect(navigate).toHaveBeenCalledWith('/sign-in?returnTo=%2Forders%3Fpage%3D2%23top');
      expect(useUiStore.getState().signInNotice).toEqual({ kind: 'sessionEnded' });
    },
  );

  it('should_send_a_signed_out_person_home_without_a_notice', async () => {
    useUiStore.setState({ signInNotice: { kind: 'sessionEnded' } });
    startTestSession();
    await endSession('signedOut');
    expect(navigate).toHaveBeenCalledWith('/');
    expect(useUiStore.getState().signInNotice).toBeNull();
  });

  it('should_clear_the_view_only_after_navigation_finishes', async () => {
    const listener = vi.fn();
    const unsubscribe = onSessionEnd(listener);
    const { fn, finish } = deferredNavigator();
    setSessionNavigator(fn);
    startTestSession();
    const ending = endSession('signedOut');
    await vi.waitFor(() => {
      expect(fn).toHaveBeenCalledTimes(1);
    });
    expect(listener).not.toHaveBeenCalled();
    finish();
    await ending;
    expect(listener).toHaveBeenCalledTimes(1);
    unsubscribe();
  });

  it('should_still_clear_the_view_when_navigation_fails', async () => {
    const listener = vi.fn();
    const unsubscribe = onSessionEnd(listener);
    setSessionNavigator(() => Promise.reject(new Error('navigation failed')));
    startTestSession();
    await expect(endSession('unauthorized')).resolves.toBeUndefined();
    expect(listener).toHaveBeenCalledTimes(1);
    unsubscribe();
  });
});

describe('signInUrl', () => {
  it('should_omit_the_return_path_for_home', () => {
    expect(signInUrl('/')).toBe('/sign-in');
  });

  it('should_keep_query_and_hash_encoded', () => {
    expect(signInUrl('/orders?page=2#top')).toBe('/sign-in?returnTo=%2Forders%3Fpage%3D2%23top');
  });

  it('should_drop_an_unsafe_return_path', () => {
    expect(signInUrl('https://evil.example')).toBe('/sign-in');
  });

  it('should_name_the_auth_routes', () => {
    expect(SIGN_IN_PATH).toBe('/sign-in');
    expect(REGISTER_PATH).toBe('/register');
  });
});
