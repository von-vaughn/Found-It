import React, { useEffect, useMemo, useState } from "react";
import { createPortal } from "react-dom";
import { useLocation, useNavigate, useParams } from "react-router-dom";
import {
  ArrowLeft,
  Flag,
  Pencil,
  Trash2,
} from "lucide-react";
import toast from "react-hot-toast";
import { Sidebar } from "@/components/school_user/Sidebar";
import { ItemCard } from "@/components/school_user/ItemCard";
import { FadeIn } from "@/components/FadeIn";
import { StaggerGrid, StaggerItem } from "@/components/StaggerGridItem";
import { FoundItemCameraModal } from "@/components/school_user/FoundItemCameraModal";
import { OwnershipClaimModal } from "@/components/school_user/OwnershipClaimModal";
import { PickupQrCard } from "@/components/school_user/PickupQrCard";
import { selectRelatedItems } from "@/components/school_user/relatedItems";
import { ReportPostDialog } from "@/components/school_user/ReportPostDialog";
import {
  RequestEditDialog,
  type EditableRequestPayload,
} from "@/components/school_user/RequestEditDialog";
import { formatCategoryLabel } from "@/hooks/useCategories";
import { EMPTY_ITEMS } from "@/data/mockItems";
import { ColorValue } from "@/components/ColorPickerField";
import { NoItemImage } from "@/components/NoItemImage";
import { useAuth } from "@/context/useAuth";
import {
  useItemDetail,
  useDeleteItem,
  useItems,
} from "@/hooks/useItems";
import { useDeleteClaim, useUpdateClaim } from "@/hooks/useClaims";
import {
  useDeleteReturnRequest,
  useItemReturns,
  useUpdateReturnRequest,
} from "@/hooks/useReturns";
import { toClientItem, toClientItems } from "@/lib/itemAdapter";
import { extractItemDateAndTime } from "@/lib/date";
import { toFoundReportClaims } from "@/lib/claimAdapter";
import { parseItemEventDate } from "@/lib/date";
import { UUID_RE } from "@/services/itemService";
import type {
  ClaimRequest,
  NewClaimRequest,
} from "@/types/claim";
import { PhotoCarousel } from "@/components/PhotoCarousel";
import {
  simplifiedClaimStatusStyles,
  simplifyClaimStatus,
  submissionStatusLabel,
} from "@/components/school_user/claimStatus";
import {
  type ItemFilters,
} from "@/components/school_user/itemFilters";

interface ItemDetailPageProps {
  submittedClaims?: ClaimRequest[];
  foundReports?: ClaimRequest[];
  onSubmitClaim?: (claim: NewClaimRequest) => void;
  filters: ItemFilters;
  onFiltersChange: (filters: ItemFilters) => void;
}

