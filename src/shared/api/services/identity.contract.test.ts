import { delay, http, HttpResponse } from 'msw';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { logger } from '@/shared/lib/logger';
import { getAccessToken } from '@/shared/store/session';
import {
  adminProfileFixture,
  customerProfileFixture,
  identityError,
  identityHandlers,
  identityUrls,
  registeredFixture,
  rotatedTokenFixture,
  tokenFixture,
} from '@/shared/test/handlers/identity';
import { server } from '@/shared/test/server';
import { resetSession, startTestSession } from '@/shared/test/session';
import { ApiError } from '../errors';
import { setSessionNavigator } from '../unauthorized';
import {
  getMe,
  login,
  logout,
  meResponseSchema,
  refresh,
  register,
  registerResponseSchema,
  tokenResponseSchema,
  toSessionProfile,
} from './identity';

/**
 * Contract tests: the schemas accept exactly what `ecommerce-identity/README.md` documents
 * (specs/001-app-shell-auth/contracts/identity-api.md) and the functions call it as documented.
 */

let navigate: ReturnType<typeof vi.fn<(to: string) => Promise<void>>>;

beforeEach(() => {
  navigate = vi.fn<(to: string) => Promise<void>>(() => Promise.resolve());
  setSessionNavigator(navigate);
});

afterEach(() => {
  resetSession();
  vi.restoreAllMocks();
});

async function failure(promise: Promise<unknown>): Promise<ApiError> {
  try {
    await promise;
  } catch (error) {
    if (error instanceof ApiError) return error;
    throw error;
  }
  throw new Error('expected the request to fail');
}

describe('tokenResponseSchema', () => {
  it('should_accept_the_documented_token_response', () => {
    expect(tokenResponseSchema.parse(tokenFixture)).toEqual(tokenFixture);
  });

  it('should_ignore_extra_fields', () => {
    expect(tokenResponseSchema.parse({ ...tokenFixture, scope: 'fake' })).toEqual(tokenFixture);
  });

  it.each([
    ['a token type other than Bearer', { ...tokenFixture, tokenType: 'MAC' }],
    ['a zero expiresIn', { ...tokenFixture, expiresIn: 0 }],
    ['a negative expiresIn', { ...tokenFixture, expiresIn: -5 }],
    ['an empty access token', { ...tokenFixture, accessToken: '' }],
    ['a missing refresh token', { ...tokenFixture, refreshToken: undefined }],
    ['a mistyped expiresIn', { ...tokenFixture, expiresIn: '900' }],
  ])('should_reject_%s', (_label, body) => {
    expect(tokenResponseSchema.safeParse(body).success).toBe(false);
  });
});

describe('registerResponseSchema', () => {
  it('should_accept_the_documented_register_response', () => {
    expect(registerResponseSchema.parse(registeredFixture)).toEqual(registeredFixture);
  });

  it('should_reject_a_response_without_customer_id', () => {
    const body = { ...registeredFixture, customerId: undefined };
    expect(registerResponseSchema.safeParse(body).success).toBe(false);
  });
});

describe('meResponseSchema', () => {
  it('should_accept_a_customer_profile', () => {
    expect(meResponseSchema.parse(customerProfileFixture)).toEqual(customerProfileFixture);
  });

  it('should_accept_a_profile_without_customer_id', () => {
    expect(meResponseSchema.parse(adminProfileFixture)).toEqual(adminProfileFixture);
  });

  it('should_accept_an_unknown_role_string', () => {
    const body = { ...customerProfileFixture, roles: ['CUSTOMER', 'AUDITOR'] };
    expect(meResponseSchema.parse(body).roles).toEqual(['CUSTOMER', 'AUDITOR']);
  });

  it.each([
    ['a missing id', { ...customerProfileFixture, id: undefined }],
    ['mistyped roles', { ...customerProfileFixture, roles: 'CUSTOMER' }],
    ['a missing status', { ...customerProfileFixture, status: undefined }],
  ])('should_reject_%s', (_label, body) => {
    expect(meResponseSchema.safeParse(body).success).toBe(false);
  });
});

