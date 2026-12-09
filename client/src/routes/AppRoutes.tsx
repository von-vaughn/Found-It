import { Suspense, useCallback, useMemo } from "react";
import { Navigate, useLocation, useRoutes } from "react-router-dom";
import type { NewClaimRequest } from "@/types/claim";
import { paths } from "./paths";
import { getPublicRoutes } from "./publicRoutes";
import { getDashboardRoutes } from "./dashboardRoutes";
import { getAdminRoutes } from "./adminRoutes";
import type { ItemFilters } from "@/components/school_user/itemFilters";
import { useCreateClaim, useMyClaims } from "@/hooks/useClaims";
import { useMyReturns } from "@/hooks/useReturns";
import { toClaimRequests, toFoundReportClaims } from "@/lib/claimAdapter";
import { LoadingScreen } from "@/components/LoadingScreen";

interface AppRoutesProps {
  onBrowseLost: () => void;
  onBrowseFound: () => void;
  filters: ItemFilters;
  onFiltersChange: (filters: ItemFilters) => void;
}

const USER_REQUESTS_ROUTE_RE = /^\/dashboard\/(claims|items\/[^/]+(\/claim)?)\/?$/;

export function AppRoutes({
  onBrowseLost,
  onBrowseFound,
  filters,
  onFiltersChange,
}: AppRoutesProps) {
  const { pathname } = useLocation();
  const needsUserRequests = USER_REQUESTS_ROUTE_RE.test(pathname);
  const { data: serverClaims = [] } = useMyClaims({ enabled: needsUserRequests });
  const { data: serverReturns = [] } = useMyReturns({ enabled: needsUserRequests });
  const createClaimMutation = useCreateClaim();
  const submittedClaims = useMemo(
    () => toClaimRequests(serverClaims),
    [serverClaims],
  );
  const foundReports = useMemo(
    () => toFoundReportClaims(serverReturns),
    [serverReturns],
  );

  const handleSubmitClaim = useCallback(
    async (claim: NewClaimRequest) => {
      await createClaimMutation.mutateAsync({
        itemId: claim.itemId,
        claimantTitle: claim.claimantTitle ?? claim.item,
        color: claim.color,
        building: claim.building,
        dateLost: claim.dateLost,
        timeLost: claim.timeLost,
        location: claim.location,
        details: claim.details,
        importantDetails: claim.importantDetails ?? "",
        evidence: claim.evidence,
      });
    },
    [createClaimMutation],
  );

  const routes = useMemo(
    () => [
      ...getPublicRoutes({
        onBrowseLost,
        onBrowseFound,
      }),
      ...getDashboardRoutes({
        submittedClaims,
        foundReports,
        onSubmitClaim: handleSubmitClaim,
        filters,
        onFiltersChange,
      }),
      ...getAdminRoutes(),
      {
        path: paths.fallback,
        element: <Navigate to={paths.home} replace />,
      },
    ],
    [
      onBrowseLost,
      onBrowseFound,
      submittedClaims,
      foundReports,
      handleSubmitClaim,
      filters,
      onFiltersChange,
    ],
  );

  const element = useRoutes(routes);
  return <Suspense fallback={<LoadingScreen message="Loading..." />}>{element}</Suspense>;
}