export const ItemDetailPage: React.FC<ItemDetailPageProps> = ({
  submittedClaims = [],
  foundReports = [],
  onSubmitClaim,
}) => {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const location = useLocation();
  const locationState = location.state as { from?: string } | null;
  const sidebarActiveTab =
    locationState?.from === "/dashboard/profile"
      ? "profile"
      : locationState?.from === "/dashboard/claims"
        ? "claims"
        : "home";
  const { user } = useAuth();
  const items = EMPTY_ITEMS;

  const handleGoBack = () => {
    if (window.history.length > 1) {
      navigate(-1);
    } else {
      navigate("/dashboard");
    }
  };

  const deleteItemMutation = useDeleteItem();
  const { data: serverItem, isLoading: isItemLoading } = useItemDetail(
    id ?? "",
    {
      enabled: !deleteItemMutation.isPending && !deleteItemMutation.isSuccess,
    },
  );
  const { data: serverItems } = useItems(undefined, {
    staleTime: 30_000,
    retry: 1,
  });

  const item = useMemo(() => {
    if (serverItem) return toClientItem(serverItem);
    return items.find((entry) => entry.id === id);
  }, [serverItem, items, id]);

  const [foundItemCameraOpen, setFoundItemCameraOpen] = useState(false);
  const [ownershipClaimOpen, setOwnershipClaimOpen] = useState(false);
  const [deleteDialogOpen, setDeleteDialogOpen] = useState(false);
  const [reportDialogOpen, setReportDialogOpen] = useState(false);
  const [editingRequest, setEditingRequest] = useState<ClaimRequest | null>(
    null,
  );
  const [cancelingRequest, setCancelingRequest] = useState<ClaimRequest | null>(
    null,
  );
  const [selectedImageIndex, setSelectedImageIndex] = useState(0);
  const updateClaim = useUpdateClaim();
  const deleteClaim = useDeleteClaim();
  const updateReturnRequest = useUpdateReturnRequest();
  const deleteReturnRequest = useDeleteReturnRequest();
  const isSubmittingRequestChange =
    updateClaim.isPending ||
    deleteClaim.isPending ||
    updateReturnRequest.isPending ||
    deleteReturnRequest.isPending;
  const isCancelingRequest =
    deleteClaim.isPending || deleteReturnRequest.isPending;

  useEffect(() => {
    if (!cancelingRequest) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !isCancelingRequest) {
        setCancelingRequest(null);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [cancelingRequest, isCancelingRequest]);

  const handleSaveRequest = async (payload: EditableRequestPayload) => {
    if (!editingRequest || editingRequest.status !== "Pending") return;
    if (editingRequest.kind === "return") {
      await updateReturnRequest.mutateAsync({ id: editingRequest.id, payload });
      toast.success("Found report updated.");
    } else {
      await updateClaim.mutateAsync({ id: editingRequest.id, payload });
      toast.success("Claim request updated.");
    }
    setEditingRequest(null);
  };

  const handleConfirmCancelRequest = async () => {
    if (
      !cancelingRequest ||
      cancelingRequest.status !== "Pending" ||
      isSubmittingRequestChange
    ) {
      return;
    }
    const label =
      cancelingRequest.kind === "return" ? "found report" : "claim request";
    try {
      if (cancelingRequest.kind === "return") {
        await deleteReturnRequest.mutateAsync(cancelingRequest.id);
      } else {
        await deleteClaim.mutateAsync(cancelingRequest.id);
      }
      setCancelingRequest(null);
      toast.success(`${label[0].toUpperCase()}${label.slice(1)} canceled.`);
    } catch (error) {
      const message = (
        error as { response?: { data?: { message?: string } } }
      )?.response?.data?.message;
      toast.error(message ?? `We couldn't cancel this ${label}.`);
    }
  };

  // Opening another item from the related list swaps the route id without
  // remounting the page; bring the new item's details into view.
  useEffect(() => {
    window.scrollTo(0, 0);
  }, [id]);

  const [prevId, setPrevId] = useState(id);
  if (id !== prevId) {
    setPrevId(id);
    setSelectedImageIndex(0);
    setReportDialogOpen(false);
  }

  const handleDeleteClick = () => {
    setDeleteDialogOpen(true);
  };

  const handleConfirmDelete = async () => {
    if (!item) return;
    if (UUID_RE.test(item.id)) {
      try {
        await deleteItemMutation.mutateAsync(item.id);
      } catch (err) {
        const message =
          (err as { response?: { data?: { message?: string } } })?.response
            ?.data?.message ?? "Failed to delete item from server.";
        console.error("Failed to delete item on server:", err);
        toast.error(message);
        return;
      }
    }
    setDeleteDialogOpen(false);
    toast.success("Your report was deleted.");
    navigate("/dashboard");
  };

  // Related posts come from the backend list:
  // - Own Lost post -> Found items in same category (excluding own posts)
  // - Own Found post -> Lost items in same category (excluding own posts)
  // - Someone else's post -> same type in same category
  const apiItems = useMemo(
    () => (serverItems ? toClientItems(serverItems) : []),
    [serverItems],
  );

  const isOwnItem = Boolean(
    serverItem && user?.id && serverItem.reporterId === user.id,
  );

  const isOwnLostItem = Boolean(
    isOwnItem &&
    (item?.type === "lost" || serverItem?.reportType === "lost"),
  );

  const { targetType: relatedTargetType, items: relatedItems } = useMemo(() => {
    if (!item) return { targetType: "found" as const, items: [] };
    return selectRelatedItems({
      currentItem: item,
      candidates: apiItems,
      isOwnItem,
      viewerId: user?.id,
    });
  }, [apiItems, isOwnItem, item, user?.id]);
  const { data: serverItemReturns = [] } = useItemReturns(
    isOwnLostItem ? item?.id : undefined,
  );
  const serverReturnClaims = useMemo(
    () => toFoundReportClaims(serverItemReturns),
    [serverItemReturns],
  );

  const finderReports = useMemo(() => {
    if (!item) return [];
    const all = [...serverReturnClaims, ...submittedClaims];
    const seen = new Set<string>();
    return all.filter((claim) => {
      if (claim.itemId !== item.id) return false;
      if (seen.has(claim.id)) return false;
      seen.add(claim.id);
      return true;
    });
  }, [item, serverReturnClaims, submittedClaims]);

  const existingClaim = useMemo(() => {
    if (!item) return null;
    return (
      submittedClaims.find(
        (claim) => claim.itemId === item.id && claim.status !== "Rejected",
      ) ?? null
    );
  }, [item, submittedClaims]);

  const existingFoundReport = useMemo(() => {
    if (!item) return null;
    const itemReturns = foundReports.filter(
      (report) => report.kind === "return" && report.itemId === item.id,
    );
    const activeReport = itemReturns.find(
      (report) => report.status !== "Rejected",
    );
    if (activeReport) return activeReport;
    const rejectedReports = itemReturns.filter(
      (report) => report.status === "Rejected",
    );
    return rejectedReports.length >= 2 ? rejectedReports[0] : null;
  }, [item, foundReports]);

  const foundReportStatus = existingFoundReport
    ? submissionStatusLabel(existingFoundReport)
    : null;
  const foundReportStatusStyle =
    foundReportStatus !== null
      ? simplifiedClaimStatusStyles[foundReportStatus]
      : "";

  const mySubmissionsForItem = useMemo(() => {
    if (!item || isOwnItem) return [];
    const list =
      item.type === "lost"
        ? foundReports.filter(
            (report) => report.kind === "return" && report.itemId === item.id,
          )
        : submittedClaims.filter((claim) => claim.itemId === item.id);
    const seen = new Set<string>();
    return list.filter((entry) => {
      if (seen.has(entry.id)) return false;
      seen.add(entry.id);
      return true;
    });
  }, [foundReports, isOwnItem, item, submittedClaims]);

  if (isItemLoading && !item) {
    return (
      <div className="min-h-screen bg-[#f7f7f8] dark:bg-neutral-950 flex flex-col font-open-sans text-neutral-900 dark:text-neutral-100">
        <Sidebar
          activeTab={sidebarActiveTab}
          onTabChange={(tab) => {
            if (tab === "claims") navigate("/dashboard/claims");
            else navigate("/dashboard");
          }}
          onOpenCreateModal={() => navigate("/dashboard/create")}
        />
        <div className="flex min-w-0 flex-1 flex-col">
          <div className="flex-1 flex items-center justify-center p-8">
            <div className="h-8 w-8 animate-spin rounded-full border-2 border-neutral-300 border-t-[#E5192D]" />
          </div>
        </div>
      </div>
    );
  }

  if (!item) {
    return (
      <div className="min-h-screen bg-[#f7f7f8] dark:bg-neutral-950 flex flex-col font-open-sans text-neutral-900 dark:text-neutral-100">
        <Sidebar
          activeTab={sidebarActiveTab}
          onTabChange={(tab) => {
            if (tab === "claims") navigate("/dashboard/claims");
            else navigate("/dashboard");
          }}
          onOpenCreateModal={() => navigate("/dashboard/create")}
        />
        <div className="flex min-w-0 flex-1 flex-col">
          <div
            className="min-w-0 w-full flex-1"
          >
            <div className="flex h-full items-center justify-center px-8 py-16">
              <FadeIn>
                <main className="max-w-sm text-center">
                  <h1 className="text-lg font-extrabold text-neutral-900 dark:text-neutral-100 text-balance">
                    Item not found
                  </h1>
                  <p className="mt-2 break-words text-sm text-neutral-500 dark:text-neutral-400">
                    The item you are looking for may have been removed or the link
                    is incorrect.
                  </p>
                  <button
                    type="button"
                    onClick={handleGoBack}
                    className="mt-6 inline-flex items-center gap-2 rounded-xl bg-neutral-900 px-4 py-2.5 text-xs font-bold text-white transition-colors hover:bg-neutral-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-neutral-900 focus-visible:ring-offset-2"
                  >
                    <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
                    Go back
                  </button>
                </main>
              </FadeIn>
            </div>
          </div>
        </div>
      </div>
    );
  }

  const isLost = item.type === "lost";
  const { eventDate, hasTime } = parseItemEventDate(item.dateTime, item.date);
  const itemDate = eventDate
    ? new Intl.DateTimeFormat("en-PH", { dateStyle: "medium" }).format(
        eventDate,
      )
    : null;
  const itemTime =
    eventDate && hasTime
      ? new Intl.DateTimeFormat("en-PH", { timeStyle: "short" }).format(
          eventDate,
        )
      : null;
  const galleryImages =
    item.images && item.images.length > 0
      ? item.images
      : item.image
        ? [item.image]
        : [];
  const activeHeroImage =
    galleryImages[selectedImageIndex] ?? galleryImages[0] ?? "";

  return (
    <div className="min-h-screen bg-[#f7f7f8] dark:bg-neutral-950 flex flex-col font-open-sans text-neutral-900 dark:text-neutral-100 selection:bg-[#E5192D] selection:text-white">
      <a
        href="#item-detail-main"
        className="sr-only focus:not-sr-only focus:absolute focus:left-20 focus:top-4 focus:z-50 focus:rounded-lg focus:bg-neutral-900 focus:px-3 focus:py-2 focus:text-xs focus:font-bold focus:text-white"
      >
        Skip to item details
      </a>
      <Sidebar
        activeTab={sidebarActiveTab}
        onTabChange={(tab) => {
            if (tab === "claims") navigate("/dashboard/claims");
            else navigate("/dashboard");
          }}
        onOpenCreateModal={() => navigate("/dashboard/create")}
      />

      <div className="flex min-w-0 flex-1 flex-col">
        <div className="flex-1 min-w-0 w-full max-w-7xl mx-auto bg-[#f7f7f8] dark:bg-neutral-950 px-4 sm:px-6 lg:px-8">
          <div className="min-w-0 w-full">
        {/* Detail actions row */}
        <FadeIn key={`actions-${item.id}`}>
        <div className="pt-4 flex items-center justify-between w-full">
          <button
            type="button"
            onClick={handleGoBack}
            className="-ml-3 inline-flex items-center gap-2 rounded-full px-3 py-2 text-xs font-bold text-neutral-600 dark:text-neutral-400 transition-colors hover:bg-neutral-100 dark:hover:bg-neutral-800 hover:text-neutral-900 dark:hover:text-neutral-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-neutral-400 focus-visible:ring-offset-2"
          >
            <ArrowLeft className="h-4 w-4" aria-hidden="true" />
            Go back
          </button>
          <div className="flex items-center gap-2">
            {isOwnItem ? (
              (() => {
                const isResolvedItem = Boolean(
                  serverItem?.isClaimed ||
                    serverItem?.isReturned ||
                    serverItem?.hasApprovedRequest ||
                    item.isClaimed ||
                    item.isReturned,
                );
                const isPendingLocked = Boolean(serverItem?.hasPendingRequest);
                const isEditLocked =
                  isResolvedItem ||
                  (user?.role === "school_user" && isPendingLocked);
                const isDeleteLocked = isResolvedItem || isPendingLocked;
                const editLockTitle = isResolvedItem
                  ? "This report can no longer be edited because it already has an approved or completed request."
                  : isEditLocked
                    ? "Cannot edit a report while there are pending requests on it."
                    : "Edit this report";
                const deleteLockTitle = isResolvedItem
                  ? "This report can no longer be deleted because it already has an approved or completed request."
                  : isDeleteLocked
                    ? "Cannot delete a report while there are pending requests on it."
                    : "Delete this report";
                return (
                  <>
                    <button
                      type="button"
                      disabled={isEditLocked}
                      title={editLockTitle}
                      onClick={() => navigate(`/dashboard/items/${item.id}/edit`)}
                      aria-label="Edit this report"
                      className="w-9 h-9 rounded-full flex items-center justify-center text-neutral-600 dark:text-neutral-400 transition-colors hover:bg-neutral-100 dark:hover:bg-neutral-800 hover:text-neutral-900 dark:hover:text-neutral-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-neutral-400 focus-visible:ring-offset-2 cursor-pointer disabled:cursor-not-allowed disabled:opacity-40 disabled:hover:bg-transparent"
                    >
                      <Pencil className="h-4 w-4" aria-hidden="true" />
                    </button>
                    <button
                      type="button"
                      disabled={isDeleteLocked}
                      title={deleteLockTitle}
                      onClick={handleDeleteClick}
                      aria-label="Delete this report"
                      className="w-9 h-9 rounded-full flex items-center justify-center text-[#B42332] transition-colors hover:bg-red-50 dark:hover:bg-red-500/10 hover:text-[#9F1424] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-neutral-400 focus-visible:ring-offset-2 cursor-pointer disabled:cursor-not-allowed disabled:opacity-40 disabled:hover:bg-transparent"
                    >
                      <Trash2 className="h-4 w-4" aria-hidden="true" />
                    </button>
                  </>
                );
              })()
            ) : item.hasReported ? (
              <button
                type="button"
                disabled
                title="You have already reported this post."
                className="inline-flex h-9 items-center gap-1.5 rounded-full bg-neutral-100 dark:bg-neutral-800 px-3 text-xs font-bold text-neutral-400 dark:text-neutral-500 cursor-not-allowed"
              >
                <Flag className="h-3.5 w-3.5" aria-hidden="true" />
                Post reported
              </button>
            ) : (
              <button
                type="button"
                onClick={() => {
                  if (!user) {
                    toast.error("Please sign in to report a post.");
                    return;
                  }
                  setReportDialogOpen(true);
                }}
                className="inline-flex h-9 items-center gap-1.5 rounded-full px-3 text-xs font-bold text-neutral-600 dark:text-neutral-400 transition-colors hover:bg-red-50 dark:hover:bg-red-500/10 hover:text-[#E5192D] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#E5192D] focus-visible:ring-offset-2 cursor-pointer"
              >
                <Flag className="h-3.5 w-3.5" aria-hidden="true" />
                Report post
              </button>
            )}
          </div>
        </div>
        </FadeIn>
        <main
          id="item-detail-main"
          className="min-w-0 w-full py-6 space-y-6"
        >
          {/* Hero: picture left, details right (no enclosing card) */}
          <div className="grid gap-8 md:grid-cols-2 md:items-start">
          {/* Hero image — fixed frame so every item measures the same */}
          <FadeIn key={`hero-${item.id}`} delay={0.04} className="min-w-0 space-y-3">
            {activeHeroImage ? (
              <div className="relative aspect-[4/3] max-h-[560px] w-full overflow-hidden rounded-3xl bg-neutral-100 dark:bg-neutral-800 border border-neutral-200/80 dark:border-neutral-800">
                <img
                  src={activeHeroImage}
                  alt={item.title}
                  width={1200}
                  height={900}
                  fetchPriority="high"
                  className="h-full w-full object-cover"
                />
              </div>
            ) : (
              <NoItemImage
                title="No image attached to this report."
                className="aspect-[4/3] max-h-[560px] w-full rounded-3xl"
              />
            )}
            {galleryImages.length > 1 && (
              <div className="flex gap-2 overflow-x-auto pb-1">
                {galleryImages.map((imgUrl, index) => (
                  <button
                    key={`${imgUrl}-${index}`}
                    type="button"
                    onClick={() => setSelectedImageIndex(index)}
                    aria-label={`View photo ${index + 1}`}
                    className={`h-16 w-16 shrink-0 overflow-hidden rounded-xl border-2 transition cursor-pointer ${
                      index === selectedImageIndex
                        ? "border-[#E5192D]"
                        : "border-transparent opacity-70 hover:opacity-100"
                    }`}
                  >
                    <img
                      src={imgUrl}
                      alt=""
                      className="h-full w-full object-cover"
                    />
                  </button>
                ))}
              </div>
            )}
          </FadeIn>

          {/* Details (not in a card) */}
          <FadeIn key={`details-${item.id}`} delay={0.08} className="min-w-0">
          <article className="min-w-0">
            {/* Reporter profile on top */}
            <div className="flex items-center gap-3 min-w-0">
              <div className="min-w-0 flex-1">
                <h1 className="truncate text-xl font-extrabold tracking-tight text-neutral-900 dark:text-neutral-100">
                  {item.title}
                </h1>
                <p className="truncate text-xs text-neutral-400 dark:text-neutral-500">
                  {item.timeAgo}
                </p>
              </div>
              {!isOwnItem &&
                (existingFoundReport ? (
                  <button
                    type="button"
                    onClick={() => navigate("/dashboard/claims")}
                    title="You already submitted a found report for this item."
                    className={`shrink-0 inline-flex h-10 items-center justify-center rounded-full px-4 text-xs font-bold transition-opacity hover:opacity-80 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#E5192D] focus-visible:ring-offset-2 cursor-pointer ${foundReportStatusStyle}`}
                  >
                    {foundReportStatus} found report
                  </button>
                ) : existingClaim ? (
                  <button
                    type="button"
                    onClick={() => navigate("/dashboard/claims")}
                    title="You already submitted a claim for this item."
                    className={`shrink-0 inline-flex h-10 items-center justify-center rounded-full px-4 text-xs font-bold transition-opacity hover:opacity-80 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#E5192D] focus-visible:ring-offset-2 cursor-pointer ${simplifiedClaimStatusStyles[simplifyClaimStatus(existingClaim.status)]}`}
                  >
                    {simplifyClaimStatus(existingClaim.status)} claim request
                  </button>
                ) : item.isClaimed || item.isReturned ? (
                  <span className="shrink-0 inline-flex h-10 items-center justify-center rounded-full bg-neutral-100 px-4 text-xs font-bold text-neutral-500 dark:bg-neutral-900 dark:text-neutral-400">
                    {isLost ? "Already returned" : "Already claimed"}
                  </span>
                ) : (
                  <button
                    type="button"
                    onClick={() => {
                      if (isLost) {
                        // On mobile the found flow is a full page, not a modal.
                        if (window.matchMedia("(max-width: 767px)").matches) {
                          navigate(`/dashboard/items/${item.id}/found-report`);
                          return;
                        }
                        setFoundItemCameraOpen(true);
                        return;
                      }
                      // On mobile the claim flow is a full page, not a modal.
                      if (window.matchMedia("(max-width: 767px)").matches) {
                        navigate(`/dashboard/items/${item.id}/claim`);
                        return;
                      }
                      setOwnershipClaimOpen(true);
                    }}
                    className="shrink-0 h-10 px-5 rounded-full bg-[#E5192D] text-white text-xs font-bold transition-colors hover:bg-[#c81424] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#E5192D] focus-visible:ring-offset-2 cursor-pointer"
                  >
                    {isLost ? "I Found This" : "This Is Mine"}
                  </button>
                ))}
            </div>

            <p className="mt-6 text-[11px] font-extrabold uppercase tracking-widest text-neutral-400 dark:text-neutral-500">
              {isLost ? "Lost item report" : "Found item report"}
            </p>
            <p className="mt-3 text-sm leading-relaxed text-neutral-600 dark:text-neutral-400 break-words">
              {item.description}
            </p>
            <dl className="mt-5 grid grid-cols-1 gap-x-6 border-y border-neutral-200/80 dark:border-neutral-800 text-xs sm:grid-cols-2">
              {item.color && (
                <div className="min-w-0 py-3">
                  <dt className="font-bold text-neutral-900 dark:text-neutral-100">Primary color</dt>
                  <dd className="mt-1 text-neutral-500 dark:text-neutral-400">
                    <ColorValue value={item.color} />
                  </dd>
                </div>
              )}
              <div className="min-w-0 py-3">
                <dt className="font-bold text-neutral-900 dark:text-neutral-100">Specific location</dt>
                <dd className="mt-1 break-words text-neutral-500 dark:text-neutral-400">
                  {item.location}
                </dd>
              </div>
              <div className="min-w-0 py-3">
                <dt className="font-bold text-neutral-900 dark:text-neutral-100">Building</dt>
                <dd className="mt-1 break-words text-neutral-500 dark:text-neutral-400">
                  {item.building?.trim() || "Not provided"}
                </dd>
              </div>
              <div className="min-w-0 py-3">
                <dt className="font-bold text-neutral-900 dark:text-neutral-100">
                  {isLost ? "Date lost" : "Date found"}
                </dt>
                <dd className="mt-1 text-neutral-500 dark:text-neutral-400">
                  {itemDate ?? "Not provided"}
                </dd>
              </div>
              <div className="min-w-0 py-3">
                <dt className="font-bold text-neutral-900 dark:text-neutral-100">
                  {isLost ? "Time lost" : "Time found"}
                </dt>
                <dd className="mt-1 text-neutral-500 dark:text-neutral-400">
                  {itemTime ?? "Not provided"}
                </dd>
              </div>
              <div className="min-w-0 py-3">
                <dt className="font-bold text-neutral-900 dark:text-neutral-100">Category</dt>
                <dd className="mt-1 text-neutral-500 dark:text-neutral-400">
                  {formatCategoryLabel(item.category, item.customCategory)}
                </dd>
              </div>
              {isOwnItem && item.confidentialInfo?.trim() && (
                <div className="min-w-0 py-3">
                  <dt className="font-bold text-neutral-900 dark:text-neutral-100">
                    Important details
                  </dt>
                  <dd className="mt-1 break-words text-neutral-500 dark:text-neutral-400">
                    {item.confidentialInfo}
                  </dd>
                </div>
              )}
            </dl>

          </article>
          </FadeIn>
          </div>

          {/* Current user's submitted claim request or found report for this item */}
          {!isOwnItem && mySubmissionsForItem.length > 0 && (
            <FadeIn key={`my-submissions-${item.id}`} delay={0.12}>
              <section aria-labelledby="my-submissions-heading">
                <h2
                  id="my-submissions-heading"
                  className="text-sm font-extrabold text-neutral-900 dark:text-neutral-100 text-balance"
                >
                  {isLost ? "Your Found Report" : "Your Claim Request"}
                </h2>
                <ul className="mt-4 divide-y divide-neutral-100 overflow-hidden rounded-2xl bg-white dark:divide-neutral-800 dark:bg-neutral-900">
                  {mySubmissionsForItem.map((submission) => {
                    const isFoundSubmission = submission.kind === "return";
                    const statusLabel = submissionStatusLabel(submission);
                    const statusStyle =
                      simplifiedClaimStatusStyles[statusLabel];
                    const isPending = submission.status === "Pending";
                    const canEditOrCancel =
                      isPending &&
                      !(isFoundSubmission && submission.receivedByOsa);
                    const detailImages = (submission.evidence ?? []).filter(
                      (src) => src !== item.image,
                    );

                    return (
                      <li key={submission.id} className="p-4 sm:p-5">
                        <div className="grid gap-5 md:grid-cols-[240px_minmax(0,1fr)] lg:grid-cols-[280px_minmax(0,1fr)]">
                          <PhotoCarousel
                            key={submission.id}
                            photos={detailImages.map((src, photoIdx) => ({
                              src,
                              alt: `${isFoundSubmission ? "Found item" : "Evidence"} photo ${photoIdx + 1} for ${submission.claimantTitle ?? submission.item}`,
                            }))}
                            emptySubtitle=""
                          />
                          <div className="flex min-w-0 flex-col">
                            <div className="flex flex-wrap items-start justify-between gap-2">
                              <div className="min-w-0 flex-1">
                                <h3 className="truncate text-lg font-extrabold tracking-tight text-neutral-900 dark:text-neutral-100">
                                  {submission.claimantTitle?.trim() ||
                                    submission.item ||
                                    (isFoundSubmission
                                      ? "Found item report"
                                      : "Claim request")}
                                </h3>
                                <p className="mt-1 flex flex-wrap items-center gap-x-2 text-[11px] text-neutral-400 dark:text-neutral-500">
                                  <span className="font-semibold uppercase tracking-wider">
                                    {isFoundSubmission
                                      ? "Return Request"
                                      : "Claim Request"}
                                  </span>
                                  <span aria-hidden="true">·</span>
                                  <span className="font-medium text-neutral-500 dark:text-neutral-400">
                                    Submitted{" "}
                                    <span className="font-mono tabular-nums">
                                      {submission.submitted}
                                    </span>
                                  </span>
                                </p>
                              </div>
                              <div className="flex shrink-0 items-center gap-2">
                                <span
                                  className={`inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-md px-2.5 py-1 text-[11px] font-bold ${statusStyle}`}
                                >
                                  {statusLabel}
                                </span>
                              </div>
                            </div>

                            <div className="mt-4">
                              <h4 className="text-[11px] font-medium text-neutral-400 dark:text-neutral-500">
                                Description
                              </h4>
                              <p className="mt-1 text-sm leading-relaxed text-neutral-800 dark:text-neutral-200">
                                {submission.details ||
                                  "No additional description provided."}
                              </p>
                            </div>

                            <dl className="mt-4 grid grid-cols-2 gap-px border-y border-neutral-200/80 bg-neutral-200/80 text-xs sm:grid-cols-3 dark:border-neutral-800 dark:bg-neutral-800">
                              <div className="bg-white px-3 py-3 dark:bg-neutral-900">
                                <dt className="text-[11px] text-neutral-400 dark:text-neutral-500">
                                  Primary color
                                </dt>
                                <dd className="mt-1 font-semibold text-neutral-900 dark:text-neutral-100">
                                  <ColorValue value={submission.color} />
                                </dd>
                              </div>
                              <div className="bg-white px-3 py-3 dark:bg-neutral-900">
                                <dt className="text-[11px] text-neutral-400 dark:text-neutral-500">
                                  {isFoundSubmission
                                    ? "Location found"
                                    : "Location lost"}
                                </dt>
                                <dd className="mt-1 font-semibold text-neutral-900 dark:text-neutral-100">
                                  {submission.location || "Not provided"}
                                </dd>
                              </div>
                              <div className="bg-white px-3 py-3 dark:bg-neutral-900">
                                <dt className="text-[11px] text-neutral-400 dark:text-neutral-500">
                                  Building
                                </dt>
                                <dd className="mt-1 font-semibold text-neutral-900 dark:text-neutral-100">
                                  {submission.building?.trim() || "Not provided"}
                                </dd>
                              </div>
                              <div className="bg-white px-3 py-3 dark:bg-neutral-900">
                                <dt className="text-[11px] text-neutral-400 dark:text-neutral-500">
                                  {isFoundSubmission
                                    ? "Date found"
                                    : "Date lost"}
                                </dt>
                                <dd className="mt-1 font-semibold text-neutral-900 dark:text-neutral-100">
                                  {submission.dateLost || "Not provided"}
                                </dd>
                              </div>
                              <div className="bg-white px-3 py-3 dark:bg-neutral-900">
                                <dt className="text-[11px] text-neutral-400 dark:text-neutral-500">
                                  {isFoundSubmission
                                    ? "Time found"
                                    : "Time lost"}
                                </dt>
                                <dd className="mt-1 font-semibold text-neutral-900 dark:text-neutral-100">
                                  {submission.timeLost || "Not provided"}
                                </dd>
                              </div>
                              <div className="bg-white px-3 py-3 dark:bg-neutral-900">
                                <dt className="text-[11px] text-neutral-400 dark:text-neutral-500">
                                  Important details
                                </dt>
                                <dd className="mt-1 break-words font-semibold text-neutral-900 dark:text-neutral-100">
                                  {submission.importantDetails?.trim() ||
                                    "Not provided"}
                                </dd>
                              </div>
                            </dl>

                            {statusLabel === "Approved" &&
                              !isFoundSubmission && (
                                <div className="mt-3 flex items-center justify-between gap-4 rounded-xl bg-emerald-50/80 px-4 py-3 dark:bg-emerald-950/30">
                                  <div className="min-w-0 flex-1 self-start">
                                    <h4 className="text-[11px] font-semibold text-emerald-800 dark:text-emerald-300">
                                      Pickup Instructions from OSA
                                    </h4>
                                    <p className="mt-2 whitespace-pre-line break-words text-sm leading-relaxed text-emerald-950 dark:text-emerald-100">
                                      {submission.approvalInstructions?.trim() ||
                                        "Visit OSA with your school ID to claim."}
                                    </p>
                                  </div>
                                  <PickupQrCard
                                    kind="claim"
                                    requestId={submission.id}
                                    itemName={item.title}
                                  />
                                </div>
                              )}

                            {statusLabel === "Approved" &&
                              isFoundSubmission && (
                                <div className="mt-3 rounded-xl bg-emerald-50/80 px-4 py-3 dark:bg-emerald-950/30">
                                  <h4 className="text-[11px] font-semibold text-emerald-800 dark:text-emerald-300">
                                    Approved by OSA
                                  </h4>
                                  <p className="mt-1 text-sm leading-relaxed text-emerald-950 dark:text-emerald-100">
                                    The lost-item owner has been notified to
                                    claim the item at OSA.
                                  </p>
                                </div>
                              )}

                            {(statusLabel === "Claimed" ||
                              statusLabel === "Returned") && (
                              <div className="mt-3 rounded-xl bg-teal-50/80 px-4 py-3 dark:bg-teal-950/30">
                                <h4 className="text-[11px] font-semibold text-teal-800 dark:text-teal-300">
                                  {statusLabel === "Claimed"
                                    ? "Item claimed"
                                    : "Item returned"}
                                </h4>
                              </div>
                            )}

                            {statusLabel === "Rejected" &&
                              submission.rejectionReason?.trim() && (
                                <div className="mt-3 rounded-xl bg-rose-50/80 px-4 py-3 dark:bg-rose-950/30">
                                  <h4 className="text-[11px] font-semibold text-rose-700 dark:text-rose-300">
                                    Rejection Reason
                                  </h4>
                                  <p className="mt-1 break-words text-sm leading-relaxed text-rose-900 dark:text-rose-200">
                                    {submission.rejectionReason}
                                  </p>
                                </div>
                              )}

                            {isPending &&
                              isFoundSubmission &&
                              submission.receivedByOsa && (
                                <div className="mt-3 rounded-xl bg-emerald-50/80 px-4 py-3 dark:bg-emerald-950/30">
                                  <p className="text-xs font-medium leading-relaxed text-emerald-900 dark:text-emerald-200">
                                    Item received by OSA — this found report can
                                    no longer be edited or canceled.
                                  </p>
                                </div>
                              )}

                            {canEditOrCancel && (
                              <div className="mt-auto flex flex-wrap items-center justify-end gap-2 pt-4">
                                <button
                                  type="button"
                                  disabled={isSubmittingRequestChange}
                                  onClick={() => setEditingRequest(submission)}
                                  className="inline-flex h-9 cursor-pointer items-center gap-1.5 rounded-full border border-neutral-200 bg-white px-4 text-xs font-bold text-neutral-700 transition-colors hover:bg-neutral-100 hover:text-neutral-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-neutral-400 focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-45 dark:border-neutral-700 dark:bg-neutral-900 dark:text-neutral-200 dark:hover:bg-neutral-800"
                                >
                                  <Pencil
                                    className="h-3.5 w-3.5"
                                    aria-hidden="true"
                                  />
                                  Edit
                                </button>
                                <button
                                  type="button"
                                  disabled={isSubmittingRequestChange}
                                  onClick={() => setCancelingRequest(submission)}
                                  className="inline-flex h-9 cursor-pointer items-center gap-1.5 rounded-full border border-red-200 bg-white px-4 text-xs font-bold text-red-600 transition-colors hover:bg-red-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-400 focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-45 dark:border-red-900/60 dark:bg-neutral-900 dark:text-red-400 dark:hover:bg-red-950/30"
                                >
                                  <Trash2
                                    className="h-3.5 w-3.5"
                                    aria-hidden="true"
                                  />
                                  Cancel
                                </button>
                              </div>
                            )}
                          </div>
                        </div>
                      </li>
                    );
                  })}
                </ul>
              </section>
            </FadeIn>
          )}

          {/* People holding this item (own lost reports only) */}
          {isOwnItem && isLost && finderReports.length > 0 && (
            <FadeIn key={`responses-${item.id}`} delay={0.12}>
              <section aria-labelledby="finder-reports-heading">
              <h2
                id="finder-reports-heading"
                className="text-sm font-extrabold text-neutral-900 dark:text-neutral-100 text-balance"
              >
                Responses to Your Lost Item
              </h2>
              <ul className="mt-4 divide-y divide-neutral-100 overflow-hidden rounded-2xl bg-white dark:divide-neutral-800 dark:bg-neutral-900">
                  {finderReports.map((claim) => {
                    const claimStatusLabel = submissionStatusLabel(claim);
                    const claimStatusStyle =
                      simplifiedClaimStatusStyles[claimStatusLabel];
                    const detailImages = (claim.evidence ?? []).filter(
                      (src) => src !== item.image,
                    );

                    return (
                      <li key={claim.id} className="p-4 sm:p-5">
                        <div className="grid gap-5 md:grid-cols-[240px_minmax(0,1fr)] lg:grid-cols-[280px_minmax(0,1fr)]">
                          <PhotoCarousel
                            key={claim.id}
                            photos={detailImages.map((src, photoIdx) => ({
                              src,
                              alt: `Found item photo ${photoIdx + 1} for ${claim.claimantTitle ?? claim.item}`,
                            }))}
                            emptySubtitle=""
                          />
                          <div className="flex min-w-0 flex-col">
                            <div className="flex flex-wrap items-start justify-between gap-2">
                              <div className="min-w-0 flex-1">
                                <h3 className="truncate text-lg font-extrabold tracking-tight text-neutral-900 dark:text-neutral-100">
                                  {claim.claimantTitle?.trim() ||
                                    claim.item ||
                                    "Found item report"}
                                </h3>
                                <p className="mt-1 flex flex-wrap items-center gap-x-2 text-[11px] text-neutral-400 dark:text-neutral-500">
                                  <span className="font-semibold uppercase tracking-wider">
                                    Return Request
                                  </span>
                                  <span aria-hidden="true">·</span>
                                  <span className="font-medium text-neutral-500 dark:text-neutral-400">
                                    Submitted{" "}
                                    <span className="font-mono tabular-nums">
                                      {claim.submitted}
                                    </span>
                                  </span>
                                </p>
                              </div>
                              <div className="flex shrink-0 items-center gap-2">
                                <span
                                  className={`inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-md px-2.5 py-1 text-[11px] font-bold ${claimStatusStyle}`}
                                >
                                  {claimStatusLabel}
                                </span>
                              </div>
                            </div>

                            <div className="mt-4">
                              <h4 className="text-[11px] font-medium text-neutral-400 dark:text-neutral-500">
                                Description
                              </h4>
                              <p className="mt-1 text-sm leading-relaxed text-neutral-800 dark:text-neutral-200">
                                {claim.details ||
                                  "No additional description provided."}
                              </p>
                            </div>

                            <dl className="mt-4 grid grid-cols-2 gap-px border-y border-neutral-200/80 bg-neutral-200/80 text-xs sm:grid-cols-3 dark:border-neutral-800 dark:bg-neutral-800">
                              <div className="bg-white px-3 py-3 dark:bg-neutral-900">
                                <dt className="text-[11px] text-neutral-400 dark:text-neutral-500">
                                  Primary color
                                </dt>
                                <dd className="mt-1 font-semibold text-neutral-900 dark:text-neutral-100">
                                  <ColorValue value={claim.color} />
                                </dd>
                              </div>
                              <div className="bg-white px-3 py-3 dark:bg-neutral-900">
                                <dt className="text-[11px] text-neutral-400 dark:text-neutral-500">
                                  Location found
                                </dt>
                                <dd className="mt-1 font-semibold text-neutral-900 dark:text-neutral-100">
                                  {claim.location || "Not provided"}
                                </dd>
                              </div>
                              <div className="bg-white px-3 py-3 dark:bg-neutral-900">
                                <dt className="text-[11px] text-neutral-400 dark:text-neutral-500">
                                  Building
                                </dt>
                                <dd className="mt-1 font-semibold text-neutral-900 dark:text-neutral-100">
                                  {claim.building?.trim() || "Not provided"}
                                </dd>
                              </div>
                              <div className="bg-white px-3 py-3 dark:bg-neutral-900">
                                <dt className="text-[11px] text-neutral-400 dark:text-neutral-500">
                                  Date found
                                </dt>
                                <dd className="mt-1 font-semibold text-neutral-900 dark:text-neutral-100">
                                  {claim.dateLost || "Not provided"}
                                </dd>
                              </div>
                              <div className="bg-white px-3 py-3 dark:bg-neutral-900">
                                <dt className="text-[11px] text-neutral-400 dark:text-neutral-500">
                                  Time found
                                </dt>
                                <dd className="mt-1 font-semibold text-neutral-900 dark:text-neutral-100">
                                  {claim.timeLost || "Not provided"}
                                </dd>
                              </div>
                              <div
                                aria-hidden="true"
                                className="bg-white dark:bg-neutral-900"
                              />
                            </dl>

                            {claimStatusLabel === "Approved" && (
                              <div className="mt-3 flex items-center justify-between gap-4 rounded-xl bg-emerald-50/80 px-4 py-3 dark:bg-emerald-950/30">
                                <div className="min-w-0 flex-1 self-start">
                                  <h4 className="text-[11px] font-semibold text-emerald-800 dark:text-emerald-300">
                                    {claim.approvalInstructions?.trim()
                                      ? "Pickup Instructions from OSA"
                                      : "Returned to OSA office"}
                                  </h4>
                                  <p className="mt-2 whitespace-pre-line break-words text-sm leading-relaxed text-emerald-950 dark:text-emerald-100">
                                    {claim.approvalInstructions?.trim() ||
                                      "Visit OSA with your school ID to claim."}
                                  </p>
                                </div>
                                <PickupQrCard
                                  kind="return"
                                  requestId={claim.id}
                                  itemName={item.title}
                                />
                              </div>
                            )}

                            {claimStatusLabel === "Returned" && (
                              <div className="mt-3 rounded-xl bg-teal-50/80 px-4 py-3 dark:bg-teal-950/30">
                                <h4 className="text-[11px] font-semibold text-teal-800 dark:text-teal-300">
                                  Item returned
                                </h4>
                              </div>
                            )}
                          </div>
                        </div>
                      </li>
                    );
                  })}
                </ul>
              </section>
            </FadeIn>
          )}

          {/* Related posts: opposite type when viewing own post, same type otherwise */}
          {relatedItems.length > 0 && (
            <FadeIn key={`related-${item.id}`} delay={0.14}>
              <section aria-labelledby="related-heading">
                <h2
                  id="related-heading"
                  className="text-sm font-extrabold text-neutral-900 dark:text-neutral-100 text-balance"
                >
                  Related {relatedTargetType}{" "}
                  {formatCategoryLabel(item.category).toLowerCase()} reports
                </h2>
                <StaggerGrid
                  key={`related-grid-${item.id}`}
                  className="mt-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5"
                >
                  {relatedItems.map((related) => {
                    const relatedClaim = submittedClaims.find(
                      (c) => c.itemId === related.id && c.status !== "Rejected",
                    );
                    const relatedReturn = foundReports.find(
                      (r) => r.itemId === related.id && r.status !== "Rejected",
                    );
                    const relatedActionLabel = relatedClaim
                      ? relatedClaim.status === "Approved"
                        ? "Approved claim"
                        : "Pending claim"
                      : relatedReturn
                        ? relatedReturn.status === "Approved"
                          ? "Approved found report"
                          : "Pending found report"
                        : undefined;
                    return (
                      <StaggerItem key={related.id}>
                        <ItemCard
                          item={related}
                          actionLabelOverride={relatedActionLabel}
                          onItemClick={(selected) =>
                            navigate(`/dashboard/items/${selected.id}`)
                          }
                        />
                      </StaggerItem>
                    );
                  })}
                </StaggerGrid>
              </section>
            </FadeIn>
          )}

        </main>
          </div>
        </div>
      </div>

      {item && foundItemCameraOpen && (() => {
        const timing = extractItemDateAndTime(item.date, item.dateTime);
        return (
          <FoundItemCameraModal
            lostItemId={item.id}
            lostItemTitle={item.title}
            lostItemColor={item.color}
            lostItemDate={timing.date}
            lostItemTime={timing.time}
            onClose={() => setFoundItemCameraOpen(false)}
          />
        );
      })()}
      {ownershipClaimOpen && (() => {
        const timing = extractItemDateAndTime(item.date, item.dateTime);
        return (
          <OwnershipClaimModal
            itemId={item.id}
            itemTitle={item.title}
            itemColor={item.color}
            foundItemDate={timing.date}
            foundItemTime={timing.time}
            claimant={user?.name ?? "Campus user"}
            onClose={() => setOwnershipClaimOpen(false)}
            onSubmitClaim={(claim) => onSubmitClaim?.(claim)}
          />
        );
      })()}
      {deleteDialogOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 overflow-y-auto bg-black/40"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget)
              setDeleteDialogOpen(false);
          }}
        >
          <section
            role="dialog"
            aria-modal="true"
            aria-labelledby="delete-report-title"
            aria-describedby="delete-report-description"
            className="relative w-full max-w-sm bg-white dark:bg-neutral-900 rounded-2xl shadow-xl border border-neutral-100 dark:border-neutral-800 p-6"
          >
            <h2
              id="delete-report-title"
              className="text-base font-extrabold tracking-tight text-neutral-900 dark:text-neutral-100"
            >
              Delete this report?
            </h2>
            <p
              id="delete-report-description"
              className="mt-2 text-sm leading-relaxed text-neutral-600 dark:text-neutral-400 break-words"
            >
              Are you sure you want to delete &ldquo;{item.title}&rdquo;? This
              action cannot be undone.
            </p>
            <div className="mt-6 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setDeleteDialogOpen(false)}
                className="h-10 px-4 rounded-xl border border-neutral-200 dark:border-neutral-800 text-xs font-bold text-neutral-700 dark:text-neutral-300 transition-colors hover:bg-neutral-50 dark:hover:bg-neutral-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-neutral-400 focus-visible:ring-offset-2 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleConfirmDelete}
                className="h-10 px-4 rounded-xl bg-[#E5192D] text-white text-xs font-bold transition-colors hover:bg-[#c81424] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#E5192D] focus-visible:ring-offset-2 cursor-pointer"
              >
                Confirm
              </button>
            </div>
          </section>
        </div>
      )}
      <ReportPostDialog
        itemId={item.id}
        itemTitle={item.title}
        open={reportDialogOpen}
        onClose={() => setReportDialogOpen(false)}
      />

      <RequestEditDialog
        request={editingRequest}
        isSaving={updateClaim.isPending || updateReturnRequest.isPending}
        onClose={() => setEditingRequest(null)}
        onSave={handleSaveRequest}
      />

      {cancelingRequest &&
        createPortal(
          <div
            className="fixed inset-0 z-50 flex items-center justify-center overflow-y-auto bg-black/40 p-4"
            onMouseDown={(event) => {
              if (event.target === event.currentTarget && !isCancelingRequest) {
                setCancelingRequest(null);
              }
            }}
          >
            <section
              role="dialog"
              aria-modal="true"
              aria-labelledby="cancel-request-title"
              aria-describedby="cancel-request-description"
              className="relative w-full max-w-sm rounded-2xl border border-neutral-100 bg-white p-6 shadow-xl dark:border-neutral-800 dark:bg-neutral-900"
            >
              <h2
                id="cancel-request-title"
                className="text-base font-extrabold tracking-tight text-neutral-900 dark:text-neutral-100"
              >
                Cancel this{" "}
                {cancelingRequest.kind === "return"
                  ? "found report"
                  : "claim request"}
                ?
              </h2>
              <p
                id="cancel-request-description"
                className="mt-2 break-words text-sm leading-relaxed text-neutral-600 dark:text-neutral-400"
              >
                Are you sure you want to cancel your{" "}
                {cancelingRequest.kind === "return"
                  ? "found report"
                  : "claim request"}{" "}
                for &ldquo;{cancelingRequest.item}&rdquo;? This action cannot be
                undone.
              </p>
              <div className="mt-6 flex justify-end gap-2">
                <button
                  type="button"
                  disabled={isCancelingRequest}
                  onClick={() => setCancelingRequest(null)}
                  className="h-10 cursor-pointer rounded-xl border border-neutral-200 px-4 text-xs font-bold text-neutral-700 transition-colors hover:bg-neutral-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-neutral-400 focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-60 dark:border-neutral-800 dark:text-neutral-300 dark:hover:bg-neutral-800"
                >
                  Keep request
                </button>
                <button
                  type="button"
                  disabled={isCancelingRequest}
                  onClick={() => void handleConfirmCancelRequest()}
                  className="h-10 cursor-pointer rounded-xl bg-[#E5192D] px-4 text-xs font-bold text-white transition-colors hover:bg-[#c81424] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#E5192D] focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-60"
                >
                  {isCancelingRequest ? "Canceling…" : "Confirm"}
                </button>
              </div>
            </section>
          </div>,
          document.body,
        )}
    </div>
  );
};
