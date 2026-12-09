import type { ItemFlag } from "@/services/itemService";

export type AdminSection =
  | "overview"
  | "items"
  | "post"
  | "reported"
  | "claims"
  | "walkin"
  | "users"
  | "audit";

type RecordStatus = "Lost" | "Found" | "Returned" | "Claimed";

export type AdminUserRole = "school_user" | "staff" | "admin";

export interface AdminUser {
  id: string;
  name: string;
  email: string;
  schoolId?: string | null;
  role: AdminUserRole;
  isActive: boolean;
  suspendedUntil?: string | null;
  suspensionReason?: string | null;
  joined: string;
  reportCount: number;
}

export interface AdminReport {
  id: string;
  title: string;
  type: "Lost" | "Found";
  receivedByOsa: boolean;
  lastFinderReminderAt?: string | null;
  image: string;
  category: string;
  categorySlug: string;
  description: string;
  building: string;
  buildingName?: string;
  specificLocation: string;
  color: string;
  reportedBy: string;
  reporterEmail: string;
  reporterContact?: string;
  reporterSchoolId?: string;
  reporterIsWalkIn?: boolean;
  resolvedBy?: string;
  resolvedByEmail?: string;
  resolvedBySchoolId?: string;
  resolvedByIsWalkIn?: boolean;
  releasedBy?: string;
  releasedByRole?: "staff" | "admin";
  releasedAt?: string | null;
  status: RecordStatus;
  date: string;
  reportedAt: string;
  eventDateTime?: string;
  confidentialInfo?: string;
  flagCount?: number;
  flags?: ItemFlag[];
  isHiddenByAccountStatus?: boolean;
  hasPendingRequest?: boolean;
  hasApprovedRequest?: boolean;
}
