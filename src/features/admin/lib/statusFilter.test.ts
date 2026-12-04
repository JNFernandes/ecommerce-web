import { describe, expect, it } from 'vitest';
import { statusFilterOf } from './statusFilter';

describe('statusFilterOf', () => {
  it.each(['PENDING', 'CONFIRMED', 'CANCELLED'] as const)('should_read_%s', (status) => {
    expect(statusFilterOf(status)).toBe(status);
  });

  it.each([null, '', 'pending', 'ON_HOLD', '__proto__', 'constructor', ' PENDING'])(
    'should_read_%s_as_all',
    (param) => {
      expect(statusFilterOf(param)).toBeUndefined();
    },
  );
});