describe('toSessionProfile', () => {
  it('should_map_a_customer_profile', () => {
    expect(toSessionProfile(meResponseSchema.parse(customerProfileFixture))).toEqual({
      userId: 'user-fake-1',
      name: 'Ada Lovelace',
      email: 'customer@example.test',
      roles: ['CUSTOMER'],
      customerId: 'customer-fake-1',
    });
  });

  it('should_map_an_admin_profile_without_customer_id', () => {
    const profile = toSessionProfile(meResponseSchema.parse(adminProfileFixture));
    expect(profile.roles).toEqual(['ADMIN']);
    expect(profile).not.toHaveProperty('customerId');
  });

  it('should_drop_unknown_roles_and_log_only_their_count', () => {
    const warn = vi.spyOn(logger, 'warn');
    const me = meResponseSchema.parse({
      ...customerProfileFixture,
      roles: ['CUSTOMER', 'AUDITOR', 'ADMIN', 'OWNER'],
    });
    expect(toSessionProfile(me).roles).toEqual(['CUSTOMER', 'ADMIN']);
    expect(warn).toHaveBeenCalledTimes(1);
    expect(warn).toHaveBeenCalledWith(expect.any(String), { unknownRoles: 2 });
    expect(JSON.stringify(warn.mock.calls)).not.toMatch(/AUDITOR|OWNER|example\.test|Ada/);
  });

  it('should_not_log_when_every_role_is_known', () => {
    const warn = vi.spyOn(logger, 'warn');
    toSessionProfile(meResponseSchema.parse(customerProfileFixture));
    expect(warn).not.toHaveBeenCalled();
  });
});

