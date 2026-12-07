import type { AdminUserRole } from "@/components/admin/types";

export function roleLabel(role: AdminUserRole): string {
  if (role === "admin") return "Admin";
  if (role === "staff") return "Staff";
  return "School user";
}
