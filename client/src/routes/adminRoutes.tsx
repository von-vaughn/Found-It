import type { RouteObject } from "react-router-dom";
import { Navigate } from "react-router-dom";
import { AdminLayout } from "@/pages/admin/AdminLayout";
import { OverviewPage } from "@/pages/admin/OverviewPage";
import { ReportsPage } from "@/pages/admin/ReportsPage";
import { ReportedItemsPage } from "@/pages/admin/ReportedItemsPage";
import { AdminCreatePostPage } from "@/pages/admin/AdminCreatePostPage";
import { ClaimsPage } from "@/pages/admin/ClaimsPage";
import { ClaimDetailPage } from "@/pages/admin/ClaimDetailPage";
import { ReturnItemDetailPage } from "@/pages/admin/ReturnItemDetailPage";
import { WalkInPage } from "@/pages/admin/WalkInPage";
import { UsersPage } from "@/pages/admin/UsersPage";
import { AuditLogsPage } from "@/pages/admin/AuditLogsPage";
import { ProtectedRoute } from "@/components/auth/ProtectedRoute";
import { paths } from "./paths";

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
