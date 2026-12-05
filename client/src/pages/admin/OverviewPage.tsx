import { useMemo } from "react";
import { useNavigate } from "react-router-dom";
import { Overview } from "@/components/admin/Overview";
import { serverItemToAdminReport } from "@/components/admin/adminData";
import type { AdminSection } from "@/components/admin/types";
import { useAuth } from "@/context/useAuth";
import { useItems } from "@/hooks/useItems";
import { useAdminClaims } from "@/hooks/useClaims";
import { useAdminReturns } from "@/hooks/useReturns";
import { toClaimRequests, toFoundReportClaims } from "@/lib/claimAdapter";
import { paths } from "@/routes/paths";
import { AdminLayout } from "./AdminLayout";
import { adminSectionPaths } from "./sectionPaths";

export function OverviewPage() {
  const navigate = useNavigate();
  const { user } = useAuth();
  const isAdmin = user?.role === "admin";
  const {
    data: serverItems = [],
    isLoading: itemsLoading,
    isError: itemsError,
    refetch: refetchItems,
  } = useItems();
  const {
    data: serverClaims = [],
    isLoading: claimsLoading,
    isError: claimsError,
    refetch: refetchClaims,
  } = useAdminClaims();
  const {
    data: serverReturns = [],
    isLoading: returnsLoading,
    isError: returnsError,
    refetch: refetchReturns,
  } = useAdminReturns();

  const isLoading = itemsLoading || claimsLoading || returnsLoading;
  const isError = itemsError || claimsError || returnsError;

  const reports = useMemo(
    () => serverItems.map(serverItemToAdminReport),
    [serverItems],
  );
  const claims = useMemo(
    () => toClaimRequests(serverClaims),
    [serverClaims],
  );
  const returnRequests = useMemo(
    () => toFoundReportClaims(serverReturns),
    [serverReturns],
  );

  const handleNavigate = (section: AdminSection | "returns") => {
    if (section === "returns") {
      navigate(`${paths.adminClaims}?tab=returns`);
      return;
    }
    navigate(adminSectionPaths[section]);
  };

  const handleRetry = () => {
    void refetchItems();
    void refetchClaims();
    void refetchReturns();
  };

  return (
    <AdminLayout activeSection="overview">
      {isLoading ? (
        <div className="flex min-h-[320px] items-center justify-center rounded-xl border border-neutral-200 bg-white px-6 py-12 dark:border-neutral-800 dark:bg-neutral-900">
          <p className="text-sm text-neutral-500 dark:text-neutral-400">
            Loading dashboard…
          </p>
        </div>
      ) : isError ? (
        <div className="flex min-h-[320px] flex-col items-center justify-center gap-3 rounded-xl border border-neutral-200 bg-white px-6 py-12 text-center dark:border-neutral-800 dark:bg-neutral-900">
          <p className="text-sm font-medium text-neutral-800 dark:text-neutral-200">
            Could not load dashboard data.
          </p>
          <button
            type="button"
            onClick={handleRetry}
            className="inline-flex h-9 items-center rounded-lg bg-[#E5192D] px-4 text-xs font-semibold text-white transition-colors hover:bg-[#c81424] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#E5192D]"
          >
            Retry
          </button>
        </div>
      ) : (
        <Overview
          reports={reports}
          claims={claims}
          returnRequests={returnRequests}
          isAdmin={isAdmin}
          onNavigate={handleNavigate}
        />
      )}
    </AdminLayout>
  );
}

export default OverviewPage;
