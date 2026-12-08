export interface NotificationSummaryState {
  unreadCount: number;
  latestNotificationId: string | null;
}

export const NOTIFICATION_STALE_TIME_MS = 30_000;
export const ACTIVE_NOTIFICATION_POLL_MS = 30_000;
export const EMPTY_NOTIFICATION_POLL_MS = 60_000;

/**
 * Adaptive polling interval for the lightweight notification summary endpoint:
 * - Backs off to 60s when the user has no notifications at all.
 * - Polls every 30s when the user has existing or unread notifications.
 */
export function getNotificationPollInterval(
  summary?: NotificationSummaryState,
): number {
  if (
    summary &&
    summary.unreadCount === 0 &&
    summary.latestNotificationId === null
  ) {
    return EMPTY_NOTIFICATION_POLL_MS;
  }
  return ACTIVE_NOTIFICATION_POLL_MS;
}

/**
 * Returns true when a newly fetched summary indicates the notification list
 * cache should be invalidated (e.g., a new notification arrived or read state
 * changed from another tab/device).
 */
export function hasNotificationSummaryChanged(
  previous: NotificationSummaryState | undefined,
  next: NotificationSummaryState,
): boolean {
  if (!previous) return false;
  return (
    previous.unreadCount !== next.unreadCount ||
    previous.latestNotificationId !== next.latestNotificationId
  );
}
