import type { RouteObject } from "react-router-dom";
import { ProtectedRoute } from "@/components/auth/ProtectedRoute";
import { DashboardLayout } from "@/pages/school_user/DashboardLayout";
import { DashboardPage } from "@/pages/school_user/DashboardPage";
import { CreatePostPage } from "@/pages/school_user/CreatePostPage";
import { NotificationsPage } from "@/pages/school_user/NotificationsPage";
import { ItemDetailPage } from "@/pages/school_user/ItemDetailPage";
import { FoundReportPage } from "@/pages/school_user/FoundReportPage";
import { ClaimPage } from "@/pages/school_user/ClaimPage";
import { MyClaimsPage } from "@/pages/school_user/MyClaimsPage";
import { FiltersPage } from "@/pages/school_user/FiltersPage";
import { ProfilePage } from "@/pages/school_user/ProfilePage";
import type {
  ClaimRequest,
  NewClaimRequest,
} from "@/types/claim";
import type { ItemFilters } from "@/components/school_user/itemFilters";
import { paths } from "./paths";

interface DashboardRoutesOptions {
  submittedClaims: ClaimRequest[];
  foundReports: ClaimRequest[];
  onSubmitClaim: (claim: NewClaimRequest) => void;
  filters: ItemFilters;
  onFiltersChange: (filters: ItemFilters) => void;
}

export function getDashboardRoutes({
  submittedClaims,
  foundReports,
  onSubmitClaim,
  filters,
  onFiltersChange,
}: DashboardRoutesOptions): RouteObject[] {
  return [
    {
      path: paths.dashboard,
      element: (
        <ProtectedRoute allowedRoles={["school_user", "staff", "admin"]}>
          <DashboardLayout />
        </ProtectedRoute>
      ),
      children: [
        {
          index: true,
          element: (
            <DashboardPage
              filters={filters}
              onFiltersChange={onFiltersChange}
            />
          ),
        },
        {
          path: "filters",
          element: (
            <FiltersPage
              filters={filters}
              onFiltersChange={onFiltersChange}
            />
          ),
        },
        {
          path: "create",
          element: (
            <CreatePostPage
              filters={filters}
              onFiltersChange={onFiltersChange}
            />
          ),
        },
        {
          path: "notifications",
          element: (
            <NotificationsPage
              filters={filters}
              onFiltersChange={onFiltersChange}
            />
          ),
        },
        {
          path: "items/:id",
          element: (
            <ItemDetailPage
              onSubmitClaim={onSubmitClaim}
              submittedClaims={submittedClaims}
              foundReports={foundReports}
              filters={filters}
              onFiltersChange={onFiltersChange}
            />
          ),
        },
        {
          path: "items/:id/edit",
          element: (
            <CreatePostPage
              filters={filters}
              onFiltersChange={onFiltersChange}
            />
          ),
        },
        {
          path: "items/:id/found-report",
          element: (
            <FoundReportPage
              filters={filters}
              onFiltersChange={onFiltersChange}
            />
          ),
        },
        {
          path: "items/:id/claim",
          element: (
            <ClaimPage
              submittedClaims={submittedClaims}
              filters={filters}
              onFiltersChange={onFiltersChange}
              onSubmitClaim={onSubmitClaim}
            />
          ),
        },
        {
          path: "profile",
          element: (
            <ProfilePage
              filters={filters}
              onFiltersChange={onFiltersChange}
            />
          ),
        },
        {
          path: "claims",
          element: (
            <MyClaimsPage
              submittedClaims={submittedClaims}
              foundReports={foundReports}
              filters={filters}
              onFiltersChange={onFiltersChange}
            />
          ),
        },
      ],
    },
  ];
}
