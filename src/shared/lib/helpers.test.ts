import { describe, expect, it } from 'vitest';
import { cn } from './cn';
import { clampQuantity } from './quantity';
import { formatTime } from './time';

describe('cn', () => {
  it('should_join_truthy_class_names', () => {
    expect(cn('a', false, undefined, null, 'b', '')).toBe('a b');
  });
});

describe('clampQuantity', () => {
  it('should_keep_values_in_range_and_round_them', () => {
    expect(clampQuantity(0, 1, 5)).toBe(1);
    expect(clampQuantity(9, 1, 5)).toBe(5);
    expect(clampQuantity(2.6, 1, 5)).toBe(3);
  });

  it('should_fall_back_to_the_minimum_for_non_numbers', () => {
    expect(clampQuantity(Number.NaN, 1, 5)).toBe(1);
  });
});

describe('formatTime', () => {
  it('should_format_a_valid_time_as_hours_and_minutes', () => {
    expect(formatTime('2026-11-25T10:12:00Z')).toMatch(/^\d{2}:\d{2}$/);
  });

  it('should_show_a_dash_for_an_invalid_time', () => {
    expect(formatTime('not a date')).toBe('—');
  });
});
