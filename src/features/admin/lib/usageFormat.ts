import { KIND_WORDS, NO_MODEL_ANSWERED } from './copy';

/**
 * Display formatters for the usage summary (research R10, R11). The app is English only, so counts
 * and rates use a fixed `en-US` format. A `null` measure gives `null`, which `StatTile` and the
 * tables render as a dash read "not available". The cost is never parsed or rounded (FR-024).
 */

const COUNT_FORMAT = new Intl.NumberFormat('en-US');
const RATE_FORMAT = new Intl.NumberFormat('en-US', {
  style: 'percent',
  minimumFractionDigits: 1,
  maximumFractionDigits: 1,
});
/** A UTC day (`YYYY-MM-DD`) as a date in the reader's locale, like `formatDate`, but in UTC. */
const UTC_DAY_FORMAT = new Intl.DateTimeFormat(undefined, {
  day: 'numeric',
  month: 'short',
  year: 'numeric',
  timeZone: 'UTC',
});

/** "51,234"; `null` stays `null`. */
export function formatCount(value: number | null): string | null {
  return value === null ? null : COUNT_FORMAT.format(value);
}

/** "1,234 ms"; `null` stays `null`. */
export function formatLatency(ms: number | null): string | null {
  return ms === null ? null : `${COUNT_FORMAT.format(ms)} ms`;
}

/** A share of calls in [0, 1] as a percentage with one decimal ("2.4%"); `null` stays `null`. */
export function formatRate(rate: number | null): string | null {
  return rate === null ? null : RATE_FORMAT.format(rate);
}

/** "US$ 0.275142": the decimal string exactly as the service returned it. */
export function formatCost(estimatedCostUsd: string): string {
  return `US$ ${estimatedCostUsd}`;
}

/** A UTC day (`2026-12-04`) as a date in the reader's locale, never shifted by the time zone. */
export function formatUtcDay(day: string): string {
  const [year = Number.NaN, month = Number.NaN, date = Number.NaN] = day.split('-').map(Number);
  const ms = Date.UTC(year, month - 1, date);
  return Number.isNaN(ms) ? day : UTC_DAY_FORMAT.format(ms);
}

/**
 * The label of a group: a day as its UTC date, a `null` model as "No model answered", the kinds
 * `chat` and `triage` as words, and any other key (or an unknown grouping's key) as plain text.
 */
export function groupLabel(groupBy: string, key: string | null): string {
  if (groupBy === 'model' && key === null) return NO_MODEL_ANSWERED;
  if (key === null) return '—';
  if (groupBy === 'day' && /^\d{4}-\d{2}-\d{2}$/.test(key)) return formatUtcDay(key);
  if (groupBy === 'kind' && Object.hasOwn(KIND_WORDS, key)) {
    return KIND_WORDS[key as keyof typeof KIND_WORDS];
  }
  return key;
}
