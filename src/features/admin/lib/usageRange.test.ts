import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  addDays,
  daysInclusive,
  defaultRange,
  isIsoDate,
  readUsageParams,
  utcToday,
  validateRange,
} from './usageRange';

afterEach(() => {
  vi.useRealTimers();
});

describe('utcToday', () => {
  it('should_use_the_utc_day_around_midnight', () => {
    vi.useFakeTimers();
    vi.setSystemTime('2026-12-04T23:59:59.999Z');
    expect(utcToday(Date.now())).toBe('2026-12-04');
    vi.setSystemTime('2026-12-05T00:00:00.000Z');
    expect(utcToday(Date.now())).toBe('2026-12-05');
  });
});

describe('ranges', () => {
  it('should_default_to_the_last_7_days_including_today', () => {
    expect(defaultRange('2026-12-04')).toEqual({ from: '2026-11-28', to: '2026-12-04' });
    expect(defaultRange('2026-01-03')).toEqual({ from: '2025-12-28', to: '2026-01-03' });
  });

  it.each([
    ['2026-12-04', '2026-12-04', 1],
    ['2026-11-28', '2026-12-04', 7],
    ['2025-12-31', '2026-01-01', 2],
    ['2028-02-28', '2028-03-01', 3],
    ['2027-02-28', '2027-03-01', 2],
    ['2026-09-06', '2026-12-04', 90],
  ])('should_count_%s_to_%s_as_%i_days', (from, to, days) => {
    expect(daysInclusive(from, to)).toBe(days);
  });

  it('should_move_a_day_across_month_and_year', () => {
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01');
    expect(addDays('2028-03-01', -1)).toBe('2028-02-29');
  });

  it.each(['2026-12-04', '2028-02-29'])('should_accept_the_real_date_%s', (day) => {
    expect(isIsoDate(day)).toBe(true);
  });

  it.each(['2026-02-30', '2026-13-01', '26-12-04', '2027-02-29', '', '2026-12-4', 'x'])(
    'should_reject_%j',
    (day) => {
      expect(isIsoDate(day)).toBe(false);
    },
  );
});

describe('readUsageParams', () => {
  const today = '2026-12-04';
  const read = (query: string) => readUsageParams(new URLSearchParams(query), today);
  const defaults = { from: '2026-11-28', to: '2026-12-04' };

  it('should_use_the_defaults_without_parameters', () => {
    expect(read('')).toEqual({ ...defaults, groupBy: 'day' });
  });

  it('should_read_a_valid_range_and_grouping', () => {
    expect(read('from=2026-11-01&to=2026-11-30&groupBy=model')).toEqual({
      from: '2026-11-01',
      to: '2026-11-30',
      groupBy: 'model',
    });
  });

  it.each([
    ['a missing end', 'from=2026-11-01'],
    ['an unreal date', 'from=2026-02-30&to=2026-03-02'],
    ['a reversed range', 'from=2026-12-04&to=2026-12-01'],
    ['a range over 90 days', 'from=2026-09-05&to=2026-12-04'],
  ])('should_use_the_default_range_for_%s', (_label, query) => {
    expect(read(`${query}&groupBy=kind`)).toEqual({ ...defaults, groupBy: 'kind' });
  });

  it('should_accept_exactly_90_days', () => {
    expect(read('from=2026-09-06&to=2026-12-04')).toMatchObject({ from: '2026-09-06' });
  });

  it.each(['Model', 'region', '__proto__'])(
    'should_read_the_grouping_%s_as_day_and_keep_a_good_range',
    (groupBy) => {
      expect(read(`from=2026-11-01&to=2026-11-02&groupBy=${groupBy}`)).toEqual({
        from: '2026-11-01',
        to: '2026-11-02',
        groupBy: 'day',
      });
    },
  );
});

describe('validateRange', () => {
  it.each([
    ['one day', '2026-12-04', '2026-12-04'],
    ['exactly 90 inclusive days', '2026-09-06', '2026-12-04'],
  ])('should_accept_%s', (_label, from, to) => {
    expect(validateRange(from, to)).toEqual({ kind: 'ok' });
  });

  it('should_refuse_91_days_as_too_long', () => {
    expect(validateRange('2026-09-05', '2026-12-04')).toEqual({ kind: 'tooLong' });
  });

  it('should_refuse_a_reversed_range_before_judging_its_length', () => {
    expect(validateRange('2026-12-05', '2026-12-04')).toEqual({ kind: 'reversed' });
    expect(validateRange('2027-12-04', '2026-01-01')).toEqual({ kind: 'reversed' });
  });

  it.each([
    ['an empty start', '', '2026-12-04', 'from'],
    ['an unreal start', '2026-02-30', '2026-12-04', 'from'],
    ['an empty end', '2026-12-01', '', 'to'],
    ['an unreal end', '2026-12-01', '2026-13-01', 'to'],
    ['two empty dates (start first)', '', '', 'from'],
  ])('should_name_the_field_for_%s', (_label, from, to, field) => {
    expect(validateRange(from, to)).toEqual({ kind: 'invalid', field });
  });
});
