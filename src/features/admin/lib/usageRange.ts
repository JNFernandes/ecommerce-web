import {
  MAX_USAGE_RANGE_DAYS,
  USAGE_GROUPINGS,
  type UsageGrouping,
} from '@/shared/api/services/aiUsage';

/**
 * UTC day helpers for the usage range (research R9). Days are `YYYY-MM-DD` strings in UTC, as the
 * service counts them; nothing here uses the local time zone.
 */

const DAY_MS = 86_400_000;

export interface UsageQuery {
  readonly from: string;
  readonly to: string;
  readonly groupBy: UsageGrouping;
}

/** Midnight UTC of `day` in ms, or `NaN` when it is not a real `YYYY-MM-DD` date. */
function utcMs(day: string): number {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(day);
  if (!match) return Number.NaN;
  const [, y, m, d] = match.map(Number) as [number, number, number, number];
  const ms = Date.UTC(y, m - 1, d);
  // Date.UTC rolls 2026-02-30 over to March: a real date reads back the same.
  return new Date(ms).toISOString().slice(0, 10) === day ? ms : Number.NaN;
}

/** True for a real calendar date written `YYYY-MM-DD`. */
export function isIsoDate(value: string): boolean {
  return !Number.isNaN(utcMs(value));
}

/** Today's UTC day at `nowMs`. */
export function utcToday(nowMs: number): string {
  return new Date(nowMs).toISOString().slice(0, 10);
}

/** `day` moved by `days` (negative goes back). */
export function addDays(day: string, days: number): string {
  return new Date(utcMs(day) + days * DAY_MS).toISOString().slice(0, 10);
}

/** The default range: the last 7 UTC days, today included. */
export function defaultRange(today: string): { readonly from: string; readonly to: string } {
  return { from: addDays(today, -6), to: today };
}

/** The number of days from `from` to `to`, both included (`2026-12-04..2026-12-04` is 1). */
export function daysInclusive(from: string, to: string): number {
  return Math.round((utcMs(to) - utcMs(from)) / DAY_MS) + 1;
}

const isGrouping = (value: string | null): value is UsageGrouping =>
  USAGE_GROUPINGS.some((grouping) => grouping === value);

/**
 * The usage query of the address (data-model "UsageQuery"): `from` and `to` only when both are
 * real dates with `from ≤ to` and at most 90 days, otherwise the default range; `groupBy` only when
 * documented, otherwise `day`. Dates and grouping are judged apart, so nothing invalid is sent.
 */
export function readUsageParams(params: URLSearchParams, today: string): UsageQuery {
  const from = params.get('from') ?? '';
  const to = params.get('to') ?? '';
  const groupParam = params.get('groupBy');
  const groupBy = isGrouping(groupParam) ? groupParam : 'day';
  return validateRange(from, to).kind === 'ok'
    ? { from, to, groupBy }
    : { ...defaultRange(today), groupBy };
}

/** The outcome of checking a range draft (data-model "RangeDraft"); `invalid` names its field. */
export type RangeCheck =
  | { readonly kind: 'ok' }
  | { readonly kind: 'reversed' }
  | { readonly kind: 'tooLong' }
  | { readonly kind: 'invalid'; readonly field: 'from' | 'to' };

/**
 * Checks a range before anything is requested: each date must be real (start first), then the
 * start must be on or before the end, then the range at most 90 days, both days included.
 */
export function validateRange(from: string, to: string): RangeCheck {
  if (!isIsoDate(from)) return { kind: 'invalid', field: 'from' };
  if (!isIsoDate(to)) return { kind: 'invalid', field: 'to' };
  if (from > to) return { kind: 'reversed' };
  if (daysInclusive(from, to) > MAX_USAGE_RANGE_DAYS) return { kind: 'tooLong' };
  return { kind: 'ok' };
}
