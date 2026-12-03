const timeFormat = new Intl.DateTimeFormat('en-GB', { hour: '2-digit', minute: '2-digit' });

/** Day, short month and year ("2 Dec 2026") in the reader's locale. */
const dateFormat = new Intl.DateTimeFormat(undefined, {
  day: 'numeric',
  month: 'short',
  year: 'numeric',
});

const NO_VALUE = '—';

/** The date `iso` stands for, or `null` when it is missing or not a valid date. */
function toDate(iso: string | null): Date | null {
  if (!iso) return null;
  const date = new Date(iso);
  return Number.isNaN(date.getTime()) ? null : date;
}

/** Formats an ISO 8601 time as `HH:MM` in the viewer's time zone; invalid input gives `—`. */
export function formatTime(iso: string): string {
  const date = toDate(iso);
  return date ? timeFormat.format(date) : NO_VALUE;
}

/** Formats an ISO 8601 time as a date ("2 Dec 2026", locale-aware); missing or invalid gives `—`. */
export function formatDate(iso: string | null): string {
  const date = toDate(iso);
  return date ? dateFormat.format(date) : NO_VALUE;
}

/** Formats an ISO 8601 time as a date and `HH:MM` ("2 Dec 2026, 14:05"); invalid gives `—`. */
export function formatDateTime(iso: string | null): string {
  const date = toDate(iso);
  return date ? `${dateFormat.format(date)}, ${timeFormat.format(date)}` : NO_VALUE;
}

/** True when `iso` falls on today's date in the viewer's time zone; invalid input is never today. */
export function isToday(iso: string | null): boolean {
  const date = toDate(iso);
  if (!date) return false;
  const now = new Date();
  return (
    date.getFullYear() === now.getFullYear() &&
    date.getMonth() === now.getMonth() &&
    date.getDate() === now.getDate()
  );
}

const relativeFormat = new Intl.RelativeTimeFormat('en', { numeric: 'auto' });

const MINUTE_MS = 60_000;
const HOUR_MS = 60 * MINUTE_MS;
const DAY_MS = 24 * HOUR_MS;

/**
 * How long ago `iso` was, relative to `nowMs` ("5 minutes ago", "yesterday"); from seven days it is
 * the date. Under a minute, and any time in the future (a device clock behind the platform's), it
 * is "just now". Missing or invalid input gives `—`.
 */
export function formatRelativeTime(iso: string | null, nowMs: number): string {
  const date = toDate(iso);
  if (!date) return NO_VALUE;
  const elapsed = nowMs - date.getTime();
  if (elapsed < MINUTE_MS) return 'just now';
  if (elapsed < HOUR_MS) return relativeFormat.format(-Math.floor(elapsed / MINUTE_MS), 'minute');
  if (elapsed < DAY_MS) return relativeFormat.format(-Math.floor(elapsed / HOUR_MS), 'hour');
  if (elapsed < 7 * DAY_MS) return relativeFormat.format(-Math.floor(elapsed / DAY_MS), 'day');
  return dateFormat.format(date);
}

/**
 * A countdown as `m:ss` ("9:41" for 581 000 ms), rounded up to the whole second so "0:00" shows
 * only once the time is up. Zero, negative and non-finite input give "0:00".
 */
export function formatCountdown(ms: number): string {
  if (!Number.isFinite(ms) || ms <= 0) return '0:00';
  const seconds = Math.ceil(ms / 1000);
  return `${String(Math.floor(seconds / 60))}:${String(seconds % 60).padStart(2, '0')}`;
}
