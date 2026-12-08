import { useQuery } from "@tanstack/react-query";
import api from "@/lib/api";
import type { AuditLogEntry } from "./auditLogFilters";

export {
  actionLabel,
  entityTypeLabel,
  filterAuditLogs,
  getAuditEntityTarget,
  type AuditAction,
  type AuditEntityType,
  type AuditLogEntry,
  type AuditLogFilterOptions,
} from "./auditLogFilters";

async function fetchAuditLogs(): Promise<AuditLogEntry[]> {
  const { data } = await api.get<{ logs: AuditLogEntry[] }>("/audit-logs");
  return data.logs;
}

export async function logImportantDetailsView(payload: {
  entityType: "item" | "claim" | "return";
  entityId: string;
  itemTitle?: string;
}): Promise<void> {
  await api.post("/audit-logs/important-details-view", payload);
}

export function useAuditLogs(enabled = true) {
  return useQuery({
    queryKey: ["audit-logs"],
    queryFn: fetchAuditLogs,
    enabled,
    staleTime: 15_000,
  });
}
