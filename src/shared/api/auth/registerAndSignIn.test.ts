import { http, HttpResponse } from 'msw';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { getAccessToken, getCredentialsClock } from '@/shared/store/session';
import {
  identityError,
  identityHandlers,
  identityUrls,
  registeredFixture,
  tokenFixture,
} from '@/shared/test/handlers/identity';
import { server } from '@/shared/test/server';
import { resetSession, testCustomerProfile } from '@/shared/test/session';
import { RegisterAndSignInError, registerAndSignIn } from './registerAndSignIn';

const input = {
  name: '  Ada Lovelace ',
  email: ' customer@example.test  ',
  password: ' fake password 1 ',
};

async function failure(promise: Promise<unknown>): Promise<RegisterAndSignInError> {
  try {
    await promise;
  } catch (error) {
    if (error instanceof RegisterAndSignInError) return error;
    throw error;
  }
  throw new Error('expected registerAndSignIn to fail');
}

beforeEach(() => {
  server.use(...identityHandlers);
});

afterEach(() => {
  resetSession();
});

describe('registerAndSignIn', () => {
  it('should_register_then_sign_in_with_the_same_trimmed_credentials', async () => {
    const bodies: { path: string; body: unknown }[] = [];
    server.use(
      http.post(identityUrls.register, async ({ request }) => {
        bodies.push({ path: 'register', body: await request.json() });
        return HttpResponse.json(registeredFixture, { status: 201 });
      }),
      http.post(identityUrls.login, async ({ request }) => {
        bodies.push({ path: 'login', body: await request.json() });
        return HttpResponse.json(tokenFixture);
      }),
    );

    const profile = await registerAndSignIn(input);

    expect(bodies).toEqual([
      {
        path: 'register',
        body: {
          email: 'customer@example.test',
          name: 'Ada Lovelace',
          password: ' fake password 1 ',
        },
      },
      { path: 'login', body: { email: 'customer@example.test', password: ' fake password 1 ' } },
    ]);
    expect(profile).toEqual(testCustomerProfile);
    expect(getAccessToken()).toBe('fake-access-token-1');
  });

  it.each([
    [409, 'conflict'],
    [400, 'badRequest'],
    [429, 'rateLimited'],
    ['network', 'network'],
  ] as const)(
    'should_reject_at_the_register_stage_on_%s_and_never_log_in',
    async (status, messageKey) => {
      let logins = 0;
      server.use(
        identityError('register', status),
        http.post(identityUrls.login, () => {
          logins++;
          return HttpResponse.json(tokenFixture);
        }),
      );
      const error = await failure(registerAndSignIn(input));
      expect(error.stage).toBe('register');
      expect(error.error.messageKey).toBe(messageKey);
      expect(logins).toBe(0);
      expect(getCredentialsClock()).toBeNull();
    },
  );

  it('should_reject_at_the_sign_in_stage_when_login_fails_after_registering', async () => {
    server.use(identityError('login', 500));
    const error = await failure(registerAndSignIn(input));
    expect(error.stage).toBe('signIn');
    expect(error.error.messageKey).toBe('server');
    expect(getAccessToken()).toBeNull();
  });

  it('should_start_nothing_when_aborted_before_completion', async () => {
    const controller = new AbortController();
    server.use(
      http.post(identityUrls.register, () => {
        controller.abort();
        return HttpResponse.json(registeredFixture, { status: 201 });
      }),
    );
    const error = await failure(registerAndSignIn(input, controller.signal));
    expect(error.error.messageKey).toBe('aborted');
    expect(getAccessToken()).toBeNull();
    expect(getCredentialsClock()).toBeNull();
  });
});
