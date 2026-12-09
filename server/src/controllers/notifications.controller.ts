import type { Request, Response } from "express";
import { z } from "zod";
import {
  getNotificationSummaryForUser,
  listNotificationsPageForUser,
  markAllNotificationsRead,
  markNotificationRead,
  deleteNotificationForUser,
  deleteReadNotificationsForUser,
  type NotificationAudience,
} from "../repositories/notification.repository";
import { parsePagination } from "../validation/pagination";

const notificationIdSchema = z.string().uuid();

function resolveNotificationAudience(
  req: Request,
): NotificationAudience | undefined {
  const isStaffOrAdmin =
    req.user?.role === "staff" || req.user?.role === "admin";
  if (!isStaffOrAdmin) {
    return "user";
  }
  const rawScope = req.query?.scope;
  if (rawScope === "admin" || rawScope === "user") {
    return rawScope;
  }
  return undefined;
}

export async function getMyUnreadNotificationCount(
  req: Request,
  res: Response,
): Promise<void> {
  const audience = resolveNotificationAudience(req);
  const summary = await getNotificationSummaryForUser(req.user!.sub, audience);
  res.json(summary);
}

export async function getMyNotifications(
  req: Request,
  res: Response,
): Promise<void> {
  const pagination = parsePagination(req.query, { limit: 100, maxLimit: 100 });
  const audience = resolveNotificationAudience(req);
  const { notifications, hasMore, unreadCount } =
    await listNotificationsPageForUser(req.user!.sub, pagination, audience);
  res.json({
    notifications,
    count: notifications.length,
    unreadCount,
    hasMore,
  });
}

export async function markMyNotificationRead(
  req: Request,
  res: Response,
): Promise<void> {
  const parsed = notificationIdSchema.safeParse(req.params.id);
  if (!parsed.success) {
    res.status(400).json({ message: "Invalid notification ID." });
    return;
  }
  const updated = await markNotificationRead(req.user!.sub, parsed.data);
  if (!updated) {
    res.status(404).json({ message: "Notification not found." });
    return;
  }
  res.json({ message: "Notification marked as read." });
}

export async function markAllMyNotificationsRead(
  req: Request,
  res: Response,
): Promise<void> {
  const audience = resolveNotificationAudience(req);
  await markAllNotificationsRead(req.user!.sub, audience);
  res.json({ message: "Notifications marked as read." });
}

export async function deleteMyNotification(
  req: Request,
  res: Response,
): Promise<void> {
  const parsed = notificationIdSchema.safeParse(req.params.id);
  if (!parsed.success) {
    res.status(400).json({ message: "Invalid notification ID." });
    return;
  }
  const deleted = await deleteNotificationForUser(req.user!.sub, parsed.data);
  if (!deleted) {
    res.status(404).json({ message: "Notification not found." });
    return;
  }
  res.json({ message: "Notification cleared." });
}

export async function deleteMyReadNotifications(
  req: Request,
  res: Response,
): Promise<void> {
  const audience = resolveNotificationAudience(req);
  await deleteReadNotificationsForUser(req.user!.sub, audience);
  res.json({ message: "Read notifications cleared." });
}
