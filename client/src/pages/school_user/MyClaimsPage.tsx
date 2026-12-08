import React, { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useNavigate, useSearchParams } from "react-router-dom";
import {
  ArrowRight,
  ClipboardList,
  FilePlus2,
  Pencil,
  SearchX,
  Trash2,
} from "lucide-react";
import toast from "react-hot-toast";
import { Header } from "@/components/school_user/Header";
import { PickupQrCard } from "@/components/school_user/PickupQrCard";
import { Sidebar } from "@/components/school_user/Sidebar";
import {
  RequestEditDialog,
  type EditableRequestPayload,
} from "@/components/school_user/RequestEditDialog";
import {
  CLAIM_STATUS_TABS,
  simplifiedClaimStatusStyles,
  submissionStatusLabel,
  type StatusFilter,
} from "@/components/school_user/claimStatus";
import { ColorValue } from "@/components/ColorPickerField";
import { FadeIn } from "@/components/FadeIn";
import { PhotoCarousel } from "@/components/PhotoCarousel";
import { StaggerGrid, StaggerItem } from "@/components/StaggerGridItem";
import { EMPTY_ITEMS, type Item } from "@/data/mockItems";
import { useItems, useMyItems } from "@/hooks/useItems";
import { useDeleteClaim, useUpdateClaim } from "@/hooks/useClaims";
import {
  useDeleteReturnRequest,
  useUpdateReturnRequest,
} from "@/hooks/useReturns";
import { toClientItems } from "@/lib/itemAdapter";
import {
  toReturnedFoundReportClaim,
  toReturnedLostReportClaim,
} from "@/lib/claimAdapter";
import { formatTime12Hour, localTodayDate } from "@/lib/date";
import type { CreatePostDraft } from "@/components/school_user/CreatePostForm";
import {
  applyAdvancedFilters,
  countActiveFilters,
  defaultFilters,
  type ItemFilters,
} from "@/components/school_user/itemFilters";
import type { ClaimRequest } from "@/types/claim";

interface MyClaimsPageProps {
  submittedClaims?: ClaimRequest[];
  foundReports?: ClaimRequest[];
  filters: ItemFilters;
  onFiltersChange: (filters: ItemFilters) => void;
}

function toIsoDateInput(value?: string): string {
  if (!value) return "";
  const trimmed = value.trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) return trimmed;
  const parsed = new Date(trimmed);
  return Number.isNaN(parsed.getTime()) ? "" : localTodayDate(parsed);
}

