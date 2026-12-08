import { useEffect, useMemo, useState } from "react";
import { ArrowLeft } from "lucide-react";
import { useLocation, useNavigate, useParams, useSearchParams } from "react-router-dom";
import toast from "react-hot-toast";
import { serverItemToAdminReport } from "@/components/admin/adminData";
import {
  ReportedItemDossier,
  ReportedItemsSkeleton,
  ReportedItemsView,
} from "@/components/admin/ReportedItemsView";
import {
  useDeleteItem,
  useDismissItemFlags,
  useFlaggedItems,
} from "@/hooks/useItems";
import { paths } from "@/routes/paths";
import { AdminLayout } from "./AdminLayout";

export function ReportedItemsPage() {
  const navigate = useNavigate();
  const location = useLocation();
  const { itemId } = useParams<{ itemId?: string }>();
  const [searchParams, setSearchParams] = useSearchParams();
  const [query, setQuery] = useState(() => searchParams.get("q") ?? "");
  const [typeFilter, setTypeFilter] = useState<"All" | "Lost" | "Found">(() => {
    const raw = searchParams.get("type");
    return raw === "Lost" || raw === "Found" ? raw : "All";
  });

  const returnTo =
    (location.state as { from?: string } | null)?.from ||
    `${paths.adminReported}${location.search}`;

  useEffect(() => {
    if (itemId) return;
    const next = new URLSearchParams(searchParams);
    if (query) next.set("q", query);
    else next.delete("q");
    if (typeFilter !== "All") next.set("type", typeFilter);
    else next.delete("type");
    if (next.toString() === searchParams.toString()) return;
    setSearchParams(next, { replace: true });
  }, [itemId, query, searchParams, setSearchParams, typeFilter]);

  const { data: items = [], isLoading, isError, refetch } = useFlaggedItems();
  const dismissItemFlags = useDismissItemFlags();
  const deleteItem = useDeleteItem();

  const flaggedReports = useMemo(() => {
    return items
      .map(serverItemToAdminReport)
      .filter((report) => (report.flags?.length ?? report.flagCount ?? 0) > 0)
      .sort((a, b) => {
        const flagDiff =
          (b.flags?.length ?? b.flagCount ?? 0) -
          (a.flags?.length ?? a.flagCount ?? 0);
        if (flagDiff !== 0) return flagDiff;
        const aTime = a.flags?.[0]?.createdAt ?? "";
        const bTime = b.flags?.[0]?.createdAt ?? "";
        return bTime.localeCompare(aTime);
      });
  }, [items]);

  const queryMatched = useMemo(() => {
    const normalized = query.trim().toLowerCase();
    if (!normalized) return flaggedReports;
    return flaggedReports.filter((report) => {
      const haystack = [
        report.title,
        report.reportedBy,
        report.category,
        ...(report.flags ?? []).flatMap((flag) => [
          flag.reason,
          flag.reporterName,
          flag.reporterEmail,
        ]),
      ]
        .filter(Boolean)
        .join(" ")
        .toLowerCase();
      return haystack.includes(normalized);
    });
  }, [flaggedReports, query]);

  const typeCounts = useMemo(
    () => ({
      All: queryMatched.length,
      Lost: queryMatched.filter((report) => report.type === "Lost").length,
      Found: queryMatched.filter((report) => report.type === "Found").length,
    }),
    [queryMatched],
  );

  const visibleReports = useMemo(() => {
    if (typeFilter === "All") return queryMatched;
    return queryMatched.filter((report) => report.type === typeFilter);
  }, [queryMatched, typeFilter]);

  const selectedReport = useMemo(() => {
    if (!itemId) return null;
    return flaggedReports.find((report) => report.id === itemId) ?? null;
  }, [flaggedReports, itemId]);

  const handleDismissFlags = (id: string, onSuccess?: () => void) => {
    dismissItemFlags.mutate(id, {
      onSuccess: () => {
        toast.success("Flags dismissed.");
        onSuccess?.();
        navigate(returnTo, { replace: true });
      },
      onError: () => {
        toast.error("Could not dismiss flags. Please try again.");
      },
    });
  };

  const handleDeleteReport = (
    id: string,
    reason: string,
    onSuccess: () => void,
  ) => {
    deleteItem.mutate(
      { id, reason },
      {
        onSuccess: () => {
          toast.success("Reported item deleted.");
          onSuccess();
          navigate(returnTo, { replace: true });
        },
        onError: (err) => {
          const message = (
            err as { response?: { data?: { message?: string } } }
          )?.response?.data?.message;
          toast.error(
            message ?? "Could not delete this report. Please try again.",
          );
        },
      },
    );
  };

  const resetFilters = () => {
    setQuery("");
    setTypeFilter("All");
  };

  if (itemId) {
    const backButton = (
      <button
        type="button"
        onClick={() => navigate(returnTo)}
        className="-ml-3 mb-4 inline-flex items-center gap-2 rounded-full px-3 py-2 text-xs font-bold text-neutral-600 transition-colors hover:bg-neutral-100 hover:text-neutral-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-neutral-400 focus-visible:ring-offset-2 dark:text-neutral-400 dark:hover:bg-neutral-800 dark:hover:text-neutral-100"
      >
        <ArrowLeft className="h-4 w-4" aria-hidden="true" />
        Back to reported items
      </button>
    );

    return (
      <AdminLayout activeSection="reported">
        {backButton}
        {isLoading ? (
          <p className="px-5 py-10 text-center text-sm text-neutral-500 dark:text-neutral-400">
            Loading reported item…
          </p>
        ) : isError ? (
          <div className="flex flex-col items-center justify-center rounded-xl border border-neutral-200 bg-white px-6 py-16 text-center dark:border-neutral-800 dark:bg-neutral-900">
            <p className="text-sm font-medium text-neutral-800 dark:text-neutral-200">
              Could not load this reported item
            </p>
            <button
              type="button"
              onClick={() => void refetch()}
              className="mt-4 inline-flex h-9 items-center rounded-lg bg-[#E5192D] px-4 text-xs font-semibold text-white transition-colors hover:bg-[#c81424] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#E5192D]"
            >
              Retry
            </button>
          </div>
        ) : !selectedReport ? (
          <div className="flex flex-col items-center justify-center rounded-xl border border-neutral-200 bg-white px-6 py-16 text-center dark:border-neutral-800 dark:bg-neutral-900">
            <p className="text-sm font-semibold text-neutral-900 dark:text-neutral-100">
              Reported item not found
            </p>
            <p className="mt-1.5 max-w-md text-xs text-neutral-500 dark:text-neutral-400">
              Its flags may have already been dismissed or the post may have been removed.
            </p>
            <button
              type="button"
              onClick={() => navigate(returnTo)}
              className="mt-5 inline-flex h-9 items-center rounded-lg border border-neutral-200 bg-white px-4 text-xs font-medium text-neutral-700 transition-colors hover:bg-neutral-50 dark:border-neutral-700 dark:bg-neutral-900 dark:text-neutral-300 dark:hover:bg-neutral-800"
            >
              Back to reported items
            </button>
          </div>
        ) : (
          <ReportedItemDossier
            key={selectedReport.id}
            activeReport={selectedReport}
            onDismissFlags={handleDismissFlags}
            isDismissingFlags={dismissItemFlags.isPending}
            onDeleteReport={handleDeleteReport}
            isDeletingReport={deleteItem.isPending}
          />
        )}
      </AdminLayout>
    );
  }

  return (
    <AdminLayout activeSection="reported">
      {isLoading ? (
        <ReportedItemsSkeleton />
      ) : isError ? (
        <div className="flex flex-col items-center justify-center rounded-xl border border-neutral-200 bg-white px-6 py-16 text-center dark:border-neutral-800 dark:bg-neutral-900">
          <p className="text-sm font-medium text-neutral-800 dark:text-neutral-200">
            Could not load reported items
          </p>
          <button
            type="button"
            onClick={() => void refetch()}
            className="mt-4 inline-flex h-9 items-center rounded-lg bg-[#E5192D] px-4 text-xs font-semibold text-white transition-colors hover:bg-[#c81424] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#E5192D]"
          >
            Retry
          </button>
        </div>
      ) : (
        <ReportedItemsView
          reports={visibleReports}
          allFlaggedCount={flaggedReports.length}
          query={query}
          onQueryChange={setQuery}
          typeFilter={typeFilter}
          onTypeFilterChange={setTypeFilter}
          typeCounts={typeCounts}
          onSelectId={(id) => {
            navigate(
              `${paths.adminReported}/${encodeURIComponent(id)}${location.search}`,
              { state: { from: `${location.pathname}${location.search}` } },
            );
          }}
          onResetFilters={resetFilters}
          onBrowseAllItems={() => navigate(paths.adminItems)}
        />
      )}
    </AdminLayout>
  );
}
