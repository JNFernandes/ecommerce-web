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
