import { describe, expect, it } from 'vitest';
import { ApiError, type ApiMessageKey } from '@/shared/api/errors';
import { errorCause } from './errorCause';

const error = (messageKey: ApiMessageKey) => new ApiError({ status: 0, code: 'X', messageKey });

describe('errorCause', () => {
  it.each(['network', 'timeout'] as const)('should_suggest_the_connection_for_%s', (key) => {
    expect(errorCause(error(key))).toBe('Check your connection and try again.');
  });

  it.each(['server', 'unavailable', 'invalidResponse'] as const)(
    'should_suggest_waiting_for_%s',
    (key) => {
      expect(errorCause(error(key))).toBe('Try again in a moment.');
    },
  );

  it('should_suggest_waiting_without_an_error', () => {
    expect(errorCause(null)).toBe('Try again in a moment.');
  });
});
