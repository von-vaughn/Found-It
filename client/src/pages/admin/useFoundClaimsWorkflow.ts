import { useMemo } from "react";
import toast from "react-hot-toast";
import type { ClaimRequest } from "@/types/claim";
import type { ServerClaimStatus } from "@/services/claimService";
import { serverItemToAdminReport } from "@/components/admin/adminData";
import { toClaimRequests } from "@/lib/claimAdapter";
import {
  useInfiniteAdminClaims,
  useUpdateAdminClaimStatus,
} from "@/hooks/useClaims";
import {
  useItems,
  useRemindFinder,
  useUpdateOsaReceipt,
} from "@/hooks/useItems";

const ADMIN_STATUS: Partial<
  Record<ClaimRequest["status"], Exclude<ServerClaimStatus, "pending">>
> = {
  Approved: "approved",
  Rejected: "rejected",
  Claimed: "claimed",
  Returned: "returned",
};

/** Shared data and mutations for the admin claims list and claim detail pages. */
export function useFoundClaimsWorkflow() {
  const {
    claims: serverClaims,
    isLoading: claimsLoading,
    isError: claimsError,
    refetch: refetchClaims,
    hasNextPage: hasMoreClaims,
    isFetchingNextPage: isFetchingMoreClaims,
    fetchNextPage: fetchMoreClaims,
  } = useInfiniteAdminClaims(50);
  const {
    data: serverItems = [],
    isLoading: itemsLoading,
    isError: itemsError,
    refetch: refetchItems,
  } = useItems();
  const updateClaimStatus = useUpdateAdminClaimStatus();
  const updateOsaReceipt = useUpdateOsaReceipt();
  const remindFinderMutation = useRemindFinder();

  const allClaims = useMemo(
    () => toClaimRequests(serverClaims),
    [serverClaims],
  );
  const reports = useMemo(
    () => serverItems.map(serverItemToAdminReport),
    [serverItems],
  );
  const foundItemIds = useMemo(
    () =>
      new Set(
        reports
          .filter((report) => report.type === "Found")
          .map((report) => report.id),
      ),
    [reports],
  );
  const foundItemClaims = useMemo(
    () =>
      allClaims.filter((claim) =>
        claim.itemReportType
          ? claim.itemReportType === "found"
          : foundItemIds.has(claim.itemId),
      ),
    [allClaims, foundItemIds],
  );

  const handleClaimStatusChange = async (
    id: string,
    status: ClaimRequest["status"],
    reason?: string,
    instructions?: string,
  ): Promise<void> => {
    const serverStatus = ADMIN_STATUS[status];
    if (!serverStatus) return;

    await updateClaimStatus.mutateAsync({
      id,
      status: serverStatus,
      reason,
      instructions,
    });
  };

  const handleRemindFinder = (id: string) => {
    remindFinderMutation.mutate(id, {
      onSuccess: () => {
        toast.success("Surrender reminder sent to the finder.");
      },
      onError: (error) => {
        const message = (
          error as { response?: { data?: { message?: string } } }
        )?.response?.data?.message;
        toast.error(
          message || "Could not send reminder to the finder. Please try again.",
        );
      },
    });
  };

  const handleOsaReceiptChange = (id: string, receivedByOsa: boolean) => {
    updateOsaReceipt.mutate(
      { id, receivedByOsa },
      {
        onSuccess: () => {
          toast.success(
            receivedByOsa
              ? "Item marked received by OSA."
              : "Item marked not yet received.",
          );
        },
        onError: (error) => {
          const message = (
            error as { response?: { data?: { message?: string } } }
          )?.response?.data?.message;
          toast.error(
            message ||
              "Could not update the physical item status. Please try again.",
          );
        },
      },
    );
  };

  const refetch = () => {
    void refetchClaims();
    void refetchItems();
  };

  return {
    allClaims,
    foundItemClaims,
    reports,
    isLoading: claimsLoading || itemsLoading,
    isError: claimsError || itemsError,
    refetch,
    hasMore: Boolean(hasMoreClaims),
    isFetchingMore: isFetchingMoreClaims,
    fetchMore: () => void fetchMoreClaims(),
    handleClaimStatusChange,
    handleOsaReceiptChange,
    isUpdatingOsaReceipt: updateOsaReceipt.isPending,
    handleRemindFinder,
    isRemindingFinder: remindFinderMutation.isPending,
  };
}
