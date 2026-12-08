import React, { useRef, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { ArrowLeft, ArrowRight } from "lucide-react";
import { FoundReportFlow, type FoundFlowStep } from "@/components/school_user/FoundReportFlow";
import { Header } from "@/components/school_user/Header";
import { Sidebar } from "@/components/school_user/Sidebar";
import {
  countActiveFilters,
  defaultFilters,
  type ItemFilters,
} from "@/components/school_user/itemFilters";
import { useAuth } from "@/context/useAuth";
import { useItemDetail } from "@/hooks/useItems";
import { useMyReturns } from "@/hooks/useReturns";

const MAX_REJECTED_RETURN_ATTEMPTS = 2;

interface FoundReportPageProps {
  filters: ItemFilters;
  onFiltersChange: (filters: ItemFilters) => void;
}

export const FoundReportPage: React.FC<FoundReportPageProps> = ({
  filters,
  onFiltersChange,
}) => {
  const { id } = useParams<{ id: string }>();
  const { user } = useAuth();
  const navigate = useNavigate();
  const { data: serverItem, isLoading: isItemLoading } = useItemDetail(
    id ?? "",
  );
  const { data: myReturns = [], isLoading: isReturnsLoading } = useMyReturns();
  const activeReturn = id
    ? myReturns.find(
        (entry) => entry.itemId === id && entry.status !== "rejected",
      )
    : undefined;
  const rejectedReturnCount = id
    ? myReturns.filter(
        (entry) => entry.itemId === id && entry.status === "rejected",
      ).length
    : 0;
  const maxAttemptsReached =
    !activeReturn && rejectedReturnCount >= MAX_REJECTED_RETURN_ATTEMPTS;
  const lostItemTitle = serverItem?.name ?? "";
  const [searchQuery, setSearchQuery] = useState("");
  const [flowStep, setFlowStep] = useState<FoundFlowStep>("camera");
  const searchInputRef = useRef<HTMLInputElement>(null);

  const goBack = () =>
    window.history.length > 1 ? navigate(-1) : navigate("/dashboard");

  const handleSearchChange = (query: string) => {
    setSearchQuery(query);
    navigate(
      query.trim()
        ? `/dashboard?q=${encodeURIComponent(query.trim())}`
        : "/dashboard",
      { replace: true },
    );
  };

  return (
    <div className="flex min-h-screen flex-col bg-[#f7f7f8] font-open-sans text-neutral-900 selection:bg-[#E5192D] selection:text-white dark:bg-neutral-950 dark:text-neutral-100">
      <Sidebar
        activeTab="home"
        hideMobileNav
        onTabChange={(tab) => {
          if (tab === "home") navigate("/dashboard");
          if (tab === "claims") navigate("/dashboard/claims");
        }}
        onOpenCreateModal={() => navigate("/dashboard/create")}
      />

      <div className="flex min-w-0 flex-1 flex-col">
        <div className="hidden md:block">
          <Header
            searchQuery={searchQuery}
            onSearchChange={handleSearchChange}
            searchInputRef={searchInputRef}
            activeFilterCount={countActiveFilters(filters)}
            filters={filters}
            onFiltersChange={onFiltersChange}
            onClearFilters={() => onFiltersChange(defaultFilters)}
          />
        </div>

        <div className="min-w-0 w-full flex-1">
          <main className="mx-auto w-full max-w-7xl flex-1 bg-[#f7f7f8] px-4 py-6 sm:px-6 lg:px-8 dark:bg-neutral-950">
            {flowStep !== "confirmation" && (
              <button
                type="button"
                onClick={flowStep === "camera" ? goBack : () => setFlowStep("camera")}
                className="inline-flex items-center gap-2 rounded-full px-3 py-2 text-xs font-bold text-neutral-600 transition-colors hover:bg-neutral-100 hover:text-neutral-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-neutral-400 focus-visible:ring-offset-2 dark:text-neutral-400 dark:hover:bg-neutral-800 dark:hover:text-neutral-100"
              >
                <ArrowLeft className="h-4 w-4" aria-hidden="true" />
                Go back
              </button>
            )}

            <div className="mt-3 pb-8">
              {(isItemLoading && !serverItem) || isReturnsLoading ? (
                <div className="flex justify-center py-16">
                  <div className="h-8 w-8 animate-spin rounded-full border-2 border-neutral-300 border-t-[#E5192D]" />
                </div>
              ) : !serverItem ? (
                <div className="py-16 text-center">
                  <h1 className="text-lg font-extrabold text-neutral-900 dark:text-neutral-100">
                    Item not found
                  </h1>
                  <p className="mx-auto mt-2 max-w-sm text-sm text-neutral-500 dark:text-neutral-400">
                    This item may have been removed.
                  </p>
                  <button
                    type="button"
                    onClick={() => navigate("/dashboard")}
                    className="mt-6 inline-flex items-center gap-2 rounded-xl bg-neutral-900 px-4 py-2.5 text-xs font-bold text-white transition-colors hover:bg-neutral-700"
                  >
                    Back to dashboard
                    <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                  </button>
                </div>
              ) : flowStep !== "confirmation" &&
                (activeReturn || maxAttemptsReached) ? (
                <div className="py-10 text-center">
                  <h1 className="text-xl font-extrabold tracking-tight text-neutral-900 dark:text-neutral-100">
                    {activeReturn
                      ? "Found report already submitted"
                      : "Maximum attempts reached"}
                  </h1>
                  <p className="mx-auto mt-2 max-w-sm text-sm leading-relaxed text-neutral-600 dark:text-neutral-400">
                    {activeReturn
                      ? "You already have an active found report for this item. Track its status in Claims & Returned."
                      : "You have reached the maximum number of found report attempts for this item."}
                  </p>
                  <button
                    type="button"
                    onClick={() => navigate("/dashboard/claims")}
                    className="mt-6 inline-flex h-11 items-center justify-center gap-2 rounded-xl bg-neutral-900 px-5 text-xs font-bold text-white transition-colors hover:bg-neutral-700"
                  >
                    View Claims & Returned
                    <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                  </button>
                </div>
              ) : serverItem.isReturned ||
                serverItem.reportType !== "lost" ||
                (user?.id && serverItem.reporterId === user.id) ? (
                <div className="py-10 text-center">
                  <h1 className="text-xl font-extrabold tracking-tight text-neutral-900 dark:text-neutral-100">
                    {serverItem.isReturned
                      ? "Item already returned"
                      : "Found report unavailable"}
                  </h1>
                  <p className="mx-auto mt-2 max-w-sm text-sm leading-relaxed text-neutral-600 dark:text-neutral-400">
                    {serverItem.isReturned
                      ? "This lost item has already been returned to its owner."
                      : "Found reports can only be submitted on another user's lost item report."}
                  </p>
                  <button
                    type="button"
                    onClick={() => navigate("/dashboard")}
                    className="mt-6 inline-flex h-11 items-center justify-center gap-2 rounded-xl bg-neutral-900 px-5 text-xs font-bold text-white transition-colors hover:bg-neutral-700"
                  >
                    Back to dashboard
                    <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                  </button>
                </div>
              ) : (
                <FoundReportFlow
                  key={id}
                  active
                  framed={false}
                  onExit={goBack}
                  step={flowStep}
                  onStepChange={setFlowStep}
                  lostItemId={id ?? ""}
                  lostItemTitle={lostItemTitle}
                  lostItemColor={serverItem.color ?? ""}
                  lostItemDate={serverItem.itemDate}
                  lostItemTime={serverItem.itemTime ?? ""}
                />
              )}
            </div>
          </main>
        </div>
      </div>
    </div>
  );
};
