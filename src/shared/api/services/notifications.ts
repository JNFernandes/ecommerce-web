/**
 * ecommerce-notifications (`ecommerce-notifications/README.md`): the read-only API behind the
 * gateway at `/api/notifications`. Functions arrive with the notifications story.
 */
export const notificationsPaths = {
  list: () => '/notifications',
  one: (id: string) => `/notifications/${encodeURIComponent(id)}`,
} as const;

/** Notification types documented by Notifications; any other value renders a neutral fallback. */
export const NOTIFICATION_TYPES = [
  'ORDER_RECEIVED',
  'ORDER_CONFIRMED',
  'ORDER_CANCELLED',
  'PAYMENT_REFUNDED',
  'ORDER_FAILURE_EXPLANATION',
] as const;
