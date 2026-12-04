import { describe, expect, it } from 'vitest';
import { ApiError, type ApiMessageKey } from '@/shared/api/errors';
import { authErrorReference, registerErrorCopy, signInErrorCopy } from './authErrors';

const CREDENTIALS = "That email and password don't match. Check them and try again.";
const UNREACHABLE = "We couldn't reach the service. Check your connection and try again.";
const OUR_SIDE = 'Something went wrong on our side. Try again in a moment.';
const RATE_LIMITED = 'Too many attempts. Wait a minute and try again.';

function apiError(messageKey: ApiMessageKey, status = 0): ApiError {
  return new ApiError({ status, code: `HTTP_${status}`, messageKey });
}

describe('signInErrorCopy', () => {
  it.each<[ApiMessageKey, string]>([
    ['unauthorized', CREDENTIALS],
    ['badRequest', CREDENTIALS],
    ['network', UNREACHABLE],
    ['timeout', UNREACHABLE],
    ['unavailable', UNREACHABLE],
    ['server', OUR_SIDE],
    ['invalidResponse', OUR_SIDE],
    ['forbidden', OUR_SIDE],
    ['conflict', OUR_SIDE],
    ['notFound', OUR_SIDE],
    ['rateLimited', RATE_LIMITED],
  ])('should_map_%s_to_its_copy', (key, copy) => {
    expect(signInErrorCopy(apiError(key))).toBe(copy);
  });

  it('should_show_nothing_for_an_aborted_request', () => {
    expect(signInErrorCopy(apiError('aborted'))).toBeNull();
  });

  it('should_show_nothing_without_an_error', () => {
    expect(signInErrorCopy(null)).toBeNull();
  });

  it('should_use_the_generic_copy_for_an_unexpected_error', () => {
    expect(signInErrorCopy(new Error('boom'))).toBe(OUR_SIDE);
  });
});

describe('registerErrorCopy', () => {
  it.each<[ApiMessageKey, string]>([
    ['badRequest', 'Check the details and try again.'],
    ['conflict', 'An account may already exist for this email.'],
    ['network', UNREACHABLE],
    ['timeout', UNREACHABLE],
    ['unavailable', UNREACHABLE],
    ['rateLimited', RATE_LIMITED],
    ['server', OUR_SIDE],
    ['invalidResponse', OUR_SIDE],
    ['unauthorized', OUR_SIDE],
  ])('should_map_%s_to_its_copy', (key, copy) => {
    expect(registerErrorCopy(apiError(key))).toBe(copy);
  });

  it('should_show_nothing_for_an_aborted_request_or_no_error', () => {
    expect(registerErrorCopy(apiError('aborted'))).toBeNull();
    expect(registerErrorCopy(undefined)).toBeNull();
  });

  it('should_use_the_generic_copy_for_an_unexpected_error', () => {
    expect(registerErrorCopy(new Error('boom'))).toBe(OUR_SIDE);
  });
});

describe('authErrorReference', () => {
  const withId = (messageKey: ApiMessageKey) =>
    new ApiError({ status: 500, code: 'HTTP_500', messageKey, requestId: 'req-fake-1' });

  it.each<ApiMessageKey>(['server', 'unavailable', 'invalidResponse', 'forbidden'])(
    'should_quote_the_reference_of_%s',
    (key) => {
      expect(authErrorReference(withId(key))).toBe('req-fake-1');
    },
  );

  it.each<ApiMessageKey>(['aborted', 'unauthorized', 'badRequest', 'conflict', 'rateLimited'])(
    'should_not_quote_a_reference_for_%s',
    (key) => {
      expect(authErrorReference(withId(key))).toBeUndefined();
    },
  );

  it('should_have_no_reference_without_an_api_error', () => {
    expect(authErrorReference(new Error('fake'))).toBeUndefined();
    expect(authErrorReference(null)).toBeUndefined();
  });
});
