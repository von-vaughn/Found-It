import type { ClaimRequest } from "@/types/claim";

export type SimplifiedClaimStatus =
  | "Pending"
  | "Approved"
  | "Claimed"
  | "Returned"
  | "Rejected";

export type StatusFilter = SimplifiedClaimStatus;

export const CLAIM_STATUS_TABS: readonly { id: StatusFilter; label: string }[] = [
  { id: "Pending", label: "Pending" },
  { id: "Approved", label: "Approved" },
  { id: "Claimed", label: "Claimed" },
  { id: "Returned", label: "Returned" },
  { id: "Rejected", label: "Rejected" },
];

export function simplifyClaimStatus(
  status: ClaimRequest["status"],
): SimplifiedClaimStatus {
  if (status === "Claimed") {
    return "Claimed";
  }
  if (status === "Returned") {
    return "Returned";
  }
  if (status === "Approved") {
    return "Approved";
  }
  if (status === "Rejected") {
    return "Rejected";
  }
  return "Pending";
}

export function submissionStatusLabel(
  claim: Pick<ClaimRequest, "status" | "kind">,
): SimplifiedClaimStatus {
  return simplifyClaimStatus(claim.status);
}

export const simplifiedClaimStatusStyles: Record<
  SimplifiedClaimStatus,
  string
> = {
  Pending: "bg-amber-500 text-white",
  Approved: "bg-emerald-600 text-white",
  Claimed: "bg-blue-600 text-white",
  Returned: "bg-teal-600 text-white",
  Rejected: "bg-rose-600 text-white",
};

export interface ItemDetailSubmissionPill {
  label: string;
  interactive: boolean;
  className: string;
  title?: string;
}

const staticTerminalPillStyles = {
  Claimed:
    "border border-blue-200/80 bg-blue-50 text-blue-700 dark:border-blue-500/25 dark:bg-blue-500/15 dark:text-blue-300",
  Returned:
    "border border-teal-200/80 bg-teal-50 text-teal-700 dark:border-teal-500/25 dark:bg-teal-500/15 dark:text-teal-300",
} as const;

export function getItemDetailSubmissionPill(
  kind: "claim" | "return",
  status: SimplifiedClaimStatus,
): ItemDetailSubmissionPill {
  if (kind === "return") {
    switch (status) {
      case "Pending":
        return {
          label: "Report pending",
          interactive: true,
          className: simplifiedClaimStatusStyles.Pending,
          title: "Jump to your found report below.",
        };
      case "Approved":
        return {
          label: "Report approved",
          interactive: true,
          className: simplifiedClaimStatusStyles.Approved,
          title: "Jump to your found report below.",
        };
      case "Returned":
        return {
          label: "Item returned",
          interactive: false,
          className: staticTerminalPillStyles.Returned,
        };
      case "Claimed":
        return {
          label: "Item claimed",
          interactive: false,
          className: staticTerminalPillStyles.Claimed,
        };
      case "Rejected":
        return {
          label: "Report rejected",
          interactive: true,
          className: simplifiedClaimStatusStyles.Rejected,
          title: "Jump to your found report below to view the rejection reason.",
        };
    }
  }

  switch (status) {
    case "Pending":
      return {
        label: "Claim pending",
        interactive: true,
        className: simplifiedClaimStatusStyles.Pending,
        title: "Jump to your claim request below.",
      };
    case "Approved":
      return {
        label: "Ready for pickup",
        interactive: true,
        className: simplifiedClaimStatusStyles.Approved,
        title: "Jump to your approved claim and pickup instructions below.",
      };
    case "Claimed":
      return {
        label: "Claimed by you",
        interactive: false,
        className: staticTerminalPillStyles.Claimed,
      };
    case "Returned":
      return {
        label: "Item returned",
        interactive: false,
        className: staticTerminalPillStyles.Returned,
      };
    case "Rejected":
      return {
        label: "Claim rejected",
        interactive: true,
        className: simplifiedClaimStatusStyles.Rejected,
        title: "Jump to your claim request below.",
      };
  }
}
