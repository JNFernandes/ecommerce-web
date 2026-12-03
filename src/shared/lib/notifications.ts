/**
 * Pure helpers for notifications (specs/005-notifications research R5, R9, R10, R14). Notifications
 * sends no title and keeps no read state (A-20, A-21): the heading is the type's word, and "new"
 * is decided here from the platform's `createdAt` and the session's seen marker, never from the
 * device clock.
 */

/** What a notification is about; any undocumented type is `unknown` (neutral fallback). */
export type NotificationKind =
  'received' | 'confirmed' | 'cancelled' | 'refunded' | 'explanation' | 'unknown';

/**
 * What the session has seen (memory only, `shared/store/notificationsSeen`): the newest
 * `createdAt` seen in the feed (`null` before the feed is first opened), the ids seen at exactly
 * that time, and the ids opened one by one.
 */
export interface SeenMarkerView {
  readonly watermark: string | null;
  readonly watermarkIds: ReadonlySet<string>;
  readonly openedIds: ReadonlySet<string>;
}

const KINDS: Readonly<Record<string, NotificationKind>> = {
  ORDER_RECEIVED: 'received',
  ORDER_CONFIRMED: 'confirmed',
  ORDER_CANCELLED: 'cancelled',
  PAYMENT_REFUNDED: 'refunded',
  ORDER_FAILURE_EXPLANATION: 'explanation',
};

const WORDS: Readonly<Record<NotificationKind, string>> = {
  received: 'Order received',
  confirmed: 'Order confirmed',
  cancelled: 'Order cancelled',
  refunded: 'Payment refunded',
  explanation: 'Cancellation explained',
  unknown: 'Update',
};

/** The kind of a notification type; own keys only, so `__proto__` or `constructor` are unknown. */
export function notificationKind(type: string): NotificationKind {
  return Object.hasOwn(KINDS, type) ? (KINDS[type] ?? 'unknown') : 'unknown';
}

/** The word for a kind, also the notification's heading (A-21). */
export function kindWord(kind: NotificationKind): string {
  return WORDS[kind];
}

/** Order status changes, the "Order updates" filter (FR-007). */
export function isOrderUpdate(kind: NotificationKind): boolean {
  return kind === 'received' || kind === 'confirmed' || kind === 'cancelled';
}

/** The polite announcement of arrivals (FR-016). */
export function newNotificationsMessage(count: number): string {
  return count === 1 ? '1 new notification' : `${String(count)} new notifications`;
}

/** The largest count the header badge shows as a number. */
export const BADGE_MAX = 9;

/** The visible badge: nothing for none, the number up to 9, then "9+". */
export function badgeText(count: number | null): string | null {
  if (count === null || count <= 0) return null;
  return count > BADGE_MAX ? `${String(BADGE_MAX)}+` : String(count);
}

/** The bell's accessible name, which carries the count (FR-012). */
export function badgeLabel(count: number | null): string {
  if (count === null || count <= 0) return 'Notifications';
  return count > BADGE_MAX
    ? `Notifications, more than ${String(BADGE_MAX)} unread`
    : `Notifications, ${String(count)} unread`;
}

/**
 * The customer's own notifications from loaded pages, each once (first occurrence wins). Offset
 * paging can shift when new items arrive, which repeats items; it never skips them (R6).
 */
export function dedupeNotifications<T extends { readonly id: string; readonly customerId: string }>(
  pages: readonly { readonly items: readonly T[] }[],
  customerId: string,
): T[] {
  const seen = new Set<string>();
  const rows: T[] = [];
  for (const page of pages) {
    for (const item of page.items) {
      if (seen.has(item.id)) continue;
      seen.add(item.id);
      if (item.customerId === customerId) rows.push(item);
    }
  }
  return rows;
}

/**
 * Whether a notification counts as new (FR-013): not opened in this session, and recorded after
 * the watermark (or at it, without having been seen there). Before the feed is first opened every
 * notification is new. An unparsable time is never new.
 */
export function isNewNotification(
  item: { readonly id: string; readonly createdAt: string },
  marker: SeenMarkerView,
): boolean {
  if (marker.openedIds.has(item.id)) return false;
  const time = Date.parse(item.createdAt);
  if (Number.isNaN(time)) return false;
  if (marker.watermark === null) return true;
  const watermark = Date.parse(marker.watermark);
  if (time !== watermark) return time > watermark;
  return !marker.watermarkIds.has(item.id);
}
