import { z } from 'zod';
import { apiRequest } from '../client';

/**
 * ecommerce-notifications (`ecommerce-notifications/README.md`): the read-only API behind the
 * gateway at `/api/notifications` (specs/004-my-orders and specs/005-notifications
 * contracts/notifications-api.md). Only `GET` is ever sent: the API answers `405` to anything else.
 */
export const notificationsPaths = {
  list: () => '/notifications',
  one: (id: string) => `/notifications/${encodeURIComponent(id)}`,
} as const;

/**
 * The root of every TanStack Query key that holds Notifications data. The notifications feature's
 * key factory builds on it, so another feature (the assistant, after a cancellation) can
 * invalidate every notifications read without importing that feature.
 */
export const NOTIFICATIONS_QUERY_ROOT = ['notifications'] as const;

/** Notification types documented by Notifications; any other value renders a neutral fallback. */
export const NOTIFICATION_TYPES = [
  'ORDER_RECEIVED',
  'ORDER_CONFIRMED',
  'ORDER_CANCELLED',
  'PAYMENT_REFUNDED',
  'ORDER_FAILURE_EXPLANATION',
] as const;

/**
 * One notification, keeping only what the web shows. Every other documented field (`channel`,
 * `status`, `sourceEventId` and the explanation's advisory `suggestedAction`, `source`,
 * `confidence`, `promptVersion`) is stripped here, so nothing downstream can show or act on it
 * (FR-017). `type` stays free text; `message` is plain text, never HTML.
 */
export const notificationItemSchema = z.object({
  id: z.string().min(1),
  customerId: z.string().min(1),
  orderId: z.string().nullable(),
  type: z.string().min(1),
  message: z.string(),
  createdAt: z.string(),
});
export type NotificationItem = z.infer<typeof notificationItemSchema>;

/** `200` of `GET /notifications`: newest first. */
export const notificationsPageSchema = z.object({
  items: z.array(notificationItemSchema).readonly(),
  total: z.number().int().nonnegative(),
  limit: z.number().int(),
  offset: z.number().int(),
});
export type NotificationsPage = z.infer<typeof notificationsPageSchema>;

/** The documented filters of `GET /notifications`. */
export interface NotificationFilters {
  readonly customerId?: string | undefined;
  readonly orderId?: string | undefined;
  readonly type?: string | undefined;
  readonly limit?: number | undefined;
  readonly offset?: number | undefined;
}

/**
 * `GET /api/notifications` with the session token: the filters URL-encoded with
 * `URLSearchParams`, a safe and abortable read with the default timeout. A `401` runs the central
 * handler; any other failure rejects with an `ApiError`.
 */
export function listNotifications(
  filters: NotificationFilters,
  options: { signal?: AbortSignal | undefined } = {},
): Promise<NotificationsPage> {
  const params = new URLSearchParams();
  for (const [name, value] of Object.entries(filters)) {
    if (value !== undefined) params.set(name, String(value));
  }
  const query = params.toString();
  return apiRequest(`${notificationsPaths.list()}${query ? `?${query}` : ''}`, {
    schema: notificationsPageSchema,
    auth: 'session',
    signal: options.signal,
  });
}

/**
 * `GET /api/notifications/{id}` with the session token, the id encoded in the path: a safe and
 * abortable read with the default timeout. An unknown id and another customer's notification
 * answer the same `404` (`notFound`); a malformed id answers `422` (`badRequest`). A `401` runs the
 * central handler; any other failure rejects with an `ApiError`.
 */
export function getNotification(
  id: string,
  options: { signal?: AbortSignal | undefined } = {},
): Promise<NotificationItem> {
  return apiRequest(notificationsPaths.one(id), {
    schema: notificationItemSchema,
    auth: 'session',
    signal: options.signal,
  });
}
