import { http, HttpResponse } from 'msw';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { getAccessToken, getCredentialsClock, getRefreshToken } from '@/shared/store/session';
import {
  adminProfileFixture,
  customerProfileFixture,
  identityError,
  identityHandlers,
  identityUrls,
  tokenFixture,
} from '@/shared/test/handlers/identity';
import { server } from '@/shared/test/server';
import {
  resetSession,
  startTestSession,
  testAdminProfile,
  testCredentials,
  testCustomerProfile,
} from '@/shared/test/session';
import { ApiError } from '../errors';
import { setSessionNavigator } from '../unauthorized';
import { signIn } from './signIn';

const NOW = new Date('2026-11-30T10:00:00Z').getTime();
const input = { email: 'customer@example.test', password: 'fake password 1' };

let navigate: ReturnType<typeof vi.fn<(to: string) => Promise<void>>>;

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(NOW);
  navigate = vi.fn<(to: string) => Promise<void>>(() => Promise.resolve());
  setSessionNavigator(navigate);
  server.use(...identityHandlers);
});

afterEach(() => {
  resetSession();
  vi.useRealTimers();
});

async function failure(promise: Promise<unknown>): Promise<ApiError> {
  try {
    await promise;
  } catch (error) {
    if (error instanceof ApiError) return error;
    throw error;
  }
  throw new Error('expected sign-in to fail');
}

function expectNoSession() {
  expect(getAccessToken()).toBeNull();
  expect(getRefreshToken()).toBeNull();
  expect(getCredentialsClock()).toBeNull();
}

/** Holds `GET /users/me` until `release()`; `requested` resolves when it arrives. */
function holdMe(body: object = customerProfileFixture) {
  let release: () => void = () => undefined;
  let markRequested: () => void = () => undefined;
  const released = new Promise<void>((resolve) => {
    release = resolve;
  });
  const requested = new Promise<void>((resolve) => {
    markRequested = resolve;
  });
  server.use(
    http.get(identityUrls.me, async () => {
      markRequested();
      await released;
      return HttpResponse.json(body);
    }),
  );
  return { requested, release };
}

describe('signIn', () => {
  it('should_log_in_then_confirm_the_profile_with_the_new_token_then_start_the_session', async () => {
    const calls: string[] = [];
    let meAuthorization: string | null = null;
    server.use(
      http.post(identityUrls.login, () => {
        calls.push('login');
        return HttpResponse.json(tokenFixture);
      }),
      http.get(identityUrls.me, ({ request }) => {
        calls.push('me');
        meAuthorization = request.headers.get('Authorization');
        return HttpResponse.json(customerProfileFixture);
      }),
    );

    const profile = await signIn(input);

    expect(calls).toEqual(['login', 'me']);
    expect(meAuthorization).toBe('Bearer fake-access-token-1');
    expect(profile).toEqual(testCustomerProfile);
    expect(getAccessToken()).toBe('fake-access-token-1');
    expect(getRefreshToken()).toBe('fake-refresh-token-1');
    expect(getCredentialsClock()).toEqual({
      expiresAt: NOW + 900_000,
      renewAt: NOW + 900_000 - 60_000,
    });
  });

  it('should_return_the_profile_and_never_a_token', async () => {
    const profile = await signIn(input);
    expect(JSON.stringify(profile)).not.toMatch(/fake-(access|refresh)-token/);
  });

  it('should_renew_halfway_when_the_token_lives_less_than_two_minutes', async () => {
    server.use(
      http.post(identityUrls.login, () => HttpResponse.json({ ...tokenFixture, expiresIn: 60 })),
    );
    await signIn(input);
    expect(getCredentialsClock()).toEqual({ expiresAt: NOW + 60_000, renewAt: NOW + 30_000 });
  });

  it('should_trim_the_email_and_keep_the_password_exactly_as_typed', async () => {
    let sent: unknown;
    server.use(
      http.post(identityUrls.login, async ({ request }) => {
        sent = await request.json();
        return HttpResponse.json(tokenFixture);
      }),
    );
    await signIn({ email: '  customer@example.test ', password: ' fake password 1 ' });
    expect(sent).toEqual({ email: 'customer@example.test', password: ' fake password 1 ' });
  });

  it('should_reject_a_login_401_without_calling_the_central_handler', async () => {
    let meCalls = 0;
    server.use(
      identityError('login', 401),
      http.get(identityUrls.me, () => {
        meCalls++;
        return HttpResponse.json(customerProfileFixture);
      }),
    );
    const error = await failure(signIn(input));
    expect(error.messageKey).toBe('unauthorized');
    expect(meCalls).toBe(0);
    expect(navigate).not.toHaveBeenCalled();
    expectNoSession();
  });

  it.each([
    ['a network failure', identityError('me', 'network'), 'network'],
    ['a server error', identityError('me', 500), 'server'],
    ['a 401', identityError('me', 401), 'unauthorized'],
    ['a 403', identityError('me', 403), 'forbidden'],
    [
      'an invalid body',
      http.get(identityUrls.me, () => HttpResponse.json({ ...customerProfileFixture, id: 1 })),
      'invalidResponse',
    ],
  ])(
    'should_start_no_session_when_the_profile_check_fails_with_%s',
    async (_label, handler, key) => {
      server.use(handler);
      const error = await failure(signIn(input));
      expect(error.messageKey).toBe(key);
      expect(navigate).not.toHaveBeenCalled();
      expectNoSession();
    },
  );

  it('should_start_nothing_when_aborted_before_the_profile_arrives', async () => {
    const me = holdMe();
    const controller = new AbortController();
    const pending = failure(signIn(input, controller.signal));
    await me.requested;
    controller.abort();
    me.release();
    const error = await pending;
    expect(error.code).toBe('ABORTED');
    expectNoSession();
  });

  it('should_start_nothing_when_aborted_before_login', async () => {
    const controller = new AbortController();
    controller.abort();
    const error = await failure(signIn(input, controller.signal));
    expect(error.code).toBe('ABORTED');
    expectNoSession();
  });

  it('should_discard_the_result_when_another_session_started_meanwhile', async () => {
    const me = holdMe();
    const pending = failure(signIn(input));
    await me.requested;
    startTestSession(testAdminProfile, testCredentials({ accessToken: 'fake-other-token' }));
    me.release();
    const error = await pending;
    expect(error.code).toBe('ABORTED');
    expect(getAccessToken()).toBe('fake-other-token');
  });

  it('should_keep_only_documented_roles', async () => {
    server.use(
      http.get(identityUrls.me, () =>
        HttpResponse.json({ ...adminProfileFixture, roles: ['ADMIN', 'AUDITOR'] }),
      ),
    );
    const profile = await signIn(input);
    expect(profile.roles).toEqual(['ADMIN']);
    expect(profile).not.toHaveProperty('customerId');
  });
});
