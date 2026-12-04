import { describe, expect, it } from 'vitest';
import { ApiError, type ApiMessageKey } from '@/shared/api/errors';
import { adminFailure, resolveView } from './failure';

const error = (
  messageKey: ApiMessageKey,
  {
    status = 500,
    code = 'X',
    requestId,
  }: { status?: number; code?: string; requestId?: string } = {},
) => new ApiError({ status, code, messageKey, requestId });

describe('adminFailure', () => {
  it.each([
    ['a REST 403', error('forbidden', { status: 403, code: 'HTTP_403', requestId: 'req-1' })],
    ['a GraphQL FORBIDDEN', error('forbidden', { status: 403, code: 'FORBIDDEN' })],
  ])('should_map_%s_to_forbidden_without_a_reference', (_label, failure) => {
    expect(adminFailure(failure)).toEqual({ kind: 'forbidden' });
  });

  it.each<[string, ApiError, unknown]>([
    ['badRequest', error('badRequest', { status: 422 }), { kind: 'rangeRefused' }],
    [
      'unavailable',
      error('unavailable', { status: 503, requestId: 'req-fake-usage-1' }),
      { kind: 'unavailable', requestId: 'req-fake-usage-1' },
    ],
    ['unavailable without an id', error('unavailable', { status: 503 }), { kind: 'unavailable' }],
    ['network', error('network', { status: 0 }), { kind: 'offline' }],
    ['timeout', error('timeout', { status: 0 }), { kind: 'offline' }],
    [
      'invalidResponse',
      error('invalidResponse', { status: 200, requestId: 'req-2' }),
      { kind: 'failed', requestId: 'req-2' },
    ],
    ['server', error('server', { requestId: 'req-3' }), { kind: 'failed', requestId: 'req-3' }],
    ['server without an id', error('server'), { kind: 'failed' }],
    ['notFound', error('notFound', { status: 404 }), { kind: 'failed' }],
    ['rateLimited', error('rateLimited', { status: 429 }), { kind: 'failed' }],
  ])('should_map_%s', (_label, failure, expected) => {
    expect(adminFailure(failure)).toEqual(expected);
  });

  it('should_never_make_a_view_state_of_unauthorized', () => {
    expect(adminFailure(error('unauthorized', { status: 401 }))).toBeNull();
  });

  it('should_map_anything_that_is_not_an_api_error_to_failed', () => {
    expect(adminFailure(new Error('boom'))).toEqual({ kind: 'failed' });
    expect(adminFailure('boom')).toEqual({ kind: 'failed' });
    expect(adminFailure(undefined)).toEqual({ kind: 'failed' });
  });

  it('should_never_carry_the_message_or_the_code', () => {
    const failure = adminFailure(
      error('server', { status: 500, code: 'INTERNAL_SECRET_CODE', requestId: 'req-4' }),
    );
    const text = JSON.stringify(failure);
    expect(text).not.toContain('INTERNAL_SECRET_CODE');
    expect(text).not.toContain('API error');
    expect(text).not.toContain('500');
  });
});

describe('resolveView', () => {
  const forbidden = error('forbidden', { status: 403, code: 'FORBIDDEN' });

  it.each([
    ['without data', false],
    ['even with earlier data', true],
  ])('should_choose_forbidden_for_a_forbidden_answer_%s', (_label, hasData) => {
    expect(resolveView({ isPending: false, error: forbidden, hasData })).toBe('forbidden');
  });

  it.each([true, false])(
    'should_never_show_an_error_or_no_access_for_unauthorized_with_data_%s',
    (hasData) => {
      expect(
        resolveView({ isPending: false, error: error('unauthorized', { status: 401 }), hasData }),
      ).toBe('loading');
    },
  );

  it.each([
    ['with data', true],
    ['without data', false],
  ])('should_choose_error_for_any_other_failure_%s', (_label, hasData) => {
    expect(
      resolveView({ isPending: false, error: error('unavailable', { status: 503 }), hasData }),
    ).toBe('error');
    expect(resolveView({ isPending: false, error: new Error('boom'), hasData })).toBe('error');
  });

  it('should_choose_loading_while_pending_without_data', () => {
    expect(resolveView({ isPending: true, error: null, hasData: false })).toBe('loading');
  });

  it('should_choose_success_once_there_is_data', () => {
    expect(resolveView({ isPending: false, error: null, hasData: true })).toBe('success');
    expect(resolveView({ isPending: true, error: null, hasData: true })).toBe('success');
  });

  it('should_wait_rather_than_succeed_without_data_or_error', () => {
    expect(resolveView({ isPending: false, error: null, hasData: false })).toBe('loading');
  });
});
