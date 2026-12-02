import { describe, expect, it } from 'vitest';
import { pendingPollDelay } from './polling';

describe('pendingPollDelay', () => {
  it.each([0, 1, 5, 9])('should_wait_3_seconds_for_attempt_%s', (attempt) => {
    expect(pendingPollDelay(attempt)).toBe(3_000);
  });

  it('should_back_off_to_6_then_12_seconds_after_ten_attempts', () => {
    expect(pendingPollDelay(10)).toBe(6_000);
    expect(pendingPollDelay(11)).toBe(12_000);
  });

  it.each([12, 13, 50, 10_000])('should_wait_15_seconds_from_attempt_12_on_(%s)', (attempt) => {
    expect(pendingPollDelay(attempt)).toBe(15_000);
  });

  it.each([-1, -100, 2.5, Number.NaN, Number.POSITIVE_INFINITY])(
    'should_treat_%s_as_the_first_attempt',
    (attempt) => {
      expect(pendingPollDelay(attempt)).toBe(3_000);
    },
  );
});
