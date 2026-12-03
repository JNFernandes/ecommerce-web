import { formatDateTime, formatRelativeTime } from '@/shared/lib/time';
import { useNow } from '@/shared/lib/useNow';

/** How often relative times are refreshed while the tab is visible. */
const TICK_MS = 60_000;

/**
 * When a notification was recorded (research R11, FR-003): relative text ("5 minutes ago"),
 * the exact date and time on pointer hover (`title`) and as text for assistive technology.
 */
export function NotificationTime({ iso }: { readonly iso: string }) {
  const now = useNow(TICK_MS);
  const exact = formatDateTime(iso);
  const valid = exact !== formatDateTime(null);
  return (
    <time
      dateTime={valid ? iso : undefined}
      title={valid ? exact : undefined}
      className="text-sm text-ink-soft"
    >
      {formatRelativeTime(iso, now)}
      {valid ? <span className="sr-only">, {exact}</span> : null}
    </time>
  );
}
