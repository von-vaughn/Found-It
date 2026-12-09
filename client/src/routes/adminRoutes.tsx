import { lazy } from "react";
import type { RouteObject } from "react-router-dom";
import { Navigate } from "react-router-dom";
import { ProtectedRoute } from "@/components/auth/ProtectedRoute";
import { paths } from "./paths";

const AdminLayout = lazy(() =>
  import("@/pages/admin/AdminLayout").then((m) => ({ default: m.AdminLayout })),
);
const OverviewPage = lazy(() =>
  import("@/pages/admin/OverviewPage").then((m) => ({ default: m.OverviewPage })),
);
const ReportsPage = lazy(() =>
  import("@/pages/admin/ReportsPage").then((m) => ({ default: m.ReportsPage })),
);
const ReportedItemsPage = lazy(() =>
  import("@/pages/admin/ReportedItemsPage").then((m) => ({
    default: m.ReportedItemsPage,
  })),
);
const AdminCreatePostPage = lazy(() =>
  import("@/pages/admin/AdminCreatePostPage").then((m) => ({
    default: m.AdminCreatePostPage,
  })),
);
const ClaimsPage = lazy(() =>
  import("@/pages/admin/ClaimsPage").then((m) => ({ default: m.ClaimsPage })),
);
const ClaimDetailPage = lazy(() =>
  import("@/pages/admin/ClaimDetailPage").then((m) => ({
    default: m.ClaimDetailPage,
  })),
);
const ReturnItemDetailPage = lazy(() =>
  import("@/pages/admin/ReturnItemDetailPage").then((m) => ({
    default: m.ReturnItemDetailPage,
  })),
);
const WalkInPage = lazy(() =>
  import("@/pages/admin/WalkInPage").then((m) => ({ default: m.WalkInPage })),
);
const UsersPage = lazy(() =>
  import("@/pages/admin/UsersPage").then((m) => ({ default: m.UsersPage })),
);
const AuditLogsPage = lazy(() =>
  import("@/pages/admin/AuditLogsPage").then((m) => ({
    default: m.AuditLogsPage,
  })),
);

export function getAdminRoutes(): RouteObject[] {
  return [
    {
      path: paths.admin,
      element: (
        <ProtectedRoute allowedRoles={["staff", "admin"]}>
          <AdminLayout />
        </ProtectedRoute>
      ),
      children: [
        { index: true, element: <OverviewPage /> },
        { path: "items", element: <ReportsPage /> },
        { path: "items/new", element: <AdminCreatePostPage /> },
        { path: "reported", element: <ReportedItemsPage /> },
        { path: "reported/:itemId", element: <ReportedItemsPage /> },
        { path: "lost", element: <Navigate to={paths.adminItems} replace /> },
        { path: "found", element: <Navigate to={paths.adminItems} replace /> },
        { path: "claims", element: <ClaimsPage /> },
        { path: "claims/:claimId", element: <ClaimDetailPage /> },
        {
          path: "returns",
          element: <Navigate to={`${paths.adminClaims}?tab=returns`} replace />,
        },
        { path: "returns/:returnId", element: <ReturnItemDetailPage /> },
        { path: "walk-in", element: <WalkInPage /> },
        {
          // User management is admin only; staff bounce back to the dashboard.
          path: "users",
          element: (
            <ProtectedRoute allowedRoles={["admin"]}>
              <UsersPage />
            </ProtectedRoute>
          ),
        },
        {
          path: "filter-options",
          element: <Navigate to={paths.adminItems} replace />,
        },
        {
          // Audit logs are admin only; staff bounce back to the dashboard.
          path: "audit",
          element: (
            <ProtectedRoute allowedRoles={["admin"]}>
              <AuditLogsPage />
            </ProtectedRoute>
          ),
        },
      ],
    },
  ];
}
