import { lazy } from "react";
import type { RouteObject } from "react-router-dom";
import { ProtectedRoute } from "@/components/auth/ProtectedRoute";
import type {
  ClaimRequest,
  NewClaimRequest,
} from "@/types/claim";
import type { ItemFilters } from "@/components/school_user/itemFilters";
import { paths } from "./paths";

const DashboardLayout = lazy(() =>
  import("@/pages/school_user/DashboardLayout").then((m) => ({
    default: m.DashboardLayout,
  })),
);
const DashboardPage = lazy(() =>
  import("@/pages/school_user/DashboardPage").then((m) => ({
    default: m.DashboardPage,
  })),
);
const CreatePostPage = lazy(() =>
  import("@/pages/school_user/CreatePostPage").then((m) => ({
    default: m.CreatePostPage,
  })),
);
const NotificationsPage = lazy(() =>
  import("@/pages/school_user/NotificationsPage").then((m) => ({
    default: m.NotificationsPage,
  })),
);
const ItemDetailPage = lazy(() =>
  import("@/pages/school_user/ItemDetailPage").then((m) => ({
    default: m.ItemDetailPage,
  })),
);
const FoundReportPage = lazy(() =>
  import("@/pages/school_user/FoundReportPage").then((m) => ({
    default: m.FoundReportPage,
  })),
);
const ClaimPage = lazy(() =>
  import("@/pages/school_user/ClaimPage").then((m) => ({
    default: m.ClaimPage,
  })),
);
const MyClaimsPage = lazy(() =>
  import("@/pages/school_user/MyClaimsPage").then((m) => ({
    default: m.MyClaimsPage,
  })),
);
const FiltersPage = lazy(() =>
  import("@/pages/school_user/FiltersPage").then((m) => ({
    default: m.FiltersPage,
  })),
);
const ProfilePage = lazy(() =>
  import("@/pages/school_user/ProfilePage").then((m) => ({
    default: m.ProfilePage,
  })),
);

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
