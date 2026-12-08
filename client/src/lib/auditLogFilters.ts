import { localTodayDate } from "./date.ts";

export type AuditAction =
  | "approved"
  | "rejected"
  | "claimed"
  | "returned"
  | "published"
  | "deleted"
  | "created"
  | "updated"
  | "viewed";

export type AuditEntityType =
  | "item"
  | "claim"
  | "return"
  | "user"
  | "category"
  | "building";

export interface AuditLogEntry {
  id: string;
  actorId: string | null;
  actorName: string;
  actorRole: "staff" | "admin";
  action: AuditAction;
  entityType: AuditEntityType;
  entityId: string;
  summary: string;
  createdAt: string;
}

export interface AuditLogFilterOptions {
  query: string;
  action: string;
  entityType: string;
  role?: string;
  dateFrom?: string;
  dateTo?: string;
}

export function actionLabel(action: AuditAction): string {
  return action.charAt(0).toUpperCase() + action.slice(1);
}

export function entityTypeLabel(entityType: AuditEntityType): string {
  return entityType.charAt(0).toUpperCase() + entityType.slice(1);
}

export function getAuditEntityTarget(
  log: Pick<AuditLogEntry, "action" | "entityType" | "entityId">,
): { to: string; label: string } | null {
  if (log.action === "deleted" || !log.entityId) return null;
  const encodedId = encodeURIComponent(log.entityId);
  switch (log.entityType) {
    case "claim":
      return { to: `/admin/claims/${encodedId}`, label: "Open claim" };
    case "return":
      return { to: `/admin/returns/${encodedId}`, label: "Open return" };
    case "item":
      return { to: `/admin/items?item=${encodedId}`, label: "Open item" };
    case "user":
      return { to: "/admin/users", label: "Open users" };
    case "category":
    case "building":
      return { to: "/admin/items", label: "Open items" };
    default:
      return null;
  }
}

function isSignInEvent(log: AuditLogEntry): boolean {
  return (
    log.action === "viewed" &&
    log.entityType === "user" &&
    log.summary.trim().toLowerCase().startsWith("signed in")
  );
}

export function filterAuditLogs(
  logs: AuditLogEntry[],
  options: AuditLogFilterOptions,
): AuditLogEntry[] {
  const q = options.query.trim().toLowerCase();
  const role = options.role ?? "All roles";
  const dateFrom = options.dateFrom?.trim() ?? "";
  const dateTo = options.dateTo?.trim() ?? "";

  return logs.filter((log) => {
    if (isSignInEvent(log)) {
      return false;
    }
    if (options.action !== "All actions" && log.action !== options.action) {
      return false;
    }
    if (
      options.entityType !== "All types" &&
      options.entityType !== "All reports" &&
      entityTypeLabel(log.entityType) !== options.entityType
    ) {
      return false;
    }
    if (role !== "All roles" && log.actorRole !== role) {
      return false;
    }
    if (dateFrom || dateTo) {
      const parsed = new Date(log.createdAt);
      if (Number.isNaN(parsed.getTime())) return false;
      const logDateIso = localTodayDate(parsed);
      if (dateFrom && logDateIso < dateFrom) return false;
      if (dateTo && logDateIso > dateTo) return false;
    }
    if (!q) return true;
    return [log.actorName, log.entityType, log.entityId, log.summary, log.action]
      .join(" ")
      .toLowerCase()
      .includes(q);
  });
}