export const MyClaimsPage: React.FC<MyClaimsPageProps> = ({
  submittedClaims = [],
  foundReports = [],
  filters,
  onFiltersChange,
}) => {
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const { data: serverItems } = useItems(undefined, {
    staleTime: 30_000,
    retry: 1,
  });
  const { data: serverMyItems = [] } = useMyItems({
    staleTime: 30_000,
    retry: 1,
  });
  const items = useMemo(
    () =>
      serverItems
        ? toClientItems([
            ...serverItems,
            ...serverMyItems.filter(
              (mine) => !serverItems.some((item) => item.id === mine.id),
            ),
          ])
        : EMPTY_ITEMS,
    [serverItems, serverMyItems],
  );
  const [searchQuery, setSearchQuery] = useState(
    () => searchParams.get("q") ?? "",
  );
  const [statusFilter, setStatusFilter] = useState<StatusFilter>(() => {
    const raw = searchParams.get("status");
    return CLAIM_STATUS_TABS.some((tab) => tab.id === raw)
      ? (raw as StatusFilter)
      : "Pending";
  });

  useEffect(() => {
    const next = new URLSearchParams(searchParams);
    if (searchQuery) next.set("q", searchQuery);
    else next.delete("q");
    if (statusFilter !== "Pending") next.set("status", statusFilter);
    else next.delete("status");
    if (next.toString() === searchParams.toString()) return;
    setSearchParams(next, { replace: true });
  }, [searchQuery, statusFilter, searchParams, setSearchParams]);
  const [editingRequest, setEditingRequest] = useState<ClaimRequest | null>(
    null,
  );
  const [deletingRequest, setDeletingRequest] = useState<ClaimRequest | null>(
    null,
  );
  const searchInputRef = useRef<HTMLInputElement>(null);
  const updateClaim = useUpdateClaim();
  const deleteClaim = useDeleteClaim();
  const updateReturnRequest = useUpdateReturnRequest();
  const deleteReturnRequest = useDeleteReturnRequest();

  const myClaims = useMemo(
    () => [
      ...submittedClaims,
      ...foundReports,
      ...serverMyItems
        .map(toReturnedFoundReportClaim)
        .filter((claim): claim is ClaimRequest => claim !== null),
      ...serverMyItems
        .map(toReturnedLostReportClaim)
        .filter((claim): claim is ClaimRequest => claim !== null),
    ],
    [submittedClaims, foundReports, serverMyItems],
  );

  const counts = useMemo(() => {
    const byStatus: Record<StatusFilter, number> = {
      Pending: 0,
      Approved: 0,
      Claimed: 0,
      Returned: 0,
      Rejected: 0,
    };
    for (const claim of myClaims) {
      byStatus[submissionStatusLabel(claim)] += 1;
    }
    return byStatus;
  }, [myClaims]);

  const filteredClaims = useMemo(() => {
    const query = searchQuery.trim().toLowerCase();
    return myClaims.filter((claim) => {
      if (submissionStatusLabel(claim) !== statusFilter) {
        return false;
      }
      if (!query) return true;
      const item = items.find((entry) => entry.id === claim.itemId);
      return [claim.item, claim.claimantTitle ?? "", item?.title ?? ""].some(
        (name) => name.toLowerCase().includes(query),
      );
    });
  }, [myClaims, statusFilter, searchQuery, items]);

  const groupedByPost = useMemo(() => {
    const groups = new Map<string, ClaimRequest[]>();
    for (const claim of filteredClaims) {
      const list = groups.get(claim.itemId) ?? [];
      list.push(claim);
      groups.set(claim.itemId, list);
    }
    return [...groups.entries()];
  }, [filteredClaims]);

  const itemById = useMemo(() => {
    const map = new Map<string, Item>();
    for (const item of items) map.set(item.id, item);
    return map;
  }, [items]);

  const isSubmittingChange =
    updateClaim.isPending ||
    deleteClaim.isPending ||
    updateReturnRequest.isPending ||
    deleteReturnRequest.isPending;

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

  const isDeletingRequest =
    deleteClaim.isPending || deleteReturnRequest.isPending;

  useEffect(() => {
    if (!deletingRequest) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !isDeletingRequest) {
        setDeletingRequest(null);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [deletingRequest, isDeletingRequest]);

  const handleConfirmDelete = async () => {
    if (
      !deletingRequest ||
      deletingRequest.status !== "Pending" ||
      isSubmittingChange
    ) {
      return;
    }

    const label =
      deletingRequest.kind === "return" ? "found report" : "claim request";

    try {
      if (deletingRequest.kind === "return") {
        await deleteReturnRequest.mutateAsync(deletingRequest.id);
      } else {
        await deleteClaim.mutateAsync(deletingRequest.id);
      }
      setDeletingRequest(null);
      toast.success(`${label[0].toUpperCase()}${label.slice(1)} deleted.`);
    } catch (error) {
      const message = (
        error as { response?: { data?: { message?: string } } }
      )?.response?.data?.message;
      toast.error(message ?? `We couldn't delete this ${label}.`);
    }
  };

  return (
    <div className="flex min-h-screen flex-col bg-[#f7f7f8] dark:bg-neutral-950 font-open-sans text-neutral-900 dark:text-neutral-100 selection:bg-[#E5192D] selection:text-white">
      <Sidebar
        activeTab="claims"
        onTabChange={(tab) => {
          if (tab === "home") navigate("/dashboard");
          if (tab === "claims") navigate("/dashboard/claims");
        }}
        onOpenCreateModal={() => navigate("/dashboard/create")}
      />

      <div className="flex min-w-0 flex-1 flex-col">
        <Header
          searchQuery={searchQuery}
          onSearchChange={setSearchQuery}
          searchInputRef={searchInputRef}
          activeFilterCount={countActiveFilters(filters)}
          filters={filters}
          onFiltersChange={onFiltersChange}
          onClearFilters={() => onFiltersChange(defaultFilters)}
          filterResultCount={applyAdvancedFilters(items, filters).length}
        />

        <main className="mx-auto flex w-full max-w-7xl flex-1 flex-col bg-[#f7f7f8] dark:bg-neutral-950 px-4 pt-2 pb-8 sm:px-6 lg:px-8">
          <div className="flex flex-1 flex-col min-w-0 w-full">
            <h1 className="sr-only">Claims &amp; Returned</h1>

            <div className="flex flex-1 flex-col">
            <FadeIn>
            <nav
              aria-label="Filter requests by status"
              className="flex items-center gap-2 overflow-x-auto border-b border-neutral-200/80 [-ms-overflow-style:none] [scrollbar-width:none] sm:gap-7 dark:border-neutral-800 [&::-webkit-scrollbar]:hidden"
            >
              {CLAIM_STATUS_TABS.map((tab) => {
                const count = counts[tab.id];
                const isActive = statusFilter === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setStatusFilter(tab.id)}
                    aria-pressed={isActive}
                    className={`-mb-px inline-flex shrink-0 cursor-pointer items-baseline gap-1 whitespace-nowrap border-b-2 pt-1 pb-3 text-xs transition-colors focus-visible:rounded-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#E5192D] focus-visible:ring-inset sm:gap-1.5 sm:text-sm ${
                      isActive
                        ? "border-[#E5192D] text-neutral-900 dark:text-white"
                        : "border-transparent text-neutral-500 hover:border-neutral-300 hover:text-neutral-900 dark:text-neutral-400 dark:hover:border-neutral-700 dark:hover:text-neutral-100"
                    }`}
                  >
                    <span>{tab.label}</span>
                    <span className="font-mono text-[10px] tabular-nums text-neutral-500 sm:text-[11px] dark:text-neutral-400">
                      {count}
                    </span>
                  </button>
                );
              })}
            </nav>
            </FadeIn>

            {groupedByPost.length > 0 ? (
              <>
                {statusFilter === "Approved" &&
                  filteredClaims.some((claim) => claim.kind !== "return") && (
                  <FadeIn delay={0.05}>
                  <div
                    role="status"
                    className="mt-6 flex items-start gap-2.5 rounded-xl bg-emerald-50 px-3.5 py-3 text-emerald-900 dark:bg-emerald-500/10 dark:text-emerald-200"
                  >
                    <ClipboardList
                      className="mt-0.5 h-4 w-4 shrink-0"
                      aria-hidden="true"
                    />
                    <p className="text-sm leading-relaxed">
                      Claim approved — visit OSA to pick up your item.
                    </p>
                  </div>
                  </FadeIn>
                )}
                <StaggerGrid
                  key={`${statusFilter}-${groupedByPost.length}-${groupedByPost[0]?.[0] ?? ""}`}
                  className="mt-6 space-y-6"
                >
                  {groupedByPost.map(([itemId, claims]) => {
                    const item = itemById.get(itemId);
                    const hasReturnedItem = claims.some(
                      (claim) =>
                        claim.kind === "return" && claim.status === "Returned",
                    );
                    return (
                      <StaggerItem key={itemId}>
                    {hasReturnedItem && (
                      <p
                        role="status"
                        className="mb-2 rounded-xl bg-teal-50 px-3.5 py-3 text-sm font-semibold text-teal-800 dark:bg-teal-500/10 dark:text-teal-200"
                      >
                        This item has already been returned.
                      </p>
                    )}
                    <section
                      aria-label={`Requests for ${claims[0]?.item ?? "post"}`}
                      className="overflow-hidden rounded-2xl bg-white dark:bg-neutral-900"
                    >
                      <ul className="divide-y divide-neutral-100 dark:divide-neutral-800">
                        {claims.map((claim) => {
                          const isFoundReport = claim.kind === "return";
                          const isPending = claim.status === "Pending";
                          const claimStatusLabel = submissionStatusLabel(claim);
                          const claimStatusStyle =
                            simplifiedClaimStatusStyles[claimStatusLabel];
                          const detailImages = (claim.evidence ?? []).filter(
                            (src) => src !== item?.image,
                          );
                          return (
                            <li key={claim.id} className="p-4 sm:p-5">
                              <div className="grid gap-5 md:grid-cols-[240px_minmax(0,1fr)] lg:grid-cols-[280px_minmax(0,1fr)]">
                                <PhotoCarousel
                                  key={claim.id}
                                  photos={[
                                    ...(item?.image
                                      ? [
                                          {
                                            src: item.image,
                                            alt: item.title ?? claim.item,
                                          },
                                        ]
                                      : []),
                                    ...detailImages.map((src, photoIdx) => ({
                                      src,
                                      alt: `Evidence ${photoIdx + 1} for request ${claim.id}`,
                                    })),
                                  ]}
                                  emptySubtitle=""
                                />
                                <div className="flex min-w-0 flex-col">
                                  <div className="flex flex-wrap items-start justify-between gap-2">
                                    <div className="min-w-0 flex-1">
                                      <h2 className="truncate text-lg font-extrabold tracking-tight text-neutral-900 dark:text-neutral-100">
                                        {item?.title ?? claim.item ?? "Post"}
                                      </h2>
                                      <p className="mt-1 flex flex-wrap items-center gap-x-2 text-[11px] text-neutral-400 dark:text-neutral-500">
                                        <span className="font-semibold uppercase tracking-wider">
                                          {claim.sourceKind === "found_post"
                                            ? "Found Item Returned"
                                            : claim.sourceKind === "lost_post"
                                              ? "Lost Item Returned"
                                              : isFoundReport
                                                ? "Return Request"
                                                : "Claim Request"}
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

                                  {claim.details?.trim() && (
                                    <div className="mt-4">
                                      <h4 className="text-[11px] font-medium text-neutral-400 dark:text-neutral-500">
                                        Description
                                      </h4>
                                      <p className="mt-1 text-sm leading-relaxed text-neutral-800 dark:text-neutral-200">
                                        {claim.details}
                                      </p>
                                    </div>
                                  )}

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
                                        Location {isFoundReport ? "found" : "lost"}
                                      </dt>
                                      <dd className="mt-1 font-semibold text-neutral-900 dark:text-neutral-100">
                                        {claim.location}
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
                                        Date {isFoundReport ? "found" : "lost"}
                                      </dt>
                                      <dd className="mt-1 font-semibold text-neutral-900 dark:text-neutral-100">
                                        {claim.dateLost}
                                      </dd>
                                    </div>
                                    <div className="bg-white px-3 py-3 dark:bg-neutral-900">
                                      <dt className="text-[11px] text-neutral-400 dark:text-neutral-500">
                                        Time {isFoundReport ? "found" : "lost"}
                                      </dt>
                                      <dd className="mt-1 font-semibold text-neutral-900 dark:text-neutral-100">
                                        {formatTime12Hour(claim.timeLost)}
                                      </dd>
                                    </div>
                                    <div
                                      aria-hidden="true"
                                      className="bg-white dark:bg-neutral-900"
                                    />
                                  </dl>

                                  {claim.importantDetails?.trim() && (
                                    <div className="mt-4">
                                      <h4 className="text-[11px] font-medium text-neutral-400 dark:text-neutral-500">
                                        Important Details
                                      </h4>
                                      <p className="mt-1 text-sm leading-relaxed text-neutral-800 dark:text-neutral-200">
                                        {claim.importantDetails}
                                      </p>
                                    </div>
                                  )}

                                  {claim.status === "Approved" &&
                                    !isFoundReport && (
                                      <div className="mt-3 flex items-center justify-between gap-4 rounded-xl bg-emerald-50/80 px-4 py-3 dark:bg-emerald-950/30">
                                        <div className="min-w-0 flex-1 self-start">
                                          <h4 className="text-[11px] font-semibold text-emerald-800 dark:text-emerald-300">
                                            Pickup Instructions from OSA
                                          </h4>
                                          <p className="mt-2 whitespace-pre-line break-words text-sm leading-relaxed text-emerald-950 dark:text-emerald-100">
                                            {claim.approvalInstructions?.trim() ||
                                              "Visit OSA with your school ID to claim."}
                                          </p>
                                        </div>
                                        <PickupQrCard
                                          kind="claim"
                                          requestId={claim.id}
                                          itemName={claim.item}
                                        />
                                      </div>
                                    )}

                                  {claim.status === "Rejected" &&
                                    claim.rejectionReason?.trim() && (
                                      <div className="mt-3 rounded-xl bg-rose-50/80 px-4 py-3 dark:bg-rose-950/30">
                                        <h4 className="text-[11px] font-semibold text-rose-700 dark:text-rose-300">
                                          Rejection Reason
                                        </h4>
                                        <p className="mt-1 break-words text-sm leading-relaxed text-rose-900 dark:text-rose-200">
                                          {claim.rejectionReason}
                                        </p>
                                      </div>
                                    )}

                                  {isPending &&
                                    isFoundReport &&
                                    claim.receivedByOsa && (
                                      <div className="mt-3 rounded-xl bg-emerald-50/80 px-4 py-3 dark:bg-emerald-950/30">
                                        <p className="text-xs font-medium leading-relaxed text-emerald-900 dark:text-emerald-200">
                                          Item received by OSA — this found
                                          report can no longer be edited or
                                          deleted.
                                        </p>
                                      </div>
                                    )}

                                  <div className="mt-auto flex flex-wrap items-center justify-end gap-2 pt-5">
                                    {isPending &&
                                      !(isFoundReport && claim.receivedByOsa) && (
                                      <>
                                        <button
                                          type="button"
                                          onClick={() => setEditingRequest(claim)}
                                          disabled={isSubmittingChange}
                                          aria-label="Edit request"
                                          title="Edit request"
                                          className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-neutral-200 bg-white text-neutral-700 transition-colors hover:bg-neutral-100 hover:text-neutral-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-neutral-400 focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-45 dark:border-neutral-700 dark:bg-neutral-900 dark:text-neutral-300 dark:hover:bg-neutral-800 dark:hover:text-neutral-100"
                                        >
                                          <Pencil
                                            className="h-3.5 w-3.5"
                                            aria-hidden="true"
                                          />
                                        </button>
                                        <button
                                          type="button"
                                          onClick={() => setDeletingRequest(claim)}
                                          disabled={isSubmittingChange}
                                          aria-label="Delete request"
                                          title="Delete request"
                                          className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-red-200 bg-white text-red-600 transition-colors hover:bg-red-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-400 focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-45 dark:border-red-900/60 dark:bg-neutral-900 dark:text-red-400 dark:hover:bg-red-950/30"
                                        >
                                          <Trash2
                                            className="h-3.5 w-3.5"
                                            aria-hidden="true"
                                          />
                                        </button>
                                      </>
                                    )}
                                    {claim.status === "Rejected" &&
                                      !isFoundReport && (
                                        <button
                                          type="button"
                                          onClick={() => {
                                            const draft: CreatePostDraft = {
                                              key: `rejected-claim-${claim.id}`,
                                              type: "lost",
                                              title:
                                                claim.claimantTitle?.trim() ||
                                                claim.item,
                                              color: claim.color ?? "",
                                              date: toIsoDateInput(
                                                claim.dateLost,
                                              ),
                                              time: claim.timeLost ?? "",
                                              building: claim.building ?? "",
                                              location: claim.location ?? "",
                                              description: claim.details ?? "",
                                              importantDetails:
                                                claim.importantDetails ?? "",
                                              category:
                                                itemById.get(claim.itemId)
                                                  ?.category ?? "",
                                              customCategory:
                                                itemById.get(claim.itemId)
                                                  ?.customCategory ?? "",
                                              images: claim.evidence ?? [],
                                            };
                                            navigate(
                                              "/dashboard/create?type=lost",
                                              {
                                                state: {
                                                  draftFromRejectedClaim: draft,
                                                },
                                              },
                                            );
                                          }}
                                          className="inline-flex h-9 shrink-0 items-center gap-1.5 rounded-full border border-neutral-200 bg-white px-4 text-xs font-bold text-neutral-800 transition-colors hover:bg-neutral-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#E5192D] focus-visible:ring-offset-2 dark:border-neutral-700 dark:bg-neutral-900 dark:text-neutral-200 dark:hover:bg-neutral-800"
                                        >
                                          <FilePlus2
                                            className="h-3.5 w-3.5"
                                            aria-hidden="true"
                                          />
                                          Post as Lost Item
                                        </button>
                                      )}
                                    <button
                                      type="button"
                                      onClick={() =>
                                        navigate(`/dashboard/items/${itemId}`, {
                                          state: { from: "/dashboard/claims" },
                                        })
                                      }
                                      className="inline-flex h-9 shrink-0 items-center gap-1.5 rounded-full bg-[#E5192D] px-4 text-xs font-bold text-white transition-colors hover:bg-[#c81424] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#E5192D] focus-visible:ring-offset-2"
                                    >
                                      View post
                                      <ArrowRight
                                        className="h-3.5 w-3.5"
                                        aria-hidden="true"
                                      />
                                    </button>
                                  </div>
                                </div>
                              </div>
                            </li>
                          );
                        })}
                      </ul>
                    </section>
                      </StaggerItem>
                    );
                  })}
                </StaggerGrid>
              </>
            ) : (
              <FadeIn
                key={`${statusFilter}-${searchQuery.trim() ? "search" : "empty"}`}
                delay={0.05}
                className="flex-1 flex flex-col"
              >
              <div className="flex flex-1 flex-col items-center justify-center px-4 py-12 text-center">
                <div className="mx-auto mb-4 flex h-16 w-16 items-center justify-center rounded-full bg-neutral-100 dark:bg-neutral-800 text-neutral-400 dark:text-neutral-500">
                  {searchQuery || myClaims.length > 0 ? (
                    <SearchX
                      className="h-8 w-8 stroke-[1.5]"
                      aria-hidden="true"
                    />
                  ) : (
                    <ClipboardList
                      className="h-8 w-8 stroke-[1.5]"
                      aria-hidden="true"
                    />
                  )}
                </div>
                <h2 className="text-base font-bold text-neutral-900 dark:text-neutral-100">
                  {searchQuery.trim()
                    ? "No matching requests"
                    : myClaims.length === 0
                      ? "No claims or returned items yet"
                      : `No ${statusFilter.toLowerCase()} requests`}
                </h2>
                {!searchQuery.trim() && myClaims.length === 0 && (
                  <button
                    type="button"
                    onClick={() => navigate("/dashboard")}
                    className="mt-4 inline-flex items-center gap-2 rounded-xl bg-[#E5192D] px-4 py-2.5 text-xs font-bold text-white transition-colors hover:bg-[#c81424] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#E5192D] focus-visible:ring-offset-2"
                  >
                    Browse items
                    <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                  </button>
                )}
              </div>
              </FadeIn>
            )}
            </div>
          </div>
        </main>
      </div>

      <RequestEditDialog
        request={editingRequest}
        isSaving={updateClaim.isPending || updateReturnRequest.isPending}
        onClose={() => setEditingRequest(null)}
        onSave={handleSaveRequest}
      />

      {deletingRequest &&
        createPortal(
          <div
            className="fixed inset-0 z-50 flex items-center justify-center overflow-y-auto bg-black/40 p-4"
            onMouseDown={(event) => {
              if (event.target === event.currentTarget && !isDeletingRequest) {
                setDeletingRequest(null);
              }
            }}
          >
            <section
              role="dialog"
              aria-modal="true"
              aria-labelledby="delete-claim-title"
              aria-describedby="delete-claim-description"
              className="relative w-full max-w-sm rounded-2xl border border-neutral-100 bg-white p-6 shadow-xl dark:border-neutral-800 dark:bg-neutral-900"
            >
              <h2
                id="delete-claim-title"
                className="text-base font-extrabold tracking-tight text-neutral-900 dark:text-neutral-100"
              >
                Delete this{" "}
                {deletingRequest.kind === "return"
                  ? "found report"
                  : "claim request"}
                ?
              </h2>
              <p
                id="delete-claim-description"
                className="mt-2 break-words text-sm leading-relaxed text-neutral-600 dark:text-neutral-400"
              >
                Are you sure you want to delete your{" "}
                {deletingRequest.kind === "return"
                  ? "found report"
                  : "claim request"}{" "}
                for &ldquo;{deletingRequest.item}&rdquo;? This action cannot be
                undone.
              </p>
              <div className="mt-6 flex justify-end gap-2">
                <button
                  type="button"
                  disabled={isDeletingRequest}
                  onClick={() => setDeletingRequest(null)}
                  className="h-10 cursor-pointer rounded-xl border border-neutral-200 px-4 text-xs font-bold text-neutral-700 transition-colors hover:bg-neutral-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-neutral-400 focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-60 dark:border-neutral-800 dark:text-neutral-300 dark:hover:bg-neutral-800"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={isDeletingRequest}
                  onClick={() => void handleConfirmDelete()}
                  className="h-10 cursor-pointer rounded-xl bg-[#E5192D] px-4 text-xs font-bold text-white transition-colors hover:bg-[#c81424] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#E5192D] focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-60"
                >
                  {isDeletingRequest ? "Deleting…" : "Confirm"}
                </button>
              </div>
            </section>
          </div>,
          document.body,
        )}
    </div>
  );
};
