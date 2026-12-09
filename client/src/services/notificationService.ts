import api from "@/lib/api";

export type NotificationKind = "claim" | "return" | "item" | "flag" | "account";
export type NotificationScope = "user" | "admin";
export type NotificationEvent =
  | "submitted"
  | "approved"
  | "rejected"
  | "claimed"
  | "returned"
  | "deleted"
  | "flagged"
  | "published"
  | "received"
  | "updated"
  | "expiring";

export interface ServerNotification {
  id: string;
  itemId: string | null;
  requestId: string | null;
  kind: NotificationKind;
  event: NotificationEvent;
  title: string;
  message: string;
  isRead: boolean;
  createdAt: string;
}

const RELATIVE_TIME_FORMATTER = new Intl.RelativeTimeFormat("en", {
  numeric: "auto",
});

export function formatNotificationTime(value: string): string {
  const timestamp = new Date(value).getTime();
  if (!Number.isFinite(timestamp)) return "Just now";
  const seconds = Math.round((timestamp - Date.now()) / 1000);
  if (Math.abs(seconds) < 60) {
    return RELATIVE_TIME_FORMATTER.format(seconds, "second");
  }
  if (Math.abs(seconds) < 3600) {
    return RELATIVE_TIME_FORMATTER.format(Math.round(seconds / 60), "minute");
  }
  if (Math.abs(seconds) < 86400) {
    return RELATIVE_TIME_FORMATTER.format(Math.round(seconds / 3600), "hour");
  }
  return RELATIVE_TIME_FORMATTER.format(Math.round(seconds / 86400), "day");
}

export function notificationStatusLabel(
  event: NotificationEvent,
): string {
  if (event === "submitted") return "Pending";
  if (event === "published") return "Posted";
  return event[0].toUpperCase() + event.slice(1);
}

interface ListNotificationsResponse {
  notifications: ServerNotification[];
  count: number;
  unreadCount: number;
  hasMore?: boolean;
}

export interface ListNotificationsPageResult {
  notifications: ServerNotification[];
  unreadCount: number;
  hasMore: boolean;
}

export interface NotificationSummary {
  unreadCount: number;
  latestNotificationId: string | null;
}

/** GET /api/notifications/unread-count — lightweight unread count + latest ID for the signed-in user. */
export async function getNotificationSummary(
  scope?: NotificationScope,
): Promise<NotificationSummary> {
  const { data } = await api.get<NotificationSummary>(
    "/notifications/unread-count",
    scope ? { params: { scope } } : undefined,
  );
  return {
    unreadCount: data.unreadCount,
    latestNotificationId: data.latestNotificationId ?? null,
  };
}

/** GET /api/notifications — paginated notifications for the signed-in user. */
export async function listNotificationsPage(params?: {
  limit?: number;
  offset?: number;
  scope?: NotificationScope;
}): Promise<ListNotificationsPageResult> {
  const query: Record<string, string> = {};
  if (params?.limit !== undefined) query.limit = String(params.limit);
  if (params?.offset !== undefined) query.offset = String(params.offset);
  if (params?.scope !== undefined) query.scope = params.scope;
  const { data } = await api.get<ListNotificationsResponse>("/notifications", {
    params: query,
  });
  return {
    notifications: data.notifications,
    unreadCount: data.unreadCount,
    hasMore: Boolean(data.hasMore),
  };
}

/** PATCH /api/notifications/:id/read — persist one notification's read state. */
export async function markNotificationRead(id: string): Promise<void> {
  await api.patch<{ message: string }>(`/notifications/${id}/read`);
}

/** PATCH /api/notifications/read-all — persist all read states for this user (optionally scoped by view). */
export async function markAllNotificationsRead(
  scope?: NotificationScope,
): Promise<void> {
  await api.patch<{ message: string }>(
    "/notifications/read-all",
    undefined,
    scope ? { params: { scope } } : undefined,
  );
}

/** DELETE /api/notifications/:id — clear one of the signed-in user's notifications. */
export async function deleteNotification(id: string): Promise<void> {
  await api.delete<{ message: string }>(`/notifications/${id}`);
}

/** DELETE /api/notifications/read — clear all notifications already read by this user (optionally scoped by view). */
export async function deleteReadNotifications(
  scope?: NotificationScope,
): Promise<void> {
  await api.delete<{ message: string }>(
    "/notifications/read",
    scope ? { params: { scope } } : undefined,
  );
}
