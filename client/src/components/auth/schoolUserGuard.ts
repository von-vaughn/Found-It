import type { Role } from "@/context/auth-context";

/**
 * Determines whether a given user role should be blocked from the public landing
 * browse section and redirected to their authenticated dashboard.
 */
export function isSchoolUserRole(role?: string | null): boolean {
  return role === "school_user";
}

/**
 * Validates an optional post-login `?redirect=` target against safe internal
 * prefixes and the signed-in user's role.
 */
export function resolveSafeRedirect(
  rawRedirect: string | null,
  role: Role | undefined,
  roleHome: string,
): string {
  if (!rawRedirect) return roleHome;
  if (
    !rawRedirect.startsWith("/") ||
    rawRedirect.startsWith("//") ||
    rawRedirect.includes(":")
  ) {
    return roleHome;
  }
  const pathname = rawRedirect.split(/[?#]/, 1)[0];
  if (pathname === "/admin" || pathname.startsWith("/admin/")) {
    return role === "staff" || role === "admin" ? rawRedirect : roleHome;
  }
  if (pathname === "/dashboard" || pathname.startsWith("/dashboard/")) {
    return rawRedirect;
  }
  return roleHome;
}
