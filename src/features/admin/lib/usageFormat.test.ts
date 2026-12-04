import { describe, expect, it } from 'vitest';
import {
  formatCost,
  formatCount,
  formatLatency,
  formatRate,
  formatUtcDay,
  groupLabel,
} from './usageFormat';

const utcDate = (day: string) =>
  new Intl.DateTimeFormat(undefined, {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    timeZone: 'UTC',
  }).format(new Date(`${day}T00:00:00Z`));

describe('usage formatters', () => {
  it('should_format_counts_with_thousands_separators', () => {
    expect(formatCount(51234)).toBe('51,234');
    expect(formatCount(0)).toBe('0');
  });

  it('should_format_latency_in_milliseconds', () => {
    expect(formatLatency(1234)).toBe('1,234 ms');
  });

  it.each([
    [0.0238, '2.4%'],
    [0, '0.0%'],
    [1, '100.0%'],
    [0.0667, '6.7%'],
  ])('should_format_the_rate_%s_as_%s', (rate, text) => {
    expect(formatRate(rate)).toBe(text);
  });

  it('should_keep_null_measures_not_available', () => {
    expect(formatCount(null)).toBeNull();
    expect(formatLatency(null)).toBeNull();
    expect(formatRate(null)).toBeNull();
  });

  it('should_show_the_cost_exactly_as_returned', () => {
    expect(formatCost('0.275142')).toBe('US$ 0.275142');
    expect(formatCost('12.000000')).toBe('US$ 12.000000');
    expect(formatCost('0.1')).toBe('US$ 0.1');
  });

  it('should_format_a_utc_day_without_shifting_it', () => {
    expect(formatUtcDay('2026-12-04')).toBe(utcDate('2026-12-04'));
    expect(formatUtcDay('2026-12-01')).toMatch(/Dec/);
    expect(formatUtcDay('2026-12-01')).not.toMatch(/Nov|30/);
    expect(formatUtcDay('not-a-day')).toBe('not-a-day');
  });
});

describe('groupLabel', () => {
  it.each([
    ['day', '2026-12-04', utcDate('2026-12-04')],
    ['model', null, 'No model answered'],
    ['model', 'claude-sonnet-fake', 'claude-sonnet-fake'],
    ['kind', 'chat', 'Chat'],
    ['kind', 'triage', 'Triage'],
    ['kind', 'summarize-fake', 'summarize-fake'],
    ['kind', '__proto__', '__proto__'],
    ['day', 'not-a-day', 'not-a-day'],
    ['region', 'eu-fake', 'eu-fake'],
    ['region', null, '—'],
  ] as const)('should_label_%s_%s', (groupBy, key, label) => {
    expect(groupLabel(groupBy, key)).toBe(label);
  });
});
