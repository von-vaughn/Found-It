import { useState } from "react";
import { Navigate, useLocation, useNavigate, useSearchParams } from "react-router-dom";
import { ScanLine } from "lucide-react";
import { LoadMoreButton } from "@/components/LoadMoreButton";
import { AdminQrScannerModal } from "@/components/admin/AdminQrScannerModal";
import { ClaimsListPanel } from "@/components/admin/ClaimsView";
import { ItemDetailsDialog } from "@/components/admin/ItemDetailsDialog";
import { Panel } from "@/components/admin/Panel";
import { ReturnsListPanel } from "@/components/admin/ReturnsView";
import { useSelectedReport } from "@/components/admin/useSelectedReport";
import { useIsMobileView } from "@/hooks/useIsMobileView";
import { paths } from "@/routes/paths";
import { AdminLayout } from "./AdminLayout";
import { useAdminReturnsWorkflow } from "./useAdminReturnsWorkflow";
import { useFoundClaimsWorkflow } from "./useFoundClaimsWorkflow";

type RequestsTab = "claims" | "returns";
type ResolutionFilter = "active" | "completed";

export function ClaimsPage() {
  const navigate = useNavigate();
  const location = useLocation();
  const [searchParams, setSearchParams] = useSearchParams();
  const [scannerOpen, setScannerOpen] = useState(false);
  const { selectedReport, setSelectedReport, dialogRef } = useSelectedReport();
  const isMobileView = useIsMobileView();

  const activeTab: RequestsTab =
    searchParams.get("tab") === "returns" ? "returns" : "claims";
  const query = searchParams.get("q") ?? "";
  const statusFilter: ResolutionFilter =
    searchParams.get("status") === "completed" ? "completed" : "active";

  const setQuery = (nextQuery: string) => {
    const next = new URLSearchParams(window.location.search);
    if (nextQuery) next.set("q", nextQuery);
    else next.delete("q");
    setSearchParams(next, { replace: true });
  };

  const setStatusFilter = (nextStatus: ResolutionFilter) => {
    const next = new URLSearchParams(window.location.search);
    if (nextStatus !== "active") next.set("status", nextStatus);
    else next.delete("status");
    setSearchParams(next, { replace: true });
  };

  const claimsWorkflow = useFoundClaimsWorkflow();
  const returnsWorkflow = useAdminReturnsWorkflow();

  const claimIdFromUrl = searchParams.get("claimId");
  if (claimIdFromUrl) {
    return (
      <Navigate
        to={`${paths.adminClaims}/${encodeURIComponent(claimIdFromUrl)}`}
        replace
      />
    );
  }

  const returnIdFromUrl = searchParams.get("returnId");
  if (returnIdFromUrl) {
    return (
      <Navigate
        to={`${paths.adminReturns}/${encodeURIComponent(returnIdFromUrl)}`}
        replace
      />
    );
  }

  const switchTab = (nextTab: RequestsTab) => {
    setSearchParams(nextTab === "returns" ? { tab: "returns" } : {}, {
      replace: true,
    });
  };

  const handleSelectClaim = (id: string) => {
    navigate(`${paths.adminClaims}/${encodeURIComponent(id)}`, {
      state: { from: `${location.pathname}${location.search}` },
    });
  };

  const handleSelectReturn = (id: string) => {
    navigate(`${paths.adminReturns}/${encodeURIComponent(id)}`, {
      state: { from: `${location.pathname}${location.search}` },
    });
  };

  const isLoading =
    activeTab === "claims"
      ? claimsWorkflow.isLoading
      : returnsWorkflow.isLoading;
  const isError =
    activeTab === "claims" ? claimsWorkflow.isError : returnsWorkflow.isError;
  const refetch =
    activeTab === "claims" ? claimsWorkflow.refetch : returnsWorkflow.refetch;

  const scanQrButton = !isMobileView ? (
    <button
      type="button"
      onClick={() => setScannerOpen(true)}
      className="inline-flex h-9 items-center gap-2 rounded-lg border border-neutral-200 bg-white px-3 text-xs font-medium text-neutral-800 transition-colors hover:bg-neutral-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#E5192D] dark:border-neutral-800 dark:bg-neutral-900 dark:text-neutral-100 dark:hover:bg-neutral-800"
    >
      <ScanLine
        className="h-4 w-4 text-neutral-500 dark:text-neutral-400"
        strokeWidth={1.75}
        aria-hidden="true"
      />
      Scan QR
    </button>
  ) : null;

  const typeSelect = (
    <>
      <label className="sr-only" htmlFor="claims-type-filter">
        Claims and return requests
      </label>
      <select
        id="claims-type-filter"
        value={activeTab}
        onChange={(event) =>
          switchTab(event.target.value as "claims" | "returns")
        }
        className="h-9 rounded-md border border-neutral-200 bg-white px-2.5 text-xs font-medium text-neutral-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#E5192D] dark:border-neutral-800 dark:bg-neutral-900 dark:text-neutral-300"
      >
        <option value="claims">
          Claims ({claimsWorkflow.foundItemClaims.length})
        </option>
        <option value="returns">
          Returns ({returnsWorkflow.visibleRequests.length})
        </option>
      </select>
      <label className="sr-only" htmlFor="claims-status-filter">
        Filter by item status
      </label>
      <select
        id="claims-status-filter"
        value={statusFilter}
        onChange={(event) =>
          setStatusFilter(event.target.value as ResolutionFilter)
        }
        className="h-9 rounded-md border border-neutral-200 bg-white px-2.5 text-xs text-neutral-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#E5192D] dark:border-neutral-800 dark:bg-neutral-900 dark:text-neutral-300"
      >
        <option value="active">Request</option>
        <option value="completed">
          {activeTab === "claims" ? "Claimed" : "Returned to owner"}
        </option>
      </select>
      {scanQrButton}
    </>
  );

  return (
    <AdminLayout activeSection="claims">
      {isLoading ? (
        <Panel
          ariaLabel={activeTab === "claims" ? "Claim requests" : "Return requests"}
          className="flex h-[calc(100dvh-7rem)] min-h-[30rem] flex-col overflow-hidden sm:h-[calc(100dvh-4rem)]"
        >
          <div className="flex shrink-0 flex-wrap items-center justify-end gap-2 border-b border-neutral-100 px-4 py-3 sm:px-5 dark:border-neutral-800">
            {typeSelect}
          </div>
          <div className="flex min-h-0 flex-1 items-center justify-center px-6 py-12">
            <p className="text-sm text-neutral-500 dark:text-neutral-400">
              {activeTab === "claims"
                ? "Loading claims"
                : "Loading return requests"}
            </p>
          </div>
        </Panel>
      ) : isError ? (
        <Panel
          ariaLabel={activeTab === "claims" ? "Claim requests" : "Return requests"}
          className="flex h-[calc(100dvh-7rem)] min-h-[30rem] flex-col overflow-hidden sm:h-[calc(100dvh-4rem)]"
        >
          <div className="flex shrink-0 flex-wrap items-center justify-end gap-2 border-b border-neutral-100 px-4 py-3 sm:px-5 dark:border-neutral-800">
            {typeSelect}
          </div>
          <div className="flex min-h-0 flex-1 flex-col items-center justify-center gap-3 px-6 py-12 text-center">
            <p className="text-sm font-medium text-neutral-900 dark:text-neutral-100">
              {activeTab === "claims"
                ? "Could not load claims"
                : "Could not load return requests"}
            </p>
            <button
              type="button"
              onClick={refetch}
              className="inline-flex h-9 items-center rounded-lg bg-[#E5192D] px-4 text-xs font-medium text-white transition-colors hover:bg-[#c81526] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#E5192D] focus-visible:ring-offset-2 dark:focus-visible:ring-offset-neutral-900"
            >
              Retry
            </button>
          </div>
        </Panel>
      ) : activeTab === "claims" ? (
        <>
          <ClaimsListPanel
            claims={claimsWorkflow.foundItemClaims}
            reports={claimsWorkflow.reports}
            query={query}
            onQueryChange={setQuery}
            statusFilter={statusFilter}
            toolbarFilter={typeSelect}
            onSelectClaim={handleSelectClaim}
            onPreviewItem={setSelectedReport}
          />
          <LoadMoreButton
            hasMore={claimsWorkflow.hasMore}
            isLoading={claimsWorkflow.isFetchingMore}
            onLoadMore={claimsWorkflow.fetchMore}
            label="Load more claims"
          />
        </>
      ) : (
        <>
          <ReturnsListPanel
            visibleRequests={returnsWorkflow.visibleRequests}
            reports={returnsWorkflow.reports}
            query={query}
            onQueryChange={setQuery}
            statusFilter={statusFilter}
            toolbarFilter={typeSelect}
            onSelectReturn={handleSelectReturn}
            onPreviewItem={setSelectedReport}
          />
          <LoadMoreButton
            hasMore={returnsWorkflow.hasMore}
            isLoading={returnsWorkflow.isFetchingMore}
            onLoadMore={returnsWorkflow.fetchMore}
            label="Load more returns"
          />
        </>
      )}
      {!isMobileView && (
        <AdminQrScannerModal
          open={scannerOpen}
          onClose={() => setScannerOpen(false)}
          onScanSuccess={(targetPath) => {
            setScannerOpen(false);
            navigate(targetPath);
          }}
        />
      )}
      <ItemDetailsDialog
        report={selectedReport}
        dialogRef={dialogRef}
        onClose={() => setSelectedReport(null)}
      />
    </AdminLayout>
  );
}
