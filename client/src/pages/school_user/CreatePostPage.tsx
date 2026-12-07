import React, { useEffect, useMemo, useRef, useState } from "react";
import { ArrowLeft } from "lucide-react";
import {
  useBlocker,
  useLocation,
  useNavigate,
  useParams,
  useSearchParams,
} from "react-router-dom";
import {
  CreatePostForm,
  type CreatePostDraft,
} from "@/components/school_user/CreatePostForm";
import { FadeIn } from "@/components/FadeIn";
import { Sidebar } from "@/components/school_user/Sidebar";
import type { ItemFilters } from "@/components/school_user/itemFilters";
import { useAuth } from "@/context/useAuth";
import { useItemDetail } from "@/hooks/useItems";
import { toClientItem } from "@/lib/itemAdapter";

interface CreatePostPageProps {
  filters: ItemFilters;
  onFiltersChange: (filters: ItemFilters) => void;
}

export const CreatePostPage: React.FC<CreatePostPageProps> = () => {
  const navigate = useNavigate();
  const location = useLocation();
  const { id } = useParams<{ id?: string }>();
  const [searchParams] = useSearchParams();
  const { user } = useAuth();
  const isEditingRoute = Boolean(id);
  const { data: serverItem, isLoading: isItemLoading } = useItemDetail(
    id ?? "",
  );
  const initialDraft =
    !isEditingRoute
      ? ((location.state as { draftFromRejectedClaim?: CreatePostDraft } | null)
          ?.draftFromRejectedClaim ?? null)
      : null;

  const initialType =
    initialDraft?.type ??
    (searchParams.get("type") === "found" ? "found" : "lost");

  const initialItem = useMemo(() => {
    if (!id || !serverItem) return null;
    return toClientItem(serverItem);
  }, [id, serverItem]);

  const isOwnReport = Boolean(
    serverItem && user?.id && serverItem.reporterId === user.id,
  );
  const isStaffOrAdmin = user?.role === "staff" || user?.role === "admin";
  const editLockReason = (() => {
    if (!isEditingRoute || !serverItem) return null;
    if (!isOwnReport && !isStaffOrAdmin) {
      return "Only the author can edit this report.";
    }
    if (serverItem.isClaimed || serverItem.isReturned) {
      return "This item has already been resolved and can no longer be edited.";
    }
    if (serverItem.hasApprovedRequest) {
      return "Cannot edit a report with an approved request.";
    }
    if (!isStaffOrAdmin && serverItem.hasPendingRequest) {
      return "Cannot edit a report while there are pending requests on it.";
    }
    return null;
  })();

  const [hasUnsavedChanges, setHasUnsavedChanges] = useState(false);
  const allowNavigationRef = useRef(false);

  const shouldBlockNavigation = isEditingRoute && hasUnsavedChanges;

  const blocker = useBlocker(
    ({ currentLocation, nextLocation }) =>
      !allowNavigationRef.current &&
      shouldBlockNavigation &&
      (currentLocation.pathname !== nextLocation.pathname ||
        currentLocation.search !== nextLocation.search),
  );

  useEffect(() => {
    if (!shouldBlockNavigation) return;
    const handleBeforeUnload = (event: BeforeUnloadEvent) => {
      if (allowNavigationRef.current) return;
      event.preventDefault();
      event.returnValue = "";
    };
    window.addEventListener("beforeunload", handleBeforeUnload);
    return () => window.removeEventListener("beforeunload", handleBeforeUnload);
  }, [shouldBlockNavigation]);

  useEffect(() => {
    if (blocker.state !== "blocked") return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        blocker.reset();
      }
    };
    document.addEventListener("keydown", handleKeyDown);
    return () => document.removeEventListener("keydown", handleKeyDown);
  }, [blocker]);

  const handleAddItem = () => {
    allowNavigationRef.current = true;
    navigate("/dashboard");
  };

  const handleUpdateItem = () => {
    allowNavigationRef.current = true;
    setHasUnsavedChanges(false);
    navigate(id ? `/dashboard/items/${id}` : "/dashboard");
  };

  const handleGoBack = () => {
    if (window.history.length > 1) {
      navigate(-1);
    } else {
      navigate(id ? `/dashboard/items/${id}` : "/dashboard");
    }
  };

  return (
    <div className="flex min-h-screen flex-col bg-[#f7f7f8] font-open-sans text-neutral-900 selection:bg-[#E5192D] selection:text-white dark:bg-neutral-950 dark:text-neutral-100">
      <Sidebar
        activeTab="create"
        onTabChange={(tab) => {
          if (tab === "home") navigate("/dashboard");
          if (tab === "claims") navigate("/dashboard/claims");
        }}
        onOpenCreateModal={() => navigate("/dashboard/create")}
      />

      <div className="flex min-w-0 flex-1 flex-col">
        <main
          className={`mx-auto w-full max-w-7xl flex-1 bg-[#f7f7f8] px-4 sm:px-6 lg:px-8 dark:bg-neutral-950 ${
            isEditingRoute ? "pt-4 pb-6 sm:pb-8" : "py-6 sm:py-8"
          }`}
        >
          <div className="min-w-0 w-full">
            {isEditingRoute && (
              <FadeIn>
                <div className="mb-4 flex w-full items-center justify-between">
                  <button
                    type="button"
                    onClick={handleGoBack}
                    className="-ml-3 inline-flex cursor-pointer items-center gap-2 rounded-full px-3 py-2 text-xs font-bold text-neutral-600 transition-colors hover:bg-neutral-100 hover:text-neutral-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-neutral-400 focus-visible:ring-offset-2 dark:text-neutral-400 dark:hover:bg-neutral-800 dark:hover:text-neutral-100"
                  >
                    <ArrowLeft className="h-4 w-4" aria-hidden="true" />
                    Go back
                  </button>
                </div>
              </FadeIn>
            )}
            {isEditingRoute && isItemLoading && !initialItem ? (
              <p className="mt-8 text-sm text-neutral-500 dark:text-neutral-400">
                Loading report…
              </p>
            ) : isEditingRoute && (!initialItem || editLockReason) ? (
              <FadeIn>
                <div className="mt-8 space-y-2">
                  <h1 className="text-xl font-extrabold tracking-tight text-neutral-900 dark:text-neutral-100">
                    {initialItem ? "Cannot edit this report" : "Report not found"}
                  </h1>
                  <p className="text-sm text-neutral-600 dark:text-neutral-400">
                    {initialItem
                      ? editLockReason
                      : "This report may have been removed."}
                  </p>
                </div>
              </FadeIn>
            ) : (
              <>
                {isEditingRoute && (
                  <FadeIn>
                    <header className="mb-6">
                      <h1 className="text-2xl font-extrabold tracking-tight text-neutral-900 dark:text-neutral-100">
                        Edit your report
                      </h1>
                    </header>
                  </FadeIn>
                )}

                <FadeIn delay={0.05}>
                  <CreatePostForm
                    active
                    onAddItem={handleAddItem}
                    onUpdateItem={handleUpdateItem}
                    onSubmitted={() => {
                      allowNavigationRef.current = true;
                      setHasUnsavedChanges(false);
                      navigate(id ? `/dashboard/items/${id}` : "/dashboard");
                    }}
                    onDirtyChange={setHasUnsavedChanges}
                    initialType={initialType}
                    initialItem={initialItem}
                    initialDraft={initialDraft}
                  />
                </FadeIn>
              </>
            )}
          </div>
        </main>
      </div>

      {blocker.state === "blocked" && (
        <div
          role="alertdialog"
          aria-modal="true"
          aria-labelledby="unsaved-changes-title"
          aria-describedby="unsaved-changes-description"
          className="fixed inset-0 z-50 flex items-center justify-center p-4"
        >
          <div
            aria-hidden="true"
            onClick={() => blocker.reset()}
            className="absolute inset-0 bg-neutral-950/50 backdrop-blur-[2px]"
          />
          <div className="relative w-full max-w-sm rounded-2xl border border-neutral-200 bg-white p-6 shadow-2xl dark:border-neutral-800 dark:bg-neutral-900">
            <h2
              id="unsaved-changes-title"
              className="text-base font-bold text-neutral-900 dark:text-neutral-100"
            >
              Discard unsaved changes?
            </h2>
            <p
              id="unsaved-changes-description"
              className="mt-1.5 text-sm leading-relaxed text-neutral-600 dark:text-neutral-400"
            >
              You have unsaved changes to this report. If you leave now, your
              edits will be lost.
            </p>
            <div className="mt-5 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => blocker.reset()}
                className="inline-flex h-9 cursor-pointer items-center justify-center rounded-lg border border-neutral-200 bg-white px-3.5 text-xs font-semibold text-neutral-700 transition-colors hover:bg-neutral-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-neutral-400 dark:border-neutral-700 dark:bg-neutral-900 dark:text-neutral-200 dark:hover:bg-neutral-800"
              >
                Stay on page
              </button>
              <button
                type="button"
                onClick={() => blocker.proceed()}
                className="inline-flex h-9 cursor-pointer items-center justify-center rounded-lg bg-[#E5192D] px-3.5 text-xs font-semibold text-white transition-colors hover:bg-[#c81424] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#E5192D] focus-visible:ring-offset-2"
              >
                Leave without saving
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
