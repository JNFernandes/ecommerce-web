import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  formatCountdown,
  formatDate,
  formatDateTime,
  formatRelativeTime,
  formatTime,
  isToday,
} from './time';

const NOW = '2026-12-02T12:00:00.000Z';
const dateOnly = new Intl.DateTimeFormat(undefined, {
  day: 'numeric',
  month: 'short',
  year: 'numeric',
});

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date(NOW));
});

afterEach(() => {
  vi.useRealTimers();
});

describe('formatDate', () => {
  it('should_format_a_date_with_day_short_month_and_year_in_the_reader_locale', () => {
    const iso = '2026-12-02T12:30:00.000Z';
    expect(formatDate(iso)).toBe(dateOnly.format(new Date(iso)));
    expect(formatDate(iso)).toContain('2026');
  });

  it.each([null, '', 'not-a-date'])('should_show_a_dash_for_%s', (iso) => {
    expect(formatDate(iso)).toBe('—');
  });
});

describe('formatDateTime', () => {
  it('should_join_the_date_and_the_hh_mm_time', () => {
    const iso = '2026-11-25T10:05:00.000Z';
    expect(formatDateTime(iso)).toBe(`${formatDate(iso)}, ${formatTime(iso)}`);
    expect(formatDateTime(iso)).toMatch(/\d{2}:\d{2}$/);
  });

  it.each([null, '', 'not-a-date'])('should_show_a_dash_for_%s', (iso) => {
    expect(formatDateTime(iso)).toBe('—');
  });
});

describe('isToday', () => {
  it('should_be_true_for_a_time_earlier_today', () => {
    expect(isToday('2026-12-02T11:00:00.000Z')).toBe(true);
  });

  it('should_be_false_for_yesterday', () => {
    expect(isToday('2026-12-01T11:00:00.000Z')).toBe(false);
  });

  it('should_be_false_for_the_same_day_of_another_year', () => {
    expect(isToday('2025-12-02T12:00:00.000Z')).toBe(false);
  });

  it.each([null, '', 'not-a-date'])('should_be_false_for_%s', (iso) => {
    expect(isToday(iso)).toBe(false);
  });
});

describe('formatRelativeTime', () => {
  const now = Date.parse(NOW);
  const ago = (ms: number) => new Date(now - ms).toISOString();

  it('should_say_just_now_under_a_minute', () => {
    expect(formatRelativeTime(ago(0), now)).toBe('just now');
    expect(formatRelativeTime(ago(59_999), now)).toBe('just now');
  });

  it('should_say_just_now_for_a_time_in_the_future', () => {
    expect(formatRelativeTime(ago(-120_000), now)).toBe('just now');
  });

  it('should_count_minutes', () => {
    expect(formatRelativeTime(ago(60_000), now)).toBe('1 minute ago');
    expect(formatRelativeTime(ago(5 * 60_000 + 30_000), now)).toBe('5 minutes ago');
  });

  it('should_count_hours', () => {
    expect(formatRelativeTime(ago(3_600_000), now)).toBe('1 hour ago');
    expect(formatRelativeTime(ago(23 * 3_600_000), now)).toBe('23 hours ago');
  });

  it('should_count_days_up_to_six', () => {
    expect(formatRelativeTime(ago(86_400_000), now)).toBe('yesterday');
    expect(formatRelativeTime(ago(6 * 86_400_000), now)).toBe('6 days ago');
  });

  it('should_show_the_date_from_seven_days', () => {
    const iso = ago(7 * 86_400_000);
    expect(formatRelativeTime(iso, now)).toBe(formatDate(iso));
  });

  it.each([null, '', 'not-a-date'])('should_show_a_dash_for_%j', (iso) => {
    expect(formatRelativeTime(iso, now)).toBe('—');
  });
});

describe('formatCountdown', () => {
  it.each([
    [581_000, '9:41'],
    [60_000, '1:00'],
    [59_999, '1:00'],
    [1_000, '0:01'],
    [1, '0:01'],
    [0, '0:00'],
    [-5_000, '0:00'],
    [Number.NaN, '0:00'],
  ])('should_format_%d_ms_as_%s', (ms, text) => {
    expect(formatCountdown(ms)).toBe(text);
  });
});