describe('identity endpoints', () => {
  beforeEach(() => {
    server.use(...identityHandlers);
  });

  it('should_log_in_with_exactly_email_and_password_and_no_bearer', async () => {
    startTestSession();
    let sent: unknown;
    let authorization: string | null = 'unset';
    server.use(
      http.post(identityUrls.login, async ({ request }) => {
        sent = await request.json();
        authorization = request.headers.get('Authorization');
        return HttpResponse.json(tokenFixture);
      }),
    );
    const body = { email: 'customer@example.test', password: 'fake password', extra: 'x' };
    await expect(login(body)).resolves.toEqual(tokenFixture);
    expect(sent).toEqual({ email: 'customer@example.test', password: 'fake password' });
    expect(authorization).toBeNull();
  });

  it('should_return_a_login_401_to_the_caller_without_ending_a_session', async () => {
    startTestSession();
    server.use(identityError('login', 401));
    const error = await failure(login({ email: 'customer@example.test', password: 'x' }));
    expect(error.messageKey).toBe('unauthorized');
    expect(getAccessToken()).toBe('fake-access-token-1');
    expect(navigate).not.toHaveBeenCalled();
  });

  it('should_never_retry_login', async () => {
    let calls = 0;
    server.use(
      http.post(identityUrls.login, () => {
        calls++;
        return new HttpResponse(null, { status: 503 });
      }),
    );
    await failure(login({ email: 'customer@example.test', password: 'x' }));
    expect(calls).toBe(1);
  });

  it('should_reject_an_invalid_login_body_as_invalid_response', async () => {
    server.use(
      http.post(identityUrls.login, () => HttpResponse.json({ ...tokenFixture, expiresIn: 0 })),
    );
    const error = await failure(login({ email: 'customer@example.test', password: 'x' }));
    expect(error.code).toBe('INVALID_RESPONSE');
  });

  it('should_register_with_exactly_email_name_and_password', async () => {
    let sent: unknown;
    server.use(
      http.post(identityUrls.register, async ({ request }) => {
        sent = await request.json();
        return HttpResponse.json(registeredFixture, { status: 201 });
      }),
    );
    await expect(
      register({ email: 'customer@example.test', name: 'Ada Lovelace', password: 'fake pass 1' }),
    ).resolves.toEqual(registeredFixture);
    expect(sent).toEqual({
      email: 'customer@example.test',
      name: 'Ada Lovelace',
      password: 'fake pass 1',
    });
  });

  it('should_return_a_register_409_as_a_conflict', async () => {
    server.use(identityError('register', 409));
    const error = await failure(
      register({ email: 'customer@example.test', name: 'Ada', password: 'fake pass 1' }),
    );
    expect(error.messageKey).toBe('conflict');
  });

  it('should_get_me_with_an_explicit_bearer_and_return_a_401_to_the_caller', async () => {
    startTestSession();
    let authorization: string | null = null;
    server.use(
      http.get(identityUrls.me, ({ request }) => {
        authorization = request.headers.get('Authorization');
        return HttpResponse.json({ message: 'fake error' }, { status: 401 });
      }),
    );
    const error = await failure(getMe({ bearer: 'fake-pending-token' }));
    expect(authorization).toBe('Bearer fake-pending-token');
    expect(error.messageKey).toBe('unauthorized');
    expect(navigate).not.toHaveBeenCalled();
  });

  it('should_get_me_in_session_mode_with_the_session_token', async () => {
    startTestSession();
    let authorization: string | null = null;
    server.use(
      http.get(identityUrls.me, ({ request }) => {
        authorization = request.headers.get('Authorization');
        return HttpResponse.json(adminProfileFixture);
      }),
    );
    await expect(getMe('session')).resolves.toEqual(adminProfileFixture);
    expect(authorization).toBe('Bearer fake-access-token-1');
  });

  it('should_retry_get_me_as_a_safe_read', async () => {
    let calls = 0;
    server.use(
      http.get(identityUrls.me, () => {
        calls++;
        return calls === 1
          ? new HttpResponse(null, { status: 503 })
          : HttpResponse.json(customerProfileFixture);
      }),
    );
    await expect(getMe({ bearer: 'fake-pending-token' })).resolves.toEqual(customerProfileFixture);
    expect(calls).toBe(2);
  });

  it('should_reject_a_mistyped_profile_as_invalid_response', async () => {
    server.use(
      http.get(identityUrls.me, () =>
        HttpResponse.json({ ...customerProfileFixture, roles: 'CUSTOMER' }),
      ),
    );
    const error = await failure(getMe({ bearer: 'fake-pending-token' }));
    expect(error.code).toBe('INVALID_RESPONSE');
  });

  it('should_refresh_with_exactly_the_refresh_token_and_never_retry', async () => {
    let sent: unknown;
    let calls = 0;
    let authorization: string | null = 'unset';
    server.use(
      http.post(identityUrls.refresh, async ({ request }) => {
        calls++;
        sent = await request.json();
        authorization = request.headers.get('Authorization');
        return new HttpResponse(null, { status: 503 });
      }),
    );
    startTestSession();
    await failure(refresh('fake-refresh-token-1'));
    expect(calls).toBe(1);
    expect(sent).toEqual({ refreshToken: 'fake-refresh-token-1' });
    expect(authorization).toBeNull();
  });

  it('should_return_the_rotated_tokens_on_refresh', async () => {
    await expect(refresh('fake-refresh-token-1')).resolves.toEqual(rotatedTokenFixture);
  });

  it('should_return_a_refresh_401_to_the_caller', async () => {
    startTestSession();
    server.use(identityError('refresh', 401));
    const error = await failure(refresh('fake-refresh-token-1'));
    expect(error.messageKey).toBe('unauthorized');
    expect(navigate).not.toHaveBeenCalled();
  });

  it('should_log_out_with_the_refresh_token_and_no_bearer', async () => {
    startTestSession();
    let sent: unknown;
    let authorization: string | null = 'unset';
    server.use(
      http.post(identityUrls.logout, async ({ request }) => {
        sent = await request.json();
        authorization = request.headers.get('Authorization');
        return new HttpResponse(null, { status: 204 });
      }),
    );
    await expect(logout('fake-refresh-token-1')).resolves.toBeUndefined();
    expect(sent).toEqual({ refreshToken: 'fake-refresh-token-1' });
    expect(authorization).toBeNull();
  });

  it('should_keep_a_logout_running_after_the_session_ends', async () => {
    startTestSession();
    let release: () => void = () => undefined;
    const released = new Promise<void>((resolve) => {
      release = resolve;
    });
    server.use(
      http.post(identityUrls.logout, async () => {
        await released;
        return new HttpResponse(null, { status: 204 });
      }),
    );
    const pending = logout('fake-refresh-token-1');
    resetSession();
    release();
    await expect(pending).resolves.toBeUndefined();
  });

  it('should_time_out_a_logout_after_five_seconds', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    try {
      server.use(
        http.post(identityUrls.logout, async () => {
          await delay('infinite');
          return new HttpResponse(null, { status: 204 });
        }),
      );
      const pending = failure(logout('fake-refresh-token-1'));
      await vi.advanceTimersByTimeAsync(4_999);
      let settled = false;
      void pending.then(() => {
        settled = true;
      });
      await Promise.resolve();
      expect(settled).toBe(false);
      await vi.advanceTimersByTimeAsync(1);
      await expect(pending).resolves.toMatchObject({ code: 'TIMEOUT' });
    } finally {
      vi.useRealTimers();
    }
  });

  it('should_never_retry_logout', async () => {
    let calls = 0;
    server.use(
      http.post(identityUrls.logout, () => {
        calls++;
        return new HttpResponse(null, { status: 503 });
      }),
    );
    await failure(logout('fake-refresh-token-1'));
    expect(calls).toBe(1);
  });
});
