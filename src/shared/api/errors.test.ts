import { describe, expect, it } from 'vitest';
import { errorFromResponse, messageKeyForStatus } from './errors';
import { signInUrl } from './unauthorized';

describe('messageKeyForStatus', () => {
  it.each([
    [400, 'badRequest'],
    [422, 'badRequest'],
    [401, 'unauthorized'],
    [403, 'forbidden'],
    [404, 'notFound'],
    [409, 'conflict'],
    [410, 'gone'],
    [413, 'tooLarge'],
    [429, 'rateLimited'],
    [502, 'unavailable'],
    [503, 'unavailable'],
    [504, 'unavailable'],
    [500, 'server'],
    [418, 'server'],
  ])('should_map_%i_to_%s', (status, key) => {
    expect(messageKeyForStatus(status)).toBe(key);
  });
});

describe('errorFromResponse', () => {
  it('should_ignore_bodies_without_a_documented_code', async () => {
    const error = await errorFromResponse(
      new Response(JSON.stringify({ statusCode: 403, message: 'forbidden' }), { status: 403 }),
    );
    expect(error).toMatchObject({ code: 'HTTP_403', requestId: undefined });
  });

  it('should_ignore_a_code_that_is_not_a_constant_name', async () => {
    const error = await errorFromResponse(
      new Response(JSON.stringify({ code: '<script>' }), { status: 400 }),
    );
    expect(error.code).toBe('HTTP_400');
  });

  it('should_ignore_a_non_numeric_retry_after', async () => {
    const error = await errorFromResponse(
      new Response('', {
        status: 429,
        headers: { 'Retry-After': 'Wed, 21 Oct 2026 07:28:00 GMT' },
      }),
    );
    expect(error.retryAfterSeconds).toBeUndefined();
  });
});

describe('signInUrl', () => {
  it('should_omit_the_return_path_for_home_and_unsafe_targets', () => {
    expect(signInUrl('/')).toBe('/sign-in');
    expect(signInUrl('https://evil.example')).toBe('/sign-in');
  });

  it('should_encode_a_safe_return_path', () => {
    expect(signInUrl('/cart')).toBe('/sign-in?returnTo=%2Fcart');
  });
});
