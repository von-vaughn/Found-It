import { Outlet, useLocation, useNavigate } from "react-router-dom";
import { Sidebar } from "@/components/school_user/Sidebar";
import { paths } from "@/routes/paths";

function resolveDashboardActiveTab(pathname: string, from?: string): string {
  if (pathname === paths.dashboardCreate || pathname.endsWith("/edit")) {
    return "create";
  }
  if (pathname === paths.dashboardClaims) return "claims";
  if (pathname === paths.dashboardNotifications) return "notifications";
  if (pathname === paths.dashboardProfile) return "profile";
  if (
    pathname.startsWith("/dashboard/items/") &&
    !pathname.endsWith("/claim") &&
    !pathname.endsWith("/found-report")
  ) {
    if (from === paths.dashboardProfile) return "profile";
    if (from === paths.dashboardClaims) return "claims";
  }
  return "home";
}

export function DashboardLayout() {
  const navigate = useNavigate();
  const location = useLocation();
  const locationState = location.state as { from?: string } | null;
  const activeTab = resolveDashboardActiveTab(
    location.pathname,
    locationState?.from,
  );
  const hideMobileNav =
    location.pathname.endsWith("/claim") ||
    location.pathname.endsWith("/found-report");

  return (
    <div className="flex min-h-screen flex-col bg-[#f7f7f8] font-open-sans text-neutral-900 selection:bg-[#E5192D] selection:text-white dark:bg-neutral-950 dark:text-neutral-100">
      <Sidebar
        activeTab={activeTab}
        hideMobileNav={hideMobileNav}
        onTabChange={(tab) => {
          if (tab === "home") navigate(paths.dashboard);
          if (tab === "claims") navigate(paths.dashboardClaims);
        }}
        onOpenCreateModal={() => navigate(paths.dashboardCreate)}
      />

      <Outlet />
    </div>
  );
}
