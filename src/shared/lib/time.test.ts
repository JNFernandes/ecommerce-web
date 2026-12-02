import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { formatDate, formatDateTime, formatTime, isToday } from './time';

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
