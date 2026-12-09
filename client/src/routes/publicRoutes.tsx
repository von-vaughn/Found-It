import { lazy } from "react";
import type { RouteObject } from "react-router-dom";
import { HomePage } from "@/pages/landing/HomePage";
import { RedirectIfAuthenticated } from "@/components/auth/RedirectIfAuthenticated";
import { RedirectIfSchoolUser } from "@/components/auth/RedirectIfSchoolUser";
import { LegacyItemsRedirect } from "./LegacyItemsRedirect";
import { paths } from "./paths";

const BrowseItemsPage = lazy(() =>
  import("@/pages/landing/BrowseItemsPage").then((m) => ({
    default: m.BrowseItemsPage,
  })),
);
const BrowseFiltersPage = lazy(() =>
  import("@/pages/landing/BrowseFiltersPage").then((m) => ({
    default: m.BrowseFiltersPage,
  })),
);
const BrowseItemDetailPage = lazy(() =>
  import("@/pages/landing/BrowseItemDetailPage").then((m) => ({
    default: m.BrowseItemDetailPage,
  })),
);

interface PublicRoutesOptions {
  onBrowseLost: () => void;
  onBrowseFound: () => void;
}

export function getPublicRoutes({
  onBrowseLost,
  onBrowseFound,
}: PublicRoutesOptions): RouteObject[] {
  return [
    {
      path: paths.home,
      element: (
        <RedirectIfAuthenticated>
          <HomePage onBrowseLost={onBrowseLost} onBrowseFound={onBrowseFound} />
        </RedirectIfAuthenticated>
      ),
    },
    {
      path: paths.browse,
      element: (
        <RedirectIfSchoolUser>
          <BrowseItemsPage />
        </RedirectIfSchoolUser>
      ),
    },
    {
      path: paths.browseFilters,
      element: (
        <RedirectIfSchoolUser>
          <BrowseFiltersPage />
        </RedirectIfSchoolUser>
      ),
    },
    {
      path: paths.browseItem,
      element: (
        <RedirectIfSchoolUser>
          <BrowseItemDetailPage />
        </RedirectIfSchoolUser>
      ),
    },
    {
      path: paths.lostItems,
      element: (
        <RedirectIfSchoolUser>
          <LegacyItemsRedirect type="lost" />
        </RedirectIfSchoolUser>
      ),
    },
    {
      path: paths.foundItems,
      element: (
        <RedirectIfSchoolUser>
          <LegacyItemsRedirect type="found" />
        </RedirectIfSchoolUser>
      ),
    },
  ];
}
