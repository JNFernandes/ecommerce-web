import { describe, expect, it } from 'vitest';
import { ApiError, messageKeyForStatus, type ApiMessageKey } from '@/shared/api/errors';
import { checkoutFailureOf, type CheckoutFailureKind } from './checkoutFailure';

function httpError(status: number, requestId?: string): ApiError {
  return new ApiError({
    status,
    code: `HTTP_${String(status)}`,
    messageKey: messageKeyForStatus(status),
    requestId,
  });
}

function noResponse(messageKey: ApiMessageKey, status = 0): ApiError {
  return new ApiError({ status, code: messageKey.toUpperCase(), messageKey });
}

describe('checkoutFailureOf', () => {
  it.each<[number, CheckoutFailureKind]>([
    [400, 'rejected'],
    [413, 'rejected'],
    [403, 'notAllowed'],
    [404, 'accountNotReady'],
    [429, 'busy'],
    [502, 'unavailable'],
    [503, 'unavailable'],
    [504, 'unavailable'],
    [500, 'server'],
    [501, 'server'],
    [409, 'server'],
    [422, 'server'],
  ])('should_map_a_%s_to_%s', (status, kind) => {
    expect(checkoutFailureOf(httpError(status))).toEqual({ kind });
  });

  it('should_leave_a_401_to_the_central_handler', () => {
    expect(checkoutFailureOf(httpError(401))).toBe('unauthorized');
  });

  it.each<ApiMessageKey>(['timeout', 'network', 'aborted'])(
    'should_call_a_%s_unconfirmed',
    (key) => {
      expect(checkoutFailureOf(noResponse(key))).toEqual({ kind: 'unconfirmed' });
    },
  );

  it('should_call_a_created_answer_with_an_invalid_body_unconfirmed', () => {
    expect(checkoutFailureOf(noResponse('invalidResponse', 200))).toEqual({ kind: 'unconfirmed' });
  });

  it('should_call_an_unexpected_error_unconfirmed', () => {
    expect(checkoutFailureOf(new Error('boom'))).toEqual({ kind: 'unconfirmed' });
    expect(checkoutFailureOf('boom')).toEqual({ kind: 'unconfirmed' });
  });

  it('should_carry_the_request_id_when_present', () => {
    expect(checkoutFailureOf(httpError(500, 'req-fake-1'))).toEqual({
      kind: 'server',
      requestId: 'req-fake-1',
    });
  });
});
