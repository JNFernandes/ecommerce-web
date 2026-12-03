import { describe, expect, it } from 'vitest';
import { ApiError, messageKeyForStatus, type ApiMessageKey } from '@/shared/api/errors';
import {
  failureCopy,
  failureFromError,
  failureFromEvent,
  formatRetryAfter,
  type AssistantFailure,
} from './failure';

const REF = 'req-fake-1';

function apiError(
  status: number,
  code: string,
  extra: { retryAfterSeconds?: number; messageKey?: ApiMessageKey } = {},
): ApiError {
  return new ApiError({
    status,
    code,
    messageKey: extra.messageKey ?? messageKeyForStatus(status),
    requestId: REF,
    retryAfterSeconds: extra.retryAfterSeconds,
  });
}

describe('failureFromError', () => {
  it.each<[ApiError, AssistantFailure]>([
    [
      apiError(429, 'RATE_LIMITED', { retryAfterSeconds: 45 }),
      { kind: 'rateLimited', retryAfterSeconds: 45, reference: REF },
    ],
    [apiError(429, 'RATE_LIMITED'), { kind: 'rateLimited', reference: REF }],
    [apiError(503, 'UNAVAILABLE'), { kind: 'unavailable', reference: REF }],
    [apiError(500, 'HTTP_500'), { kind: 'unavailable', reference: REF }],
    [apiError(502, 'HTTP_502'), { kind: 'unavailable', reference: REF }],
    [apiError(403, 'FORBIDDEN'), { kind: 'unavailable', reference: REF }],
    [apiError(401, 'UNAUTHORIZED'), { kind: 'sessionExpired', reference: REF }],
    [apiError(404, 'NOT_FOUND'), { kind: 'notFound', reference: REF }],
    [apiError(409, 'STREAM_ACTIVE'), { kind: 'busy', reference: REF }],
    [apiError(409, 'CONVERSATION_FULL'), { kind: 'full', reference: REF }],
    [apiError(409, 'APPROVAL_PENDING'), { kind: 'approvalPending', reference: REF }],
    [apiError(409, 'SOMETHING_NEW'), { kind: 'unavailable', reference: REF }],
    [apiError(413, 'HTTP_413'), { kind: 'invalidMessage', reference: REF }],
    [apiError(422, 'VALIDATION_FAILED'), { kind: 'invalidMessage', reference: REF }],
    [
      apiError(200, 'INVALID_RESPONSE', { messageKey: 'invalidResponse' }),
      { kind: 'unavailable', reference: REF },
    ],
    [apiError(0, 'NETWORK', { messageKey: 'network' }), { kind: 'connectionLost', reference: REF }],
    [apiError(0, 'TIMEOUT', { messageKey: 'timeout' }), { kind: 'connectionLost', reference: REF }],
  ])('should_map_%s', (error, expected) => {
    expect(failureFromError(error)).toEqual(expected);
  });

  it('should_map_anything_else_to_unavailable', () => {
    expect(failureFromError(new Error('boom'))).toEqual({ kind: 'unavailable' });
  });
});

describe('failureFromEvent', () => {
  it.each([
    ['RATE_LIMITED', 'rateLimited'],
    ['BUDGET_EXCEEDED', 'usageLimit'],
    ['LLM_UNAVAILABLE', 'unavailable'],
    ['INTERNAL', 'unavailable'],
    ['TOOL_FAILED', 'sessionExpired'],
    ['SOMETHING_NEW', 'unavailable'],
    ['constructor', 'unavailable'],
  ])('should_map_%s_to_%s_keeping_the_stream_reference', (code, kind) => {
    expect(failureFromEvent({ code }, 'req-stream-1')).toEqual({ kind, reference: 'req-stream-1' });
  });

  it('should_map_budget_exceeded_for_either_scope', () => {
    expect(failureFromEvent({ code: 'BUDGET_EXCEEDED' }, undefined)).toEqual({
      kind: 'usageLimit',
    });
  });
});

describe('formatRetryAfter', () => {
  it.each([
    [1, '1 second'],
    [45, '45 seconds'],
    [60, '1 minute'],
    [61, '2 minutes'],
    [3600, 'about 1 hour'],
    [7200, 'about 2 hours'],
  ])('should_format_%i', (seconds, text) => {
    expect(formatRetryAfter(seconds)).toBe(text);
  });
});

describe('failureCopy', () => {
  it('should_say_when_to_try_again_or_in_a_little_while', () => {
    expect(failureCopy({ kind: 'rateLimited', retryAfterSeconds: 45 })?.text).toBe(
      "You've sent a lot of messages. You can try again in 45 seconds.",
    );
    expect(failureCopy({ kind: 'rateLimited' })?.text).toBe(
      "You've sent a lot of messages. You can try again in a little while.",
    );
  });

  it.each([
    ['usageLimit', null, true],
    ['unavailable', 'tryAgain', true],
    ['connectionLost', 'tryAgain', false],
    ['busy', 'tryAgain', false],
    ['full', 'newConversation', false],
    ['invalidMessage', null, false],
    ['rateLimited', null, false],
  ] as const)('should_give_%s_its_next_step', (kind, nextStep, blocking) => {
    expect(failureCopy({ kind })).toMatchObject({ nextStep, blocking });
  });

  it.each(['sessionExpired', 'notFound', 'approvalPending'] as const)(
    'should_show_nothing_itself_for_%s',
    (kind) => {
      expect(failureCopy({ kind })).toBeNull();
    },
  );
});
