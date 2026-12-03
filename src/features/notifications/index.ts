/**
 * The notifications feature's eager public surface: no screens, so the app layout can use the
 * header badge without pulling the pages into the initial bundle. The screens are in `./pages`,
 * imported lazily by the router so they stay in their own chunk.
 */
export { useNotificationBadge, type BadgeView } from './hooks/useNotificationBadge';
export { notificationsKeys } from './notificationsKeys';
