import { useMemo } from "react";
import toast from "react-hot-toast";
import { serverItemToAdminReport } from "@/components/admin/adminData";
import { toFoundReportClaims } from "@/lib/claimAdapter";
import {
  useInfiniteAdminReturns,
  usePublishRejectedReturn,
  useRemindReturnFinder,
  useUpdateAdminReturnOsaReceipt,
  useUpdateAdminReturnStatus,
} from "@/hooks/useReturns";
import { useItems } from "@/hooks/useItems";
import type { ClaimRequest } from "@/types/claim";

/** Shared data and mutations for the admin return items list and detail pages. */
export function useAdminReturnsWorkflow() {
  const {
    returns: serverReturns,
    isLoading: returnsLoading,
    isError: returnsError,
    refetch: refetchReturns,
    hasNextPage: hasMoreReturns,
    isFetchingNextPage: isFetchingMoreReturns,
    fetchNextPage: fetchMoreReturns,
  } = useInfiniteAdminReturns(50);
  const {
    data: serverItems = [],
    isLoading: itemsLoading,
    isError: itemsError,
    refetch: refetchItems,
  } = useItems();
  const updateReturnStatus = useUpdateAdminReturnStatus();
  const updateOsaReceipt = useUpdateAdminReturnOsaReceipt();
  const publishRejected = usePublishRejectedReturn();
  const remindFinderMutation = useRemindReturnFinder();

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

  const requests = useMemo(
    () => toFoundReportClaims(serverReturns),
    [serverReturns],
  );
  const reports = useMemo(
    () => serverItems.map(serverItemToAdminReport),
    [serverItems],
  );

  const visibleRequests = requests;

  const physicalItemReceived = (request: ClaimRequest) => {
    const publishedItem = request.publishedItemId
      ? reports.find((report) => report.id === request.publishedItemId)
      : undefined;
    return publishedItem?.receivedByOsa ?? request.receivedByOsa ?? false;
  };

  const refetch = () => {
    void refetchReturns();
    void refetchItems();
  };

  return {
    requests,
    visibleRequests,
    reports,
    isLoading: returnsLoading || itemsLoading,
    isError: returnsError || itemsError,
    refetch,
    hasMore: Boolean(hasMoreReturns),
    isFetchingMore: isFetchingMoreReturns,
    fetchMore: () => void fetchMoreReturns(),
    physicalItemReceived,
    updateReturnStatus,
    updateOsaReceipt,
    publishRejected,
    handleRemindFinder,
    isRemindingFinder: remindFinderMutation.isPending,
    remindingReturnId: remindFinderMutation.variables,
  };
}
