import React, { useMemo, useState } from "react";
import { ArrowLeft } from "lucide-react";
import {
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
import { UnsavedChangesDialog } from "@/components/UnsavedChangesGuard";
import { useUnsavedChangesGuard } from "@/hooks/useUnsavedChangesGuard";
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
  const { blocker, allowNextNavigation } =
    useUnsavedChangesGuard(hasUnsavedChanges);

  const handleAddItem = () => {
    allowNextNavigation();
    setHasUnsavedChanges(false);
    navigate("/dashboard");
  };

  const handleUpdateItem = () => {
    allowNextNavigation();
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
                      allowNextNavigation();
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

      <UnsavedChangesDialog
        blocker={blocker}
        title={isEditingRoute ? "Discard unsaved changes?" : "Leave this page?"}
        description={
          isEditingRoute
            ? "You have unsaved changes to this report. If you leave now, your edits will be lost."
            : "You have unsaved details in this item report. If you leave now, what you entered will be lost."
        }
        cancelLabel={isEditingRoute ? "Keep editing" : "Stay on page"}
        confirmLabel={isEditingRoute ? "Discard changes" : "Discard & leave"}
      />
    </div>
  );
};
